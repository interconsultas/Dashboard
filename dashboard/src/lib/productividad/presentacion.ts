/**
 * Colores y formatos del tablero de productividad (prototipo aprobado por
 * el cliente). La paleta categórica pasa el validador de daltonismo; las
 * etiquetas visibles y la matriz cubren el contraste de los tonos claros.
 */
import { AREA_SIN_CLASIFICAR } from "@/lib/citas/areas";
import type { ComparacionPares } from "./tipos";
import { COLORES, ESCALA_SECUENCIAL, FUENTE_TEXTO, PALETA_CATEGORICA, PASO_TINTA_CLARA } from "@/lib/tema/tokens";

/* ── Colores (salen de los tokens de diseño: lib/tema/tokens) ── */

export const TINTA = COLORES.tinta;
export const TINTA_2 = COLORES["tinta-2"];
export const TINTA_3 = COLORES["tinta-3"];
export const REJILLA = COLORES.borde;
export const AZUL_SERIE = COLORES.primario;
export const NAVY = COLORES["primario-oscuro"];
export const ROJO_MALO = COLORES.critico;

/** Orden fijo: el color sigue al área (su posición en areas_servicio.orden). */
export const COLORES_AREA: readonly string[] = PALETA_CATEGORICA;
const GRIS_NEUTRO = COLORES.referencia;

/** Escala secuencial de un solo tono, de claro a oscuro (sale del azul del logo). */
export { ESCALA_SECUENCIAL };

export const FUENTE = FUENTE_TEXTO;

/** Color guardado de cada área (areas_servicio.color); las que no tienen van en gris. */
export type ColoresArea = Readonly<Record<string, string>>;

export function colorDeArea(area: string, colores: ColoresArea): string {
  return colores[area] ?? GRIS_NEUTRO;
}

/** Color por posición en una lista (Inteligencia, que aún no recibe los colores guardados). */
export function colorArea(area: string, areas: readonly string[]): string {
  const i = areas.indexOf(area);
  // «Sin clasificar» no es una categoría más: siempre gris. Pasadas ocho áreas
  // también gris (nunca un noveno color generado); se distinguen por su nombre.
  if (area === AREA_SIN_CLASIFICAR) return GRIS_NEUTRO;
  return i >= 0 && i < COLORES_AREA.length ? COLORES_AREA[i] : GRIS_NEUTRO;
}

/**
 * Color fijo de cada grupo de la comparación de servicios, por su posición:
 * el mismo en todas las gráficas y en el bloque de indicadores del grupo.
 */
export function colorGrupo(i: number): string {
  return PALETA_CATEGORICA[i % PALETA_CATEGORICA.length];
}

/** Formato condicional: tono de la escala según la posición de v entre lo y hi. */
export function celdaCalor(v: number | null, lo: number, hi: number): { fondo: string; tinta: string } | null {
  if (v === null) return null;
  const t = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0;
  const i = Math.round(t * (ESCALA_SECUENCIAL.length - 1));
  return { fondo: ESCALA_SECUENCIAL[i], tinta: i >= PASO_TINTA_CLARA ? "#fff" : TINTA };
}

/* ── Formatos ───────────────────────────────── */

const nf = new Intl.NumberFormat("es-CO");

export function fmtNumero(v: number): string {
  return nf.format(v);
}

export function fmtPct(v: number | null, decimales = 1): string {
  if (v === null) return "—";
  return `${(v * 100).toLocaleString("es-CO", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} %`;
}

/** "▲ 2,1 pp" / "▼ 10 %" / "= 0 %" */
export function fmtVariacion(v: number, tipo: "relativa" | "puntos"): string {
  const flecha = v > 0 ? "▲" : v < 0 ? "▼" : "=";
  const abs = Math.abs(v).toLocaleString("es-CO", { maximumFractionDigits: 1 });
  return `${flecha} ${abs}${tipo === "puntos" ? " pp" : " %"}`;
}

/* ── Buscador de profesional ────────────────── */

export interface OpcionProfesional {
  documento: string;
  nombre: string;
}

/** Valor de la opción del datalist. */
export function etiquetaProfesional(p: OpcionProfesional): string {
  return `${p.nombre} · ${p.documento}`;
}

/** Servicio para selectores y chips: "778 · TOMA DE MUESTRAS" (el cliente los identifica por código). */
export function etiquetaServicio(s: { codigo: string; nombre: string }): string {
  return `${s.codigo} · ${s.nombre}`;
}

/** Etiqueta del periodo sin el año final: "Sep 2026" → "Sep" (para "vs Sep"). */
export function sinAnio(etiqueta: string): string {
  return etiqueta.replace(/\s+\d{4}$/, "");
}

/** "Puesto 9 de 9 en LABORATORIO TOMA DE MUESTRA" / "Puesto 2 de 8 en el área Laboratorio". */
export function puestoEnGrupo(puesto: number, total: number, grupo: { tipo: "servicio" | "area"; nombre: string } | null): string {
  const base = `Puesto ${fmtNumero(puesto)} de ${fmtNumero(total)}`;
  if (!grupo) return base;
  return grupo.tipo === "servicio" ? `${base} en ${grupo.nombre}` : `${base} en el área ${grupo.nombre}`;
}

/** Fila del ranking de inasistencia de la ficha: un compañero o el propio profesional. */
export interface FilaRankingPares {
  documento: string;
  nombre: string;
  pct_inasistencia: number;
  asignadas: number;
  /** 1 = menor inasistencia; los empates comparten el mejor puesto. */
  puesto: number;
  propio: boolean;
}

/** Compañeros y el profesional (si tiene valor propio) de menor a mayor inasistencia. */
export function rankingPares(
  c: ComparacionPares,
  profesional: { documento: string; nombre: string; asignadas: number }
): FilaRankingPares[] {
  const filas = c.companeros.map((p) => ({ ...p, propio: false }));
  if (c.propio !== null) filas.push({ ...profesional, pct_inasistencia: c.propio, propio: true });
  // Orden estable: los compañeros ya vienen por nombre; a igual %, el profesional va primero
  filas.sort((x, y) => x.pct_inasistencia - y.pct_inasistencia || Number(y.propio) - Number(x.propio));
  return filas.map((f) => ({ ...f, puesto: 1 + filas.filter((o) => o.pct_inasistencia < f.pct_inasistencia).length }));
}

/** Filas visibles del ranking plegado: las `limite` primeras y siempre la del profesional. */
export function filasVisiblesPares<T extends { propio: boolean }>(filas: readonly T[], expandido: boolean, limite = 10): T[] {
  if (expandido || filas.length <= limite) return [...filas];
  const primeras = filas.slice(0, limite);
  const propia = filas.find((f) => f.propio);
  return propia && !primeras.includes(propia) ? [...primeras, propia] : primeras;
}
