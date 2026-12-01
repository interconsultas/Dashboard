"""Tests de 021_catalogo_areas.sql.

La estructura se verifica leyendo el archivo como texto. El comportamiento de
catálogo (protegida y colores) se prueba en PostgreSQL dentro de una
transacción que se revierte; si no hay base de datos esas pruebas se omiten.
"""
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent.parent
SQL = (RAIZ / "etl" / "sql" / "021_catalogo_areas.sql").read_text(encoding="utf-8")
PLANO = " ".join(SQL.split())


class TestEstructura:

    def test_es_idempotente_y_no_borra_datos(self):
        assert "ADD COLUMN IF NOT EXISTS protegida BOOLEAN NOT NULL DEFAULT FALSE" in PLANO
        assert not re.search(r"\bDROP\s+(TABLE|COLUMN)\b", SQL, re.I)
        assert not re.search(r"\bDELETE\b|\bTRUNCATE\b", SQL, re.I)

    def test_siembra_sin_clasificar_protegida_al_final(self):
        assert re.search(r"INSERT INTO areas_servicio \(nombre, orden, protegida\) VALUES \('Sin clasificar', 999, TRUE\)", PLANO)
        assert "ON CONFLICT (nombre) DO UPDATE SET protegida = TRUE" in PLANO

    def test_cada_area_guarda_su_color_sin_repetir(self):
        assert "ADD COLUMN IF NOT EXISTS color VARCHAR(7)" in PLANO
        assert re.search(r"CREATE UNIQUE INDEX IF NOT EXISTS \w+ ON areas_servicio \(color\) WHERE color IS NOT NULL", PLANO)
        # Carga inicial: los colores actuales en el orden actual; la protegida queda sin color (gris)
        assert "WHERE NOT protegida AND color IS NULL" in PLANO

    def test_elimina_la_regla_de_palabras_clave(self):
        # Los servicios nuevos entran en «Sin clasificar»; ninguna función asigna áreas
        assert "DROP FUNCTION IF EXISTS area_para_servicio(TEXT)" in PLANO
        assert "DROP FUNCTION IF EXISTS clasificar_area_servicio(TEXT)" in PLANO
        assert "CREATE OR REPLACE FUNCTION" not in PLANO

    def test_init_db_ejecuta_021_despues_de_017_y_020(self):
        script = (RAIZ / "docker" / "init-db.sh").read_text(encoding="utf-8")
        assert "/sql/021_catalogo_areas.sql" in script
        assert script.index("/sql/017_areas_servicio.sql") < script.index("/sql/021_catalogo_areas.sql")
        assert script.index("/sql/020_reglas_alerta.sql") < script.index("/sql/021_catalogo_areas.sql")


@pytest.fixture()
def cur():
    """Aplica 021 en una transacción que se revierte al terminar."""
    psycopg2 = pytest.importorskip("psycopg2")
    import importlib
    import config
    importlib.reload(config)
    try:
        conn = config.get_db_conn()
    except psycopg2.OperationalError:
        pytest.skip("sin base de datos")
    c = conn.cursor()
    c.execute("SELECT to_regclass('areas_servicio') IS NOT NULL")
    if not c.fetchone()[0]:
        conn.close()
        pytest.skip("la base no tiene 017 aplicada")
    c.execute(SQL)
    yield c
    conn.rollback()
    conn.close()


def test_sin_clasificar_queda_protegida(cur):
    cur.execute("SELECT protegida FROM areas_servicio WHERE nombre = 'Sin clasificar'")
    assert cur.fetchone()[0] is True


def test_las_areas_reciben_la_paleta_en_su_orden_y_la_protegida_queda_sin_color(cur):
    cur.execute("SELECT nombre, color FROM areas_servicio ORDER BY orden, nombre")
    colores = dict(cur.fetchall())
    assert colores["Medicina general"] == "#2A5299"
    assert colores["Salud oral"] == "#7DB33F"
    assert colores["Sin clasificar"] is None


def test_las_funciones_de_la_regla_ya_no_existen(cur):
    cur.execute("SELECT count(*) FROM pg_proc WHERE proname IN ('clasificar_area_servicio', 'area_para_servicio')")
    assert cur.fetchone()[0] == 0
