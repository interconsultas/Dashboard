"""Tests de 023_citas_carga_mensual.sql (issue #59).

La estructura se verifica leyendo el archivo como texto. El comportamiento se
prueba en PostgreSQL dentro de una transacción que se revierte (sin las
sentencias BEGIN/COMMIT del archivo); si no hay base de datos se omite.
"""
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent.parent
SQL = (RAIZ / "etl" / "sql" / "023_citas_carga_mensual.sql").read_text(encoding="utf-8")
PLANO = " ".join(SQL.split())
# Sin comentarios: las aserciones sobre el código no deben depender del texto explicativo
CODIGO = " ".join(re.sub(r"--[^\n]*", "", SQL).split())


class TestEstructura:

    def test_corre_en_una_sola_transaccion(self):
        sentencias = [s.strip() for s in re.sub(r"--[^\n]*", "", SQL).split(";") if s.strip()]
        assert sentencias[0].upper() == "BEGIN"
        assert sentencias[-1].upper() == "COMMIT"

    def test_valida_antes_de_modificar_nada(self):
        validacion = CODIGO.index("RAISE EXCEPTION")
        for cambio in ("DROP VIEW", "ALTER TABLE", "DROP INDEX", "CREATE VIEW"):
            assert validacion < CODIGO.index(cambio), cambio

    def test_la_validacion_exige_meses_completos_y_un_rango_por_periodo(self):
        assert "EXTRACT(DAY FROM fecha_inicial) <> 1" in CODIGO
        assert "(date_trunc('month', fecha_inicial) + INTERVAL '1 month - 1 day')::date" in CODIGO
        assert "COUNT(DISTINCT (fecha_inicial, fecha_final)) > 1" in CODIGO
        assert CODIGO.count("RAISE EXCEPTION") == 2

    def test_solo_valida_mientras_exista_la_granularidad(self):
        # Volver a ejecutar 023 con cortes parciales del mes en curso no debe fallar
        validacion = CODIGO.split("DO $$")[1].split("END $$")[0]
        assert "column_name = 'granularidad'" in validacion
        assert validacion.index("RETURN") < validacion.index("RAISE EXCEPTION")

    def test_quita_la_granularidad_y_su_indice(self):
        assert "DROP VIEW IF EXISTS v_citas_area_principal" in CODIGO
        assert "DROP VIEW IF EXISTS v_citas_area" in CODIGO
        assert "DROP INDEX IF EXISTS idx_cps_rango" in CODIGO
        assert "ALTER TABLE citas_profesional_servicio DROP COLUMN IF EXISTS granularidad" in CODIGO
        assert "CREATE INDEX IF NOT EXISTS idx_cps_periodo ON citas_profesional_servicio (periodo)" in CODIGO
        assert not re.search(r"\bDELETE\b|\bTRUNCATE\b|DROP TABLE", CODIGO, re.I)

    def test_recrea_las_vistas_por_periodo_sin_granularidad(self):
        vista = CODIGO.split("CREATE VIEW v_citas_area AS")[1].split(";")[0]
        principal = CODIGO.split("CREATE VIEW v_citas_area_principal AS")[1].split(";")[0]
        assert "granularidad" not in vista and "granularidad" not in principal
        for columna in ("c.fecha_inicial", "c.fecha_final", "c.periodo", "s.area", "a.orden AS area_orden"):
            assert columna in vista
        assert "SELECT DISTINCT ON (periodo, tipo_documento, documento)" in principal
        assert "ORDER BY periodo, tipo_documento, documento, asignadas DESC, area_orden" in principal
        assert "MATERIALIZED" not in SQL.upper()

    def test_init_db_ejecuta_023_despues_de_017_y_022(self):
        script = (RAIZ / "docker" / "init-db.sh").read_text(encoding="utf-8")
        assert script.index("/sql/017_areas_servicio.sql") < script.index("/sql/023_citas_carga_mensual.sql")
        assert script.index("/sql/022_metas_indicadores.sql") < script.index("/sql/023_citas_carga_mensual.sql")


def _sin_transaccion(sql: str) -> str:
    return re.sub(r"^\s*(BEGIN|COMMIT)\s*;\s*$", "", sql, flags=re.M | re.I)


INSERT = """
    INSERT INTO citas_profesional_servicio (
        tipo_documento, documento, nombre_profesional, codigo_ips, codigo_servicio,
        plan_agrupador, tiempo_servicio, creadas, bloqueadas, ofertadas, disponibles,
        asignadas, confirmadas, confirmadas_sin_atencion, inasistidas, canceladas,
        pendientes_por_asistir, fecha_inicial, fecha_final, periodo{extra})
    VALUES ('CC', %s, 'PRUEBA', '1712', %s, 'POS', 20, 10, 0, 10, 0, 10, 8, 0, 2, 0, 0,
            %s, %s, %s{valores})
"""


class BaseDePrueba:
    """Cursor dentro de una transacción que se revierte al terminar la prueba."""

    def __init__(self, cursor, tiene_granularidad: bool):
        self.cursor = cursor
        self.tiene_granularidad = tiene_granularidad

    def execute(self, sql, params=None):
        self.cursor.execute(sql, params)

    def fetchall(self):
        return self.cursor.fetchall()

    def insertar(self, documento, inicial, final, periodo):
        extra, valores = ("", "") if not self.tiene_granularidad else (", granularidad", ", 'mensual'")
        self.cursor.execute(INSERT.format(extra=extra, valores=valores), [documento, "T59", inicial, final, periodo])


@pytest.fixture()
def cur():
    psycopg2 = pytest.importorskip("psycopg2")
    import importlib
    import config
    importlib.reload(config)
    try:
        conn = config.get_db_conn()
    except psycopg2.OperationalError:
        pytest.skip("sin base de datos")
    try:
        c = conn.cursor()
        c.execute("SELECT 1 FROM information_schema.tables WHERE table_name = 'citas_profesional_servicio'")
        if c.fetchone() is None:
            pytest.skip("sin la tabla citas_profesional_servicio (016)")
        c.execute("DELETE FROM citas_profesional_servicio")
        c.execute("""
            INSERT INTO servicios_citas (codigo_servicio, nombre_servicio, primer_periodo, ultimo_periodo, area)
            VALUES ('T59', 'CONSULTA MEDICINA GENERAL', 202612, 202612,
                    (SELECT nombre FROM areas_servicio ORDER BY orden LIMIT 1))
            ON CONFLICT (codigo_servicio) DO NOTHING
        """)
        c.execute("""
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'citas_profesional_servicio' AND column_name = 'granularidad'
        """)
        yield BaseDePrueba(c, c.fetchone() is not None)
    finally:
        conn.rollback()
        conn.close()


def test_los_meses_completos_existentes_siguen_visibles(cur):
    cur.insertar(1, "2026-10-01", "2026-10-31", 202610)
    cur.insertar(1, "2026-11-01", "2026-11-30", 202611)

    cur.execute(_sin_transaccion(SQL))

    cur.execute("SELECT periodo, fecha_final FROM v_citas_area ORDER BY periodo")
    assert [(p, str(f)) for p, f in cur.fetchall()] == [(202610, "2026-10-31"), (202611, "2026-11-30")]
    cur.execute("SELECT periodo, area_principal, asignadas_area_principal FROM v_citas_area_principal")
    assert len(cur.fetchall()) == 2


@pytest.mark.parametrize("filas", [
    [(1, "2026-10-05", "2026-10-11", 202610)],                     # no empieza el día 1
    [(1, "2026-10-01", "2026-10-07", 202610)],                     # semana: no llega a fin de mes
    [(1, "2026-10-26", "2026-11-01", 202610)],                     # cruza dos meses
    [(1, "2026-10-01", "2026-10-31", 202610),
     (1, "2026-10-01", "2026-10-07", 202610)],                     # dos rangos en el mes
])
def test_falla_sin_modificar_nada_si_hay_cargas_que_no_son_del_mes(cur, filas):
    psycopg2 = pytest.importorskip("psycopg2")
    if not cur.tiene_granularidad:
        pytest.skip("023 ya aplicada: la validación solo corre la primera vez")
    for fila in filas:
        cur.insertar(*fila)

    with pytest.raises(psycopg2.errors.RaiseException):
        cur.execute(_sin_transaccion(SQL))
