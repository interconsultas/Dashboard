/** Datos de prueba compartidos por los tests de componentes de productividad. */
import { indicadores, metricasVacias, type Metricas } from "@/lib/productividad/metricas";
import type { NodoArea, PeriodoCarga, RespuestaProductividad } from "@/lib/productividad/tipos";

export function met(ofertadas: number, asignadas: number, inasistidas: number, disponibles: number): Metricas {
  return { ...metricasVacias(), ofertadas, asignadas, inasistidas, disponibles };
}

export const AREAS = ["Medicina general", "Salud oral", "Enfermería"];
/** Color guardado de cada área (areas_servicio.color). */
export const COLORES_AREAS: Record<string, string> = {
  "Medicina general": "#2A5299",
  "Salud oral": "#7DB33F",
  "Enfermería": "#D9669B",
};

export const SERVICIOS = [
  { codigo: "11", nombre: "CONSULTA MEDICINA GENERAL", area: "Medicina general" },
  { codigo: "12", nombre: "CONTROL MEDICINA GENERAL", area: "Medicina general" },
  { codigo: "152", nombre: "ODONTOLOGIA", area: "Salud oral" },
];

export const NODOS: NodoArea[] = [
  {
    area: "Medicina general",
    ...indicadores(met(220, 200, 38, 20)),
    servicios: [
      { codigo: "11", nombre: "CONSULTA MEDICINA GENERAL", ...indicadores(met(200, 180, 36, 20)) },
      { codigo: "12", nombre: "CONTROL MEDICINA GENERAL", ...indicadores(met(20, 20, 2, 0)) },
    ],
  },
  {
    area: "Salud oral",
    ...indicadores(met(60, 50, 15, 10)),
    servicios: [{ codigo: "152", nombre: "ODONTOLOGIA", ...indicadores(met(60, 50, 15, 10)) }],
  },
];

export const PERIODOS: PeriodoCarga[] = [
  { clave: "202609", etiqueta: "Sep 2026", etiqueta_larga: "Septiembre 2026", fecha_inicial: "2026-09-01", fecha_final: "2026-09-30", parcial: false, corte: null },
  { clave: "202610", etiqueta: "Oct 2026", etiqueta_larga: "Octubre 2026", fecha_inicial: "2026-10-01", fecha_final: "2026-10-31", parcial: false, corte: null },
];

const actual = indicadores(met(280, 250, 53, 30));
const anterior = indicadores(met(110, 90, 20, 20));

export const RESPUESTA: RespuestaProductividad = {
  periodos: PERIODOS,
  periodo: "202610",
  meta_inasistencia: 0.1,
  opciones: {
    areas: AREAS,
    colores_area: COLORES_AREAS,
    servicios: SERVICIOS,
    profesionales: [
      { documento: "1053", nombre: "PROFESIONAL UNO" },
      { documento: "2077", nombre: "PROFESIONAL DOS" },
    ],
  },
  kpis: {
    actual,
    anterior,
    periodo_anterior: "202609",
    parcial: false,
    serie: [
      { clave: "202609", etiqueta: "Sep 2026", ...anterior },
      { clave: "202610", etiqueta: "Oct 2026", ...actual },
    ],
  },
  tendencia: [
    { clave: "202609", etiqueta: "Sep 2026", ...anterior },
    { clave: "202610", etiqueta: "Oct 2026", ...actual },
  ],
  embudo: { ofertadas: 280, asignadas: 250, atendidas: 197, disponibles: 30, inasistidas: 53 },
  mapa_calor: {
    areas: AREAS,
    periodos: [{ clave: "202609", etiqueta: "Sep 2026" }, { clave: "202610", etiqueta: "Oct 2026" }],
    celdas: [{ area: "Medicina general", clave: "202610", pct_inasistencia: 0.19, inasistidas: 38, asignadas: 200 }],
  },
  arbol: NODOS,
  matriz: { areas: NODOS, total: actual },
  profesionales: { con_agenda: 12, destacados: 3, lista: [] },
};

/** Octubre en curso: cargado del 1 al 12. */
export const RESPUESTA_PARCIAL: RespuestaProductividad = {
  ...RESPUESTA,
  periodos: [PERIODOS[0], { ...PERIODOS[1], fecha_final: "2026-10-12", parcial: true, corte: "acumulado al 12 oct" }],
  kpis: {
    ...RESPUESTA.kpis,
    parcial: true,
    serie: RESPUESTA.kpis.serie.map((p, i) => ({ ...p, parcial: i === 1 })),
  },
  tendencia: RESPUESTA.tendencia.map((p, i) => ({ ...p, parcial: i === 1 })),
};
