import { query } from "@/lib/db";
import { anioDePeriodo, metaVigente, type MetaAnio, type MetaVigente } from "./indicadores";

/** Metas de inasistencia configuradas, por año. */
export async function leerMetasInasistencia(): Promise<MetaAnio[]> {
  const filas = await query<{ anio: number; valor: string | number }>(
    `SELECT anio, valor FROM metas_indicadores WHERE indicador = 'inasistencia' ORDER BY anio`
  );
  return filas.map((f) => ({ anio: Number(f.anio), valor: Number(f.valor) }));
}

/** Meta de inasistencia vigente para el año de un periodo AAAAMM (sin periodo: el año en curso). */
export async function metaInasistenciaDe(periodo: number | null): Promise<MetaVigente> {
  const anio = periodo === null ? new Date().getFullYear() : anioDePeriodo(periodo);
  return metaVigente(await leerMetasInasistencia(), anio);
}
