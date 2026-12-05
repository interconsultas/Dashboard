import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { PERMISOS_API } from "@/lib/acceso";
import { parsePeriodo } from "@/lib/cumplimiento/periodo";
import { agruparDetalle, coberturaCarga, type DetalleCitas, type FilaServicioDb } from "@/lib/citas/detalle";

interface FilaCarga {
  fecha_inicial: string;
  fecha_final: string;
  archivo_fuente: string | null;
  cargado_en: Date | string;
}

/**
 * Todas las citas del informe de Agenda Web de un mes, por profesional y servicio,
 * con el rango cargado y su cobertura. Cada mes tiene una sola carga, acumulada
 * desde el día 1. Las sumas de plan agrupador y tiempo de servicio se acumulan
 * por servicio.
 */
export async function GET(request: Request) {
  const { error } = await requirePermiso(PERMISOS_API["/api/admin/citas/detalle"].GET);
  if (error) return error;

  const periodo = parsePeriodo(new URL(request.url).searchParams.get("periodo"));
  if (periodo === null) {
    return NextResponse.json({ error: "El periodo debe tener el formato AAAAMM" }, { status: 400 });
  }

  const [filas, periodos, cargas] = await Promise.all([
    query<FilaServicioDb>(
      `SELECT c.tipo_documento, c.documento::text AS documento,
              MAX(c.nombre_profesional) AS nombre,
              c.codigo_servicio, COALESCE(MAX(s.nombre_servicio), c.codigo_servicio) AS nombre_servicio,
              SUM(c.creadas)::int AS creadas,
              SUM(c.bloqueadas)::int AS bloqueadas,
              SUM(c.ofertadas)::int AS ofertadas,
              SUM(c.disponibles)::int AS disponibles,
              SUM(c.asignadas)::int AS asignadas,
              SUM(c.confirmadas)::int AS confirmadas,
              SUM(c.confirmadas_sin_atencion)::int AS confirmadas_sin_atencion,
              SUM(c.inasistidas)::int AS inasistidas,
              SUM(c.canceladas)::int AS canceladas,
              SUM(c.pendientes_por_asistir)::int AS pendientes_por_asistir
       FROM citas_profesional_servicio c
       LEFT JOIN servicios_citas s ON s.codigo_servicio = c.codigo_servicio
       WHERE c.periodo = $1
       GROUP BY c.tipo_documento, c.documento, c.codigo_servicio
       ORDER BY nombre, c.documento, c.codigo_servicio`,
      [periodo]
    ),
    query<{ periodo: number }>(
      `SELECT DISTINCT periodo FROM citas_profesional_servicio
       ORDER BY periodo DESC`
    ),
    query<FilaCarga>(
      `SELECT fecha_inicial, fecha_final, MAX(archivo_fuente) AS archivo_fuente, MAX(cargado_en) AS cargado_en
       FROM citas_profesional_servicio
       WHERE periodo = $1
       GROUP BY fecha_inicial, fecha_final`,
      [periodo]
    ),
  ]);

  const carga = cargas[0];
  const body: DetalleCitas = {
    periodo,
    periodos: periodos.map((p) => Number(p.periodo)),
    carga: carga
      ? {
          fecha_inicial: carga.fecha_inicial,
          fecha_final: carga.fecha_final,
          archivo_fuente: carga.archivo_fuente,
          cargado_en: new Date(carga.cargado_en).toISOString(),
          ...coberturaCarga(carga.fecha_inicial, carga.fecha_final),
        }
      : null,
    ...agruparDetalle(filas),
  };
  return NextResponse.json(body);
}
