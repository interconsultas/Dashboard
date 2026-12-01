-- ============================================================
-- Dashboard de Autorizaciones — IPS Manizales
-- 022_metas_indicadores.sql
-- Metas de indicadores de la agenda por año (issue #67), editables en
-- Metas › Meta de inasistencia.
--
--   - metas_indicadores(anio, indicador, valor): valor como fracción
--     (0.10 = 10 %). Hoy solo 'inasistencia'; la tabla admite otros
--     indicadores ampliando el CHECK.
--   - Vigencia (dashboard/src/lib/metas/indicadores.ts): un año usa su
--     meta; si no tiene, la del año anterior más reciente; sin ninguna,
--     10 %. Cada periodo se evalúa con la meta de su año.
--   - Registra quién y cuándo la cambió (actualizado_por/_en).
--   - ON CONFLICT DO NOTHING: volver a ejecutar no pisa lo configurado.
--
-- No depende de las vistas de 006/013/015. Idempotente.
-- ============================================================

CREATE TABLE IF NOT EXISTS metas_indicadores (
    anio            INT NOT NULL CHECK (anio BETWEEN 2000 AND 2100),
    indicador       VARCHAR(40) NOT NULL CHECK (indicador IN ('inasistencia')),
    valor           NUMERIC(6,4) NOT NULL CHECK (valor > 0 AND valor < 1),
    actualizado_por VARCHAR(150),
    actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (anio, indicador)
);

INSERT INTO metas_indicadores (anio, indicador, valor) VALUES (2026, 'inasistencia', 0.10)
ON CONFLICT (anio, indicador) DO NOTHING;
