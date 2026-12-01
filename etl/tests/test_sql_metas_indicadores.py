"""Tests de 022_metas_indicadores.sql (estructura como texto; datos en PostgreSQL
dentro de una transacción que se revierte; sin base de datos se omiten)."""
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent.parent
SQL = (RAIZ / "etl" / "sql" / "022_metas_indicadores.sql").read_text(encoding="utf-8")
PLANO = " ".join(SQL.split())


class TestEstructura:

    def test_es_idempotente_y_no_borra_datos(self):
        assert "CREATE TABLE IF NOT EXISTS metas_indicadores" in PLANO
        assert not re.search(r"\bDROP\b|\bDELETE\b|\bTRUNCATE\b", SQL, re.I)

    def test_una_meta_por_anio_e_indicador_como_fraccion(self):
        assert "PRIMARY KEY (anio, indicador)" in PLANO
        assert "CHECK (valor > 0 AND valor < 1)" in PLANO
        assert "CHECK (indicador IN ('inasistencia'))" in PLANO

    def test_siembra_el_10_por_ciento_de_2026_sin_pisar_lo_configurado(self):
        assert re.search(r"\(2026, 'inasistencia', 0\.10\)", PLANO)
        assert "ON CONFLICT (anio, indicador) DO NOTHING" in PLANO

    def test_init_db_ejecuta_022_despues_de_021(self):
        script = (RAIZ / "docker" / "init-db.sh").read_text(encoding="utf-8")
        assert script.index("/sql/021_catalogo_areas.sql") < script.index("/sql/022_metas_indicadores.sql")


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
    c = conn.cursor()
    c.execute(SQL)
    yield c
    conn.rollback()
    conn.close()


def test_rechaza_una_meta_fuera_de_rango(cur):
    psycopg2 = pytest.importorskip("psycopg2")
    with pytest.raises(psycopg2.errors.CheckViolation):
        cur.execute("INSERT INTO metas_indicadores (anio, indicador, valor) VALUES (2027, 'inasistencia', 1.5)")


def test_2026_queda_en_10_por_ciento(cur):
    cur.execute("SELECT valor FROM metas_indicadores WHERE anio = 2026 AND indicador = 'inasistencia'")
    assert float(cur.fetchone()[0]) == 0.10
