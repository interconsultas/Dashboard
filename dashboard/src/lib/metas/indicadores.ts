/**
 * Metas de indicadores de la agenda por año (022_metas_indicadores.sql).
 * Funciones puras: las usan el servidor y los componentes.
 */

/** Meta de inasistencia cuando no hay ninguna configurada: un dígito (menos del 10 %). */
export const META_INASISTENCIA_POR_DEFECTO = 0.1;

export interface MetaAnio {
  anio: number;
  /** Fracción: 0.10 = 10 %. */
  valor: number;
}

export interface MetaVigente {
  valor: number;
  /** Año cuya meta se usa; null = el valor por defecto. */
  anio_origen: number | null;
}

/** La meta del año; si no tiene, la del año anterior más reciente; si no hay, la de por defecto. */
export function metaVigente(metas: readonly MetaAnio[], anio: number): MetaVigente {
  const previa = metas.filter((m) => m.anio <= anio).sort((a, b) => b.anio - a.anio)[0];
  return previa ? { valor: previa.valor, anio_origen: previa.anio } : { valor: META_INASISTENCIA_POR_DEFECTO, anio_origen: null };
}

/** Año de un periodo AAAAMM. */
export function anioDePeriodo(periodo: number): number {
  return Math.floor(periodo / 100);
}

/** Meta válida: fracción mayor que 0 y menor que 1, con hasta 4 decimales (NUMERIC(6,4)). */
export function validarMetaInasistencia(valor: unknown): { valor: number } | { error: string } {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0 || valor >= 1) {
    return { error: "La meta debe estar entre 0 % y 100 %" };
  }
  if (Math.abs(valor * 10000 - Math.round(valor * 10000)) > 1e-9) {
    return { error: "La meta admite hasta dos decimales en porcentaje" };
  }
  return { valor };
}

/** La meta como porcentaje para textos: 0.1 → "10", 0.085 → "8,5". */
export function pctMeta(meta: number): string {
  return (meta * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 });
}
