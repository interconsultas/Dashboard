/**
 * "Dónde actuar" del simulador por objetivos. Módulo puro sobre la respuesta
 * de GET /api/productividad (ya filtrada por área y servicio).
 *
 * Nivel según el filtro: sin filtro, áreas; con un área, sus servicios; con
 * un servicio, solo profesionales.
 *
 * Medida (citas):
 *   - inasistencia y atender: inasistidas por encima de la meta
 *     (inasistidasSobreMeta, la misma de "inasistencias por evitar").
 *   - disponibilidad: citas sin asignar en áreas y servicios; en
 *     profesionales, las que superan el % sin asignar promedio del filtro.
 * Profesionales: solo con ≥ MIN_ASIGNADAS_DESTACADO asignadas y por encima
 * del objetivo. "Aporta" = su parte del total de esa medida en el nivel.
 */
import { aQueryString, queryConFicha, type FiltrosProductividad } from "@/lib/productividad/filtros";
import type { Indicadores } from "@/lib/productividad/metricas";
import { fmtPct } from "@/lib/productividad/presentacion";
import { MIN_ASIGNADAS_DESTACADO } from "@/lib/productividad/profesionales";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { RUTA_PRODUCTIVIDAD } from "./alertas";
import type { Objetivo } from "./objetivos";
import { inasistidasSobreMeta } from "./simulador";

export const MAX_DONDE_ACTUAR = 5;

export type NivelDondeActuar = "areas" | "servicios" | "profesionales";

export interface FilaDondeActuar {
  id: string;
  nombre: string;
  /** Citas de la medida del objetivo (enteras). */
  citas: number;
  /** citas ÷ total de la medida en el nivel (fracción). */
  aporta: number;
  /** "15,6 % de inasistencia" / "14,3 % sin asignar" */
  detalle: string;
  /** Productividad filtrada (o la ficha del profesional). */
  enlace: string;
}

export interface DondeActuar {
  nivel: NivelDondeActuar;
  grupos: FilaDondeActuar[];
  profesionales: FilaDondeActuar[];
}

export interface FiltroSimulador {
  area: string | null;
  /** codigo_servicio */
  servicio: string | null;
}

interface Candidata {
  id: string;
  nombre: string;
  citas: number;
  detalle: string;
  enlace: string;
}

function ranking(candidatas: readonly Candidata[], max: number): FilaDondeActuar[] {
  const positivas = candidatas.filter((c) => c.citas > 0);
  const total = positivas.reduce((s, c) => s + c.citas, 0);
  return positivas
    .sort((a, b) => b.citas - a.citas || a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, max)
    .map((c) => ({ ...c, aporta: total > 0 ? c.citas / total : 0 }));
}

/** Áreas, servicios o profesionales donde más pesa el objetivo, con enlace a Productividad. */
export function dondeActuar(
  data: RespuestaProductividad,
  objetivo: Objetivo,
  filtro: FiltroSimulador,
  max = MAX_DONDE_ACTUAR
): DondeActuar {
  const meta = data.meta_inasistencia;
  const porDisponibilidad = objetivo === "disponibilidad";
  const medida = (i: Indicadores) =>
    porDisponibilidad ? i.disponibles : inasistidasSobreMeta(i.asignadas, i.inasistidas, meta);
  const detalle = (i: Indicadores) =>
    porDisponibilidad ? `${fmtPct(i.pct_disponibilidad)} sin asignar` : `${fmtPct(i.pct_inasistencia)} de inasistencia`;

  const filtros: FiltrosProductividad = {
    periodo: data.periodo,
    areas: filtro.area ? [filtro.area] : [],
    servicios: filtro.servicio ? [filtro.servicio] : [],
    profesionales: [],
  };
  const enlace = (area: string, servicio: string | null) =>
    `${RUTA_PRODUCTIVIDAD}?${aQueryString({ ...filtros, areas: [area], servicios: servicio ? [servicio] : [] })}`;

  const areas = data.matriz?.areas ?? [];
  let nivel: NivelDondeActuar;
  let candidatas: Candidata[] = [];
  if (filtro.servicio) {
    nivel = "profesionales";
  } else if (filtro.area) {
    nivel = "servicios";
    const area = areas.find((a) => a.area === filtro.area);
    candidatas = (area?.servicios ?? []).map((s) => ({
      id: s.codigo,
      nombre: s.nombre,
      citas: medida(s),
      detalle: detalle(s),
      enlace: enlace(filtro.area as string, s.codigo),
    }));
  } else {
    nivel = "areas";
    candidatas = areas.map((a) => ({ id: a.area, nombre: a.area, citas: medida(a), detalle: detalle(a), enlace: enlace(a.area, null) }));
  }

  const promedioDisp = data.kpis?.actual?.pct_disponibilidad ?? 0;
  const medidaProfesional = (i: Indicadores) =>
    porDisponibilidad ? Math.round(i.disponibles - i.ofertadas * promedioDisp) : medida(i);
  const profesionales = (data.profesionales?.lista ?? [])
    .filter((p) => p.asignadas >= MIN_ASIGNADAS_DESTACADO)
    .map((p) => ({
      id: p.documento,
      nombre: p.nombre,
      citas: medidaProfesional(p),
      detalle: detalle(p),
      enlace: `${RUTA_PRODUCTIVIDAD}?${queryConFicha(filtros, p.documento)}`,
    }));

  return { nivel, grupos: ranking(candidatas, max), profesionales: ranking(profesionales, max) };
}
