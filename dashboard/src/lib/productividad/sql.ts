/**
 * Consultas compartidas por /api/productividad y /api/productividad/profesional.
 * Los nombres de columna salen de listas fijas, nunca de la solicitud; los
 * valores viajan siempre como parámetros.
 */
import { CLAVES_METRICAS } from "./metricas";

/** SUM de cada métrica sobre v_citas_area (alias v). */
export const SUMAS = CLAVES_METRICAS.map((k) => `SUM(v.${k})::int AS ${k}`).join(",\n                ");

/** Todas las cargas del informe detallado: una por mes, acumulada desde el día 1. */
export const SQL_CARGAS = `SELECT DISTINCT periodo, fecha_inicial, fecha_final
         FROM citas_profesional_servicio
         ORDER BY fecha_inicial`;

/**
 * Profesionales × servicio de una carga (mes), con su área principal.
 * Parámetros: $1 periodo (YYYYMM).
 */
export const SQL_PROFESIONALES_CARGA = `SELECT v.documento::text AS documento,
                    MAX(v.nombre_profesional) AS nombre,
                    v.codigo_servicio, v.area, p.area_principal,
                    ${SUMAS}
             FROM v_citas_area v
             LEFT JOIN v_citas_area_principal p
               ON p.periodo = v.periodo
              AND p.tipo_documento = v.tipo_documento
              AND p.documento = v.documento
             WHERE v.periodo = $1
             GROUP BY v.documento, v.codigo_servicio, v.area, p.area_principal`;

/**
 * Comparación de servicios: sumas por mes × servicio × profesional de los
 * servicios pedidos en el rango. Parámetros: $1 códigos de servicio (text[]),
 * $2 y $3 periodos inicial y final (YYYYMM), incluidos.
 */
export const SQL_COMPARACION = `SELECT v.periodo, v.codigo_servicio, v.documento::text AS documento,
                    MAX(v.nombre_profesional) AS nombre,
                    ${SUMAS}
             FROM v_citas_area v
             WHERE v.codigo_servicio = ANY($1::text[])
               AND v.periodo BETWEEN $2 AND $3
             GROUP BY v.periodo, v.codigo_servicio, v.documento`;

/** Catálogo de los servicios pedidos. Parámetros: $1 códigos (text[]). */
export const SQL_SERVICIOS_CATALOGO = `SELECT codigo_servicio AS codigo, nombre_servicio AS nombre, area
             FROM servicios_citas
             WHERE codigo_servicio = ANY($1::text[])`;

/** pg puede entregar enteros grandes como texto: se normalizan a número. */
export function conNumeros<T extends object>(fila: T): T {
  const copia = { ...fila } as Record<string, unknown>;
  for (const k of CLAVES_METRICAS) copia[k] = Number(copia[k] ?? 0);
  return copia as T;
}
