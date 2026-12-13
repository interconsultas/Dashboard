-- ============================================================
-- Dashboard de Autorizaciones — IPS Manizales
-- 024_reglas_personalizadas.sql
-- Inteligencia › Alertas: reglas personalizadas (issue #104).
--
--   - reglas_alerta.tipo: 'sistema' (las cuatro de 020, con evaluador
--     propio) o 'personalizada' (creada desde el panel de reglas). Las
--     filas existentes quedan como 'sistema'.
--   - Condición de una personalizada: indicador (inasistencia,
--     disponibilidad o asignación) × nivel (área, servicio o profesional),
--     área opcional (NULL = todas), operador (mayor/menor que el umbral),
--     umbral, periodos (meses seguidos) y mínimo. Por profesional solo hay
--     inasistencia del último periodo: indicador 'inasistencia' y periodos 1.
--     Las del sistema dejan esas columnas en NULL.
--   - area → areas_servicio(nombre): ON UPDATE CASCADE (Citas › Áreas puede
--     renombrar) y ON DELETE RESTRICT: un área en uso por una regla no se
--     elimina (con SET NULL la regla pasaría en silencio a todas las áreas;
--     la API de áreas responde 409 con un mensaje claro).
--   - Nombres únicos sin distinguir mayúsculas (ux_reglas_alerta_nombre).
--   - creado_por/_en: quién y cuándo creó la regla (las del sistema: NULL).
--   - Los catálogos (indicador, nivel, operador) viven en
--     dashboard/src/lib/inteligencia/reglas.ts; la API valida antes de
--     escribir. No cambia permisos_rol: crear, editar y eliminar exigen
--     'editar' en la sección 'inteligencia'.
--
-- Depende de 017 (areas_servicio) y 020. No crea vistas: no depende de las
-- que recrea 006. Idempotente.
-- ============================================================

ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS tipo VARCHAR(15) NOT NULL DEFAULT 'sistema';
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS indicador VARCHAR(20);
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS nivel VARCHAR(15);
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS operador VARCHAR(10);
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS area VARCHAR(50);
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS creado_por VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_tipo') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_tipo
            CHECK (tipo IN ('sistema', 'personalizada'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_indicador') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_indicador
            CHECK (indicador IS NULL OR indicador IN ('inasistencia', 'disponibilidad', 'asignacion'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_nivel') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_nivel
            CHECK (nivel IS NULL OR nivel IN ('area', 'servicio', 'profesional'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_operador') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_operador
            CHECK (operador IS NULL OR operador IN ('mayor', 'menor'));
    END IF;

    -- Las del sistema no llevan condición; las personalizadas la llevan completa
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_condicion') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_condicion
            CHECK (
                (tipo = 'sistema' AND indicador IS NULL AND nivel IS NULL AND operador IS NULL AND area IS NULL)
                OR (tipo = 'personalizada' AND indicador IS NOT NULL AND nivel IS NOT NULL AND operador IS NOT NULL
                    AND umbral IS NOT NULL AND periodos IS NOT NULL AND minimo IS NOT NULL)
            );
    END IF;

    -- Por profesional solo hay inasistencia del último periodo
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_reglas_alerta_profesional') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT ck_reglas_alerta_profesional
            CHECK (nivel IS DISTINCT FROM 'profesional' OR (indicador = 'inasistencia' AND periodos = 1));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_reglas_alerta_area') THEN
        ALTER TABLE reglas_alerta ADD CONSTRAINT fk_reglas_alerta_area
            FOREIGN KEY (area) REFERENCES areas_servicio (nombre) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS ux_reglas_alerta_nombre ON reglas_alerta (lower(nombre));
