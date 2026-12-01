-- ============================================================
-- Dashboard de Autorizaciones — IPS Manizales
-- 021_catalogo_areas.sql
-- Catálogo de áreas editable desde Citas › Áreas (issue #70).
--
--   - areas_servicio.protegida: el área no se puede renombrar ni
--     eliminar desde la app.
--   - areas_servicio.color: color de la paleta de áreas (PALETA_AREAS
--     en dashboard/src/lib/tema/tokens.ts), único por área. NULL = gris.
--     La carga inicial da a cada área el color que ya tenía por su orden.
--   - «Sin clasificar» (protegida, al final): área de los servicios
--     nuevos hasta que se les asigne una en el resultado de la carga.
--   - Se elimina la regla de palabras clave (clasificar_area_servicio de
--     017): ningún servicio recibe un área automática. Los servicios
--     existentes conservan la suya.
--
-- Depende de 017. No toca las vistas de 006/013/015. Idempotente.
-- ============================================================

ALTER TABLE areas_servicio ADD COLUMN IF NOT EXISTS protegida BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE areas_servicio ADD COLUMN IF NOT EXISTS color VARCHAR(7);
CREATE UNIQUE INDEX IF NOT EXISTS ux_areas_servicio_color ON areas_servicio (color) WHERE color IS NOT NULL;

INSERT INTO areas_servicio (nombre, orden, protegida) VALUES ('Sin clasificar', 999, TRUE)
ON CONFLICT (nombre) DO UPDATE SET protegida = TRUE;

-- Solo las áreas sin color (primera ejecución): cada una recibe el color que
-- ya tenía en el tablero según su orden; pasadas 12 quedan en gris.
UPDATE areas_servicio a SET color = (ARRAY[
    '#2A5299', '#7DB33F', '#D9669B', '#E0A100', '#1BA39C', '#E8833A',
    '#6A4FB3', '#D64545', '#8090FD', '#863E07', '#96026D', '#0C853D'
])[n.pos]
FROM (
    SELECT nombre, row_number() OVER (ORDER BY orden, nombre) AS pos
    FROM areas_servicio
    WHERE NOT protegida AND color IS NULL
) n
WHERE a.nombre = n.nombre AND n.pos <= 12
  AND NOT EXISTS (SELECT 1 FROM areas_servicio c WHERE c.color IS NOT NULL);

-- Sin regla de palabras clave: el área la elige una persona (#69, #70)
DROP FUNCTION IF EXISTS area_para_servicio(TEXT);
DROP FUNCTION IF EXISTS clasificar_area_servicio(TEXT);
