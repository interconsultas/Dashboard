/**
 * Periodos del tablero de productividad. Cada carga del informe detallado es
 * un mes, acumulado desde el día 1 hasta la fecha de corte (fecha_final); una
 * carga nueva del mismo mes reemplaza a la anterior. La clave que viaja en la
 * URL es el periodo YYYYMM. Si el corte no es el último día del mes, la carga
 * es parcial (mes en curso) y se marca "acumulado al <día> <mes>".
 */
import { parsePeriodo } from "@/lib/cumplimiento/periodo";

export interface IdentidadCarga {
  periodo: number;
}

export interface RangoCarga extends IdentidadCarga {
  fecha_inicial: string;
  fecha_final: string;
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function claveCarga(c: IdentidadCarga): string {
  return String(c.periodo);
}

/** ¿El texto es una clave de periodo válida (YYYYMM)? */
export function esClavePeriodo(clave: string): boolean {
  return parsePeriodo(clave) !== null;
}

function partes(fecha: string): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return { anio, mes, dia };
}

/** Etiqueta corta para ejes: "Oct 2026". */
export function etiquetaCarga(c: IdentidadCarga): string {
  const mes = MESES_CORTOS[(c.periodo % 100) - 1];
  return `${mes[0].toUpperCase()}${mes.slice(1)} ${Math.floor(c.periodo / 100)}`;
}

/** Etiqueta larga para selectores y títulos: "Octubre 2026". */
export function etiquetaLargaCarga(c: IdentidadCarga): string {
  return `${MESES_LARGOS[(c.periodo % 100) - 1]} ${Math.floor(c.periodo / 100)}`;
}

/** ¿La carga termina antes del último día de su mes (mes en curso)? */
export function esCargaParcial(c: RangoCarga): boolean {
  const { anio, mes, dia } = partes(c.fecha_final);
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return dia < ultimoDia;
}

/** "acumulado al 12 dic" si el mes está incompleto; null si está completo. */
export function etiquetaCorte(c: RangoCarga): string | null {
  if (!esCargaParcial(c)) return null;
  const { mes, dia } = partes(c.fecha_final);
  return `acumulado al ${dia} ${MESES_CORTOS[mes - 1]}`;
}

/** "Diciembre 2026 · acumulado al 12 dic" (sin la marca si el mes está completo). */
export function etiquetaConCorte(p: { etiqueta_larga: string; corte: string | null }): string {
  return p.corte ? `${p.etiqueta_larga} · ${p.corte}` : p.etiqueta_larga;
}
