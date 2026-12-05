-- ============================================================
-- Dashboard de Autorizaciones — IPS Manizales
-- 023_citas_carga_mensual.sql
-- Una sola carga de citas por mes, acumulada desde el día 1 (issue #59).
--
-- Cada informe de Agenda Web va del día 1 del mes a la fecha de corte
-- y una carga nueva del mismo periodo reemplaza a la anterior, así que
-- desaparece la distinción mensual/semanal:
--
--   1. Validación (solo mientras exista granularidad, es decir, la
--      primera vez): si alguna carga existente no es un mes completo
--      (no empieza el día 1, no termina el último día del mes o cruza
--      dos meses) o un periodo tiene más de un rango, la migración
--      falla con RAISE EXCEPTION y no modifica nada. Después ya hay
--      cortes parciales legítimos del mes en curso, así que volver a
--      ejecutar 023 no los valida.
--   2. Quita la columna granularidad (con su CHECK) e idx_cps_rango de
--      citas_profesional_servicio; las consultas van por periodo
--      (idx_cps_periodo, ya creado en 016).
--   3. Recrea v_citas_area y v_citas_area_principal por periodo. Son
--      las mismas vistas de 017 sin granularidad; desde aquí viven solo
--      en este archivo (017 ya no las define).
--
-- Debe ejecutarse después de 017 (usa areas_servicio y servicios_citas.
-- area). Nada más depende de estas vistas en la base de datos (el
-- tablero las consulta en tiempo de ejecución) y no toca las vistas de
-- 006/013/015. Idempotente: en una instalación nueva, 016 ya no crea
-- granularidad y los DROP ... IF EXISTS no hacen nada.
-- ============================================================

BEGIN;

DO $$
DECLARE
    detalle TEXT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'citas_profesional_servicio'
          AND column_name = 'granularidad'
    ) THEN
        RETURN;   -- ya migrada o instalación nueva
    END IF;

    SELECT string_agg(DISTINCT format('%s (%s a %s)', periodo,
                                      to_char(fecha_inicial, 'DD/MM/YYYY'),
                                      to_char(fecha_final, 'DD/MM/YYYY')), ', ')
      INTO detalle
      FROM citas_profesional_servicio
     WHERE EXTRACT(DAY FROM fecha_inicial) <> 1
        OR fecha_final <> (date_trunc('month', fecha_inicial) + INTERVAL '1 month - 1 day')::date
        OR periodo <> EXTRACT(YEAR FROM fecha_inicial)::int * 100 + EXTRACT(MONTH FROM fecha_inicial)::int;
    IF detalle IS NOT NULL THEN
        RAISE EXCEPTION 'Hay cargas de citas que no son de mes completo: %. Elimínelas o recárguelas como mes completo antes de ejecutar 023.', detalle;
    END IF;

    SELECT string_agg(periodo::text, ', ' ORDER BY periodo)
      INTO detalle
      FROM (
          SELECT periodo
            FROM citas_profesional_servicio
           GROUP BY periodo
          HAVING COUNT(DISTINCT (fecha_inicial, fecha_final)) > 1
      ) repetidos;
    IF detalle IS NOT NULL THEN
        RAISE EXCEPTION 'Hay periodos de citas con más de un rango cargado: %. Deje una sola carga por mes antes de ejecutar 023.', detalle;
    END IF;
END
$$;

DROP VIEW IF EXISTS v_citas_area_principal;
DROP VIEW IF EXISTS v_citas_area;

DROP INDEX IF EXISTS idx_cps_rango;
-- Elimina también su CHECK (granularidad IN ('mensual', 'semanal'))
ALTER TABLE citas_profesional_servicio DROP COLUMN IF EXISTS granularidad;
CREATE INDEX IF NOT EXISTS idx_cps_periodo ON citas_profesional_servicio (periodo);

-- Cada fila del informe detallado con el servicio y su área
CREATE VIEW v_citas_area AS
SELECT c.id,
       c.tipo_documento,
       c.documento,
       c.nombre_profesional,
       c.codigo_ips,
       c.nombre_ips,
       c.codigo_servicio,
       s.nombre_servicio,
       s.area,
       a.orden AS area_orden,
       c.plan_agrupador,
       c.tiempo_servicio,
       c.creadas,
       c.bloqueadas,
       c.ofertadas,
       c.disponibles,
       c.asignadas,
       c.confirmadas,
       c.confirmadas_sin_atencion,
       c.inasistidas,
       c.canceladas,
       c.pendientes_por_asistir,
       c.fecha_inicial,
       c.fecha_final,
       c.periodo
FROM citas_profesional_servicio c
JOIN servicios_citas s ON s.codigo_servicio = c.codigo_servicio
JOIN areas_servicio a ON a.nombre = s.area;

-- Área principal de cada profesional en cada mes: la de más citas
-- asignadas; en empate, la primera según areas_servicio.orden.
CREATE VIEW v_citas_area_principal AS
SELECT DISTINCT ON (periodo, tipo_documento, documento)
       periodo,
       fecha_inicial,
       fecha_final,
       tipo_documento,
       documento,
       area AS area_principal,
       asignadas AS asignadas_area_principal
FROM (
    SELECT periodo, fecha_inicial, fecha_final, tipo_documento, documento,
           area, area_orden, SUM(asignadas)::int AS asignadas
    FROM v_citas_area
    GROUP BY periodo, fecha_inicial, fecha_final, tipo_documento, documento,
             area, area_orden
) por_area
ORDER BY periodo, tipo_documento, documento, asignadas DESC, area_orden;

COMMIT;
