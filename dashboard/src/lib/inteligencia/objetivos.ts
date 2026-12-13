/**
 * Simulador asistido por objetivos. Módulo puro: a partir de la base del
 * periodo (./simulador) y del historial de meses completos arma el plan que
 * lleva a cada objetivo, dice si es realista y guía al usuario mientras
 * ajusta las palancas.
 *
 * Objetivos:
 *   - inasistencia: llevarla justo bajo la meta del año.
 *   - disponibilidad: bajar las citas sin asignar al mejor mes completo del
 *     historial (≥ 2 meses); sin historial, 5 pp menos que hoy.
 *   - atender: N citas atendidas más. Primero las tasas (inasistencia y
 *     disponibilidad, si mejoran) y, si no alcanza, el mínimo de
 *     profesionales que cierra la brecha (confirmado con simular por el
 *     redondeo). Δ oferta por profesional queda solo manual.
 *
 * El realismo compara tasas (válidas aun con el mes en curso) contra los
 * meses completos: realista si algún mes lo logró, exigente si queda a 2 pp o
 * menos del mejor mes, sin precedente si está más lejos.
 */
import { pctMeta } from "@/lib/metas/indicadores";
import { fmtNumero, fmtPct } from "@/lib/productividad/presentacion";
import type { PuntoSerie } from "@/lib/productividad/tipos";
import {
  limitesPalancas,
  objetivoMetaInasistencia,
  palancasBase,
  resultadoBase,
  simular,
  type BaseSimulador,
  type ClavePalanca,
  type Palancas,
  type ResultadoSimulador,
} from "./simulador";

export { textoEquivalencia } from "./simulador";

/* ── Tipos ─────────────────────────────────── */

export type Objetivo = "inasistencia" | "disponibilidad" | "atender";

export const OBJETIVOS: readonly Objetivo[] = ["inasistencia", "disponibilidad", "atender"];

export function esObjetivo(v: string): v is Objetivo {
  return (OBJETIVOS as readonly string[]).includes(v);
}

/** Tasas de un mes completo; null sin base (sin asignadas u ofertadas). */
export interface TasaMes {
  clave: string;
  etiqueta: string;
  inasistencia: number | null;
  disponibilidad: number | null;
}

export type NivelRealismo = "realista" | "exigente" | "sin_precedente" | "sin_historial";

export interface Realismo {
  nivel: NivelRealismo;
  /** Realista: el mes más reciente que lo logró; si no, el mejor mes. */
  referencia: { etiqueta: string; valor: number } | null;
  /** Motivo cuando no sale de un mes del historial (p. ej. cuántos profesionales suma). */
  detalle?: string;
}

export interface PasoPlan {
  clave: ClavePalanca;
  texto: string;
  /** Citas atendidas que suma este paso sobre los anteriores. */
  ganancia: number;
}

export interface PlanObjetivo {
  objetivo: Objetivo;
  /**
   * Inasistencia y disponibilidad: la tasa objetivo (fracción).
   * Atender: las citas atendidas a las que se quiere llegar.
   */
  valorObjetivo: number;
  /** Atender: N citas más pedidas. */
  citas: number | null;
  /** Solo las palancas que mueve el plan; el resto sigue al valor real. */
  palancas: Partial<Palancas>;
  pasos: PasoPlan[];
  yaCumple: boolean;
  alcanzable: boolean;
  realismo: Realismo;
  /** simular con las palancas del plan. */
  escenario: ResultadoSimulador;
}

/* ── Constantes ─────────────────────────────── */

/** Distancia al mejor mes (en fracción) con la que un objetivo es exigente. */
export const MARGEN_EXIGENTE = 0.02;
/** Meses completos necesarios para fijar el objetivo de disponibilidad. */
const MIN_MESES_HISTORIAL = 2;
/** Sin historial, el objetivo de disponibilidad baja estos puntos. */
const BAJA_SIN_HISTORIAL = 0.05;
/** Atender: N por defecto, en fracción de las atendidas actuales. */
const FRACCION_CITAS_SUGERIDAS = 0.05;
/** Atender: más profesionales que esta fracción de la planta es exigente. */
const FRACCION_PROFESIONALES_EXIGENTE = 0.1;
const TOLERANCIA = 1e-9;

const GRAVEDAD: Record<NivelRealismo, number> = { realista: 0, sin_historial: 1, exigente: 2, sin_precedente: 3 };

/* ── Historial y realismo ───────────────────── */

/** Tasas de los meses completos de la serie (el mes en curso no cuenta). */
export function historialTasas(serie: readonly PuntoSerie[]): TasaMes[] {
  return serie
    .filter((p) => !p.parcial)
    .map((p) => ({ clave: p.clave, etiqueta: p.etiqueta, inasistencia: p.pct_inasistencia, disponibilidad: p.pct_disponibilidad }));
}

function serieDe(historial: readonly TasaMes[], tasa: "inasistencia" | "disponibilidad"): { etiqueta: string; valor: number }[] {
  return historial.flatMap((m) => (m[tasa] === null ? [] : [{ etiqueta: m.etiqueta, valor: m[tasa] as number }]));
}

/** Realismo de una tasa objetivo (más baja es mejor) contra el historial, en orden cronológico. */
export function realismoTasa(
  objetivo: number,
  historia: readonly { etiqueta: string; valor: number }[],
  margen = MARGEN_EXIGENTE
): Realismo {
  if (historia.length === 0) return { nivel: "sin_historial", referencia: null };
  const lograron = historia.filter((m) => m.valor <= objetivo + TOLERANCIA);
  if (lograron.length > 0) return { nivel: "realista", referencia: lograron[lograron.length - 1] };
  const mejor = historia.reduce((a, b) => (b.valor < a.valor ? b : a));
  return { nivel: mejor.valor - objetivo <= margen + TOLERANCIA ? "exigente" : "sin_precedente", referencia: mejor };
}

/** "Realista: ya lo logró en Mar 2026" */
export function textoRealismo(r: Realismo): string {
  const ref = r.referencia;
  if (r.nivel === "sin_historial") return "Sin historial suficiente";
  if (!ref) {
    const nivel = r.nivel === "realista" ? "Realista" : r.nivel === "exigente" ? "Exigente" : "Sin precedente";
    return r.detalle ? `${nivel}: ${r.detalle}` : nivel;
  }
  if (r.nivel === "realista") return `Realista: ya lo logró en ${ref.etiqueta}`;
  const mejor = `su mejor mes fue ${ref.etiqueta} (${fmtPct(ref.valor)})`;
  return r.nivel === "exigente" ? `Exigente: ${mejor}` : `Sin precedente: ${mejor}`;
}

function peor(a: Realismo, b: Realismo): Realismo {
  return GRAVEDAD[b.nivel] > GRAVEDAD[a.nivel] ? b : a;
}

/* ── Planes ─────────────────────────────────── */

const plural = (n: number, singular: string, varias: string) => `${fmtNumero(Math.abs(n))} ${Math.abs(n) === 1 ? singular : varias}`;

function escenarioCon(b: BaseSimulador, palancas: Partial<Palancas>): ResultadoSimulador {
  return simular(b, { ...palancasBase(b), ...palancas });
}

function pasoInasistencia(b: BaseSimulador, previas: Partial<Palancas>): { palancas: Partial<Palancas>; paso: PasoPlan } | null {
  const objetivo = objetivoMetaInasistencia(b.meta);
  const real = palancasBase(b);
  if (resultadoBase(b).cumple_meta !== false || real.pctInasistencia <= objetivo + TOLERANCIA) return null;
  const antes = escenarioCon(b, previas);
  const palancas = { ...previas, pctInasistencia: objetivo };
  const despues = escenarioCon(b, palancas);
  const menos = antes.inasistidas - despues.inasistidas;
  return {
    palancas,
    paso: {
      clave: "pctInasistencia",
      texto: `Bajar la inasistencia de ${fmtPct(real.pctInasistencia)} a ${fmtPct(objetivo)} (${plural(menos, "inasistencia", "inasistencias")} menos)`,
      ganancia: despues.atendidas - antes.atendidas,
    },
  };
}

/** Objetivo de disponibilidad: el mejor mes completo o, sin historial, 5 pp menos. */
function objetivoDisponibilidad(b: BaseSimulador, historial: readonly TasaMes[]): { valor: number; conHistorial: boolean } {
  const serie = serieDe(historial, "disponibilidad");
  if (serie.length >= MIN_MESES_HISTORIAL) return { valor: Math.min(...serie.map((m) => m.valor)), conHistorial: true };
  return { valor: Math.max(0, palancasBase(b).pctDisponibilidad - BAJA_SIN_HISTORIAL), conHistorial: false };
}

function realismoDisponibilidad(objetivo: { valor: number; conHistorial: boolean }, historial: readonly TasaMes[]): Realismo {
  return objetivo.conHistorial ? realismoTasa(objetivo.valor, serieDe(historial, "disponibilidad")) : { nivel: "sin_historial", referencia: null };
}

function pasoDisponibilidad(
  b: BaseSimulador,
  objetivo: number,
  previas: Partial<Palancas>
): { palancas: Partial<Palancas>; paso: PasoPlan } | null {
  const real = palancasBase(b);
  if (real.pctDisponibilidad <= objetivo + TOLERANCIA) return null;
  const antes = escenarioCon(b, previas);
  const palancas = { ...previas, pctDisponibilidad: objetivo };
  const despues = escenarioCon(b, palancas);
  const mas = despues.asignadas - antes.asignadas;
  return {
    palancas,
    paso: {
      clave: "pctDisponibilidad",
      texto: `Asignar más agenda: citas sin asignar de ${fmtPct(real.pctDisponibilidad)} a ${fmtPct(objetivo)} (${plural(mas, "cita más asignada", "citas más asignadas")})`,
      ganancia: despues.atendidas - antes.atendidas,
    },
  };
}

function armar(
  objetivo: Objetivo,
  b: BaseSimulador,
  valorObjetivo: number,
  palancas: Partial<Palancas>,
  pasos: PasoPlan[],
  realismo: Realismo,
  extra: Partial<Pick<PlanObjetivo, "yaCumple" | "alcanzable" | "citas">> = {}
): PlanObjetivo {
  return {
    objetivo,
    valorObjetivo,
    citas: null,
    palancas,
    pasos,
    yaCumple: pasos.length === 0,
    alcanzable: true,
    realismo,
    escenario: escenarioCon(b, palancas),
    ...extra,
  };
}

/** Llevar la inasistencia justo bajo la meta del año. */
export function planInasistencia(b: BaseSimulador, historial: readonly TasaMes[]): PlanObjetivo {
  const objetivo = objetivoMetaInasistencia(b.meta);
  const realismo = realismoTasa(objetivo, serieDe(historial, "inasistencia"));
  const r = pasoInasistencia(b, {});
  return armar("inasistencia", b, objetivo, r?.palancas ?? {}, r ? [r.paso] : [], realismo);
}

/** Aprovechar la agenda disponible: citas sin asignar al nivel del mejor mes. */
export function planDisponibilidad(b: BaseSimulador, historial: readonly TasaMes[]): PlanObjetivo {
  const objetivo = objetivoDisponibilidad(b, historial);
  const r = pasoDisponibilidad(b, objetivo.valor, {});
  return armar("disponibilidad", b, objetivo.valor, r?.palancas ?? {}, r ? [r.paso] : [], realismoDisponibilidad(objetivo, historial));
}

/** N por defecto: 5 % de las atendidas actuales, redondeado a 10 (mínimo 10). */
export function citasSugeridas(actual: Pick<ResultadoSimulador, "atendidas">): number {
  return Math.max(10, Math.round((actual.atendidas * FRACCION_CITAS_SUGERIDAS) / 10) * 10);
}

/** Atender N citas más: tasas primero, después el mínimo de profesionales. */
export function planAtender(b: BaseSimulador, historial: readonly TasaMes[], citas: number): PlanObjetivo {
  const actual = resultadoBase(b);
  const meta = actual.atendidas + citas;
  const llega = (p: Partial<Palancas>) => escenarioCon(b, p).atendidas >= meta;

  let palancas: Partial<Palancas> = {};
  const pasos: PasoPlan[] = [];
  let realismo: Realismo | null = null;
  if (citas <= 0) return armar("atender", b, meta, {}, [], { nivel: "realista", referencia: null }, { citas });

  const inas = llega(palancas) ? null : pasoInasistencia(b, palancas);
  if (inas) {
    palancas = inas.palancas;
    pasos.push(inas.paso);
    realismo = realismoTasa(objetivoMetaInasistencia(b.meta), serieDe(historial, "inasistencia"));
  }
  const objetivoDisp = objetivoDisponibilidad(b, historial);
  const disp = llega(palancas) ? null : pasoDisponibilidad(b, objetivoDisp.valor, palancas);
  if (disp) {
    palancas = disp.palancas;
    pasos.push(disp.paso);
    const r = realismoDisponibilidad(objetivoDisp, historial);
    realismo = realismo ? peor(realismo, r) : r;
  }

  let alcanzable = true;
  if (!llega(palancas)) {
    const { max } = limitesPalancas(b).deltaProfesionales;
    let delta = 0;
    for (let d = 1; d <= max; d++) {
      delta = d;
      if (llega({ ...palancas, deltaProfesionales: d })) break;
    }
    if (delta > 0) {
      const antes = escenarioCon(b, palancas);
      palancas = { ...palancas, deltaProfesionales: delta };
      const despues = escenarioCon(b, palancas);
      pasos.push({
        clave: "deltaProfesionales",
        texto: `Sumar ${plural(delta, "profesional", "profesionales")} con agenda (${fmtNumero(b.profesionales + delta)} en total)`,
        ganancia: despues.atendidas - antes.atendidas,
      });
    }
    alcanzable = llega(palancas);
    const porProfesionales: Realismo =
      delta > b.profesionales * FRACCION_PROFESIONALES_EXIGENTE
        ? { nivel: "exigente", referencia: null, detalle: `suma más del ${FRACCION_PROFESIONALES_EXIGENTE * 100} % de los profesionales actuales` }
        : { nivel: "realista", referencia: null };
    realismo = realismo ? peor(realismo, porProfesionales) : porProfesionales;
    if (!alcanzable) realismo = { nivel: "sin_precedente", referencia: null, detalle: "ni con el máximo de profesionales se alcanza" };
  }

  return armar("atender", b, meta, palancas, pasos, realismo ?? { nivel: "realista", referencia: null }, {
    citas,
    yaCumple: false,
    alcanzable,
  });
}

/** Plan del objetivo elegido; atender sin N usa las citas sugeridas. */
export function planObjetivo(
  objetivo: Objetivo,
  b: BaseSimulador,
  historial: readonly TasaMes[],
  citas: number | null = null
): PlanObjetivo {
  if (objetivo === "inasistencia") return planInasistencia(b, historial);
  if (objetivo === "disponibilidad") return planDisponibilidad(b, historial);
  return planAtender(b, historial, citas ?? citasSugeridas(resultadoBase(b)));
}

/* ── Guía mientras se ajusta ────────────────── */

/** Frase que acompaña las palancas: cuánto falta para el objetivo con el escenario actual. */
export function guiaEscenario(plan: PlanObjetivo, escenario: ResultadoSimulador, actual: ResultadoSimulador): string {
  if (plan.objetivo === "inasistencia") {
    if (escenario.cumple_meta !== false) {
      return `Con estos ajustes la inasistencia queda bajo la meta del ${pctMeta(escenario.meta)} %.`;
    }
    return `Con estos ajustes aún faltan ${plural(escenario.inasistencias_a_evitar, "inasistencia", "inasistencias")} por evitar para la meta.`;
  }
  if (plan.objetivo === "disponibilidad") {
    const faltan = escenario.disponibles - Math.round(escenario.ofertadas * plan.valorObjetivo);
    if (faltan <= 0) return `Con estos ajustes las citas sin asignar quedan en ${fmtPct(escenario.pct_disponibilidad)}: se cumple el objetivo.`;
    return `Con estos ajustes aún faltan ${plural(faltan, "cita", "citas")} por asignar para llegar al ${fmtPct(plan.valorObjetivo)} sin asignar.`;
  }
  const n = plan.valorObjetivo - actual.atendidas;
  const faltan = plan.valorObjetivo - escenario.atendidas;
  if (faltan <= 0) {
    return `Con estos ajustes se atenderían ${plural(escenario.atendidas - actual.atendidas, "cita", "citas")} más: se cumple el objetivo de +${fmtNumero(n)}.`;
  }
  return `Con estos ajustes aún faltan ${plural(faltan, "cita confirmada", "citas confirmadas")} para el objetivo de +${fmtNumero(n)}.`;
}
