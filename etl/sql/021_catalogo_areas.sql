-- ============================================================
-- Dashboard de Autorizaciones — IPS Manizales
-- 021_catalogo_areas.sql
-- Catálogo de áreas editable desde Citas › Áreas (issue #70).
--
--   - areas_servicio.protegida: el área no se puede renombrar ni
--     eliminar desde la app.
--   - «Sin clasificar» (protegida, al final): destino de los servicios
--     cuya área de la regla ya no existe. Es también el área de los
--     servicios nuevos pendientes de clasificar (#69).
--   - area_para_servicio(nombre): el área de la regla por defecto
--     (clasificar_area_servicio) si sigue en el catálogo; si fue
--     renombrada o eliminada, «Sin clasificar». Así renombrar o borrar
--     un área nunca rompe una carga (FK de servicios_citas.area).
--     La usan el ETL (servicios nuevos) y «Restablecer a la regla».
--
-- Depende de 017. No toca las vistas de 006/013/015. Idempotente.
-- ============================================================

ALTER TABLE areas_servicio ADD COLUMN IF NOT EXISTS protegida BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO areas_servicio (nombre, orden, protegida) VALUES ('Sin clasificar', 999, TRUE)
ON CONFLICT (nombre) DO UPDATE SET protegida = TRUE;

-- $1 y no «nombre»: dentro de la subconsulta «nombre» sería la columna a.nombre
CREATE OR REPLACE FUNCTION area_para_servicio(nombre TEXT) RETURNS TEXT AS $$
    SELECT COALESCE(
        (SELECT a.nombre FROM areas_servicio a WHERE a.nombre = clasificar_area_servicio($1)),
        'Sin clasificar'
    )
$$ LANGUAGE sql STABLE;
