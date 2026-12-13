/** Respuestas mínimas de productividad, ficha y alertas para las pruebas de informes. */
import { indicadores, metricasVacias, type Indicadores } from "@/lib/productividad/metricas";
import type { DatosComparacion, RespuestaFichaProfesional, RespuestaProductividad } from "@/lib/productividad/tipos";
import type { ParametrosComparacion } from "@/lib/informes/comparacion";
import type { RespuestaAlertas } from "@/lib/inteligencia/tipos";

export function ind(v: { ofertadas: number; asignadas: number; inasistidas: number; disponibles: number }): Indicadores {
  return indicadores({ ...metricasVacias(), ...v });
}

const OCT = ind({ ofertadas: 1000, asignadas: 800, inasistidas: 120, disponibles: 200 });
const SEP = ind({ ofertadas: 900, asignadas: 700, inasistidas: 70, disponibles: 200 });
const MG = ind({ ofertadas: 600, asignadas: 500, inasistidas: 100, disponibles: 100 });
const SO = ind({ ofertadas: 400, asignadas: 300, inasistidas: 20, disponibles: 100 });

export const PRODUCTIVIDAD: RespuestaProductividad = {
  periodos: [
    { clave: "202609", etiqueta: "Sep 2026", etiqueta_larga: "Septiembre 2026", fecha_inicial: "2026-09-01", fecha_final: "2026-09-30", parcial: false, corte: null },
    { clave: "202610", etiqueta: "Oct 2026", etiqueta_larga: "Octubre 2026", fecha_inicial: "2026-10-01", fecha_final: "2026-10-31", parcial: false, corte: null },
  ],
  periodo: "202610",
  meta_inasistencia: 0.1,
  opciones: {
    areas: ["Medicina general", "Salud oral"],
    colores_area: { "Medicina general": "#2A5299", "Salud oral": "#7DB33F" },
    servicios: [
      { codigo: "11", nombre: "CONSULTA", area: "Medicina general" },
      { codigo: "22", nombre: "HIGIENE", area: "Salud oral" },
    ],
    profesionales: [
      { documento: "1053", nombre: "PROFESIONAL A" },
      { documento: "2077", nombre: "PROFESIONAL B" },
    ],
  },
  kpis: {
    actual: OCT,
    anterior: SEP,
    periodo_anterior: "202609",
    parcial: false,
    serie: [
      { clave: "202609", etiqueta: "Sep 2026", ...SEP },
      { clave: "202610", etiqueta: "Oct 2026", ...OCT },
    ],
  },
  tendencia: [
    { clave: "202609", etiqueta: "Sep 2026", ...SEP },
    { clave: "202610", etiqueta: "Oct 2026", ...OCT },
  ],
  embudo: null,
  mapa_calor: { areas: [], periodos: [], celdas: [] },
  arbol: [],
  matriz: {
    areas: [
      { area: "Medicina general", ...MG, servicios: [{ codigo: "11", nombre: "CONSULTA", ...MG }] },
      { area: "Salud oral", ...SO, servicios: [{ codigo: "22", nombre: "HIGIENE", ...SO }] },
    ],
    total: OCT,
  },
  profesionales: {
    con_agenda: 2,
    destacados: 1,
    lista: [
      { documento: "1053", nombre: "PROFESIONAL A", area_principal: "Salud oral", ...SO },
      { documento: "2077", nombre: "PROFESIONAL B", area_principal: "Medicina general", ...MG },
    ],
  },
};

export const FICHA: RespuestaFichaProfesional = {
  documento: "1053",
  nombre: "PROFESIONAL A",
  area_principal: "Salud oral",
  periodo: "202610",
  meta_inasistencia: 0.1,
  etiqueta_periodo: "Octubre 2026",
  corte: null,
  actual: SO,
  institucion: { pct_inasistencia: 0.15 },
  percentil: 80,
  pares: 25,
  grupo_pares: { tipo: "servicio", nombre: "HIGIENE" },
  comparacion: {
    companeros: [
      { documento: "2", nombre: "PROFESIONAL DOS", pct_inasistencia: 0.05, asignadas: 120 },
      { documento: "3", nombre: "PROFESIONAL TRES", pct_inasistencia: 0.1, asignadas: 90 },
      { documento: "4", nombre: "PROFESIONAL CUATRO", pct_inasistencia: 0.12, asignadas: 60 },
    ],
    propio: 20 / 300,
    puesto: 2,
    total: 4,
    mediana: 0.0833,
  },
  servicios: [{ codigo: "22", nombre: "HIGIENE", ...SO }],
  tendencia: [
    { clave: "202609", etiqueta: "Sep 2026", ...SEP },
    { clave: "202610", etiqueta: "Oct 2026", ...SO },
  ],
};

export const ALERTAS = {
  periodo: PRODUCTIVIDAD.periodos[1],
  siguiente: { clave: "202611", etiqueta: "Nov 2026", etiqueta_larga: "Noviembre 2026" },
  alertas: [],
  conteo: {},
  total: 0,
  meta: 0.1,
  periodos_cargados: 2,
  min_periodos_proyeccion: 3,
  reglas: [],
  periodo_anterior: "202609",
  impacto_minimo: 50,
  prioridades: [
    {
      id: "inasistencia_area:Medicina general",
      tipo: "inasistencia_area",
      area: "Medicina general",
      titular: "Medicina general: 50 citas inasistidas por encima de la meta",
      citas: 50,
      referencia: "por encima de la meta del 10 %",
      profesionales: 1.25,
      revisar: "Confirmación de citas",
      enlace: "/dashboard/productividad?area=Medicina+general",
      detalle: [{ nombre: "CONSULTA", texto: "CONSULTA: 20 %", enlace: "" }],
      novedad: "nuevo",
      citas_anterior: null,
    },
  ],
  proyeccion: {
    areas: [
      {
        id: "Medicina general",
        nombre: "Medicina general",
        area: null,
        historia: [
          { clave: "202609", etiqueta: "Sep 2026", valor: 0.1 },
          { clave: "202610", etiqueta: "Oct 2026", valor: 0.2 },
        ],
        asignadas_ultimo: 500,
        inasistencia: { valor: 0.22, min: 0.18, max: 0.26, error: 0.04, pendiente: 0.01, direccion: "sube", periodos: 6 },
        asignadas: { valor: 520, min: 480, max: 560, error: 40, pendiente: 10, direccion: "estable", periodos: 6 },
      },
    ],
    servicios: [],
  },
} as unknown as RespuestaAlertas;

/** Octubre en curso: cargado del 1 al 12. */
export const PRODUCTIVIDAD_PARCIAL: RespuestaProductividad = {
  ...PRODUCTIVIDAD,
  periodos: [
    PRODUCTIVIDAD.periodos[0],
    { ...PRODUCTIVIDAD.periodos[1], fecha_final: "2026-10-12", parcial: true, corte: "acumulado al 12 oct" },
  ],
  kpis: { ...PRODUCTIVIDAD.kpis, parcial: true },
};

/* ── Comparación de servicios ─────────────────── */

export const PARAMETROS_COMPARACION: ParametrosComparacion = {
  desde: "202609",
  hasta: "202611",
  grupos: [
    { nombre: "Programadas", servicios: ["50110", "7000026"] },
    { nombre: "No programadas", servicios: ["50114"] },
  ],
};

const fila = (
  periodo: string,
  codigo_servicio: string,
  documento: string,
  v: { ofertadas: number; asignadas: number; inasistidas: number; disponibles: number }
) => ({ ...metricasVacias(), ...v, periodo, codigo_servicio, documento, nombre: documento === "1053" ? "PROFESIONAL A" : "PROFESIONAL B" });

/**
 * Programadas: 170 asignadas (17 inasistidas, 210 ofertadas, 40 sin asignar);
 * No programadas: 110 asignadas (16 inasistidas, 120 ofertadas, 10 sin asignar).
 * Noviembre está en curso (cargado hasta el 15).
 */
export const COMPARACION: DatosComparacion = {
  meta_inasistencia: 0.1,
  periodos: [
    { clave: "202609", etiqueta: "Sep 2026", etiqueta_larga: "Septiembre 2026", fecha_inicial: "2026-09-01", fecha_final: "2026-09-30", parcial: false, corte: null },
    { clave: "202610", etiqueta: "Oct 2026", etiqueta_larga: "Octubre 2026", fecha_inicial: "2026-10-01", fecha_final: "2026-10-31", parcial: false, corte: null },
    { clave: "202611", etiqueta: "Nov 2026", etiqueta_larga: "Noviembre 2026", fecha_inicial: "2026-11-01", fecha_final: "2026-11-15", parcial: true, corte: "acumulado al 15 nov" },
  ],
  servicios: [
    { codigo: "50110", nombre: "CONSULTA PRESENCIAL", area: "Medicina general" },
    { codigo: "7000026", nombre: "CONSULTA VIRTUAL", area: "Medicina general" },
    { codigo: "50114", nombre: "CONSULTA NO PROGRAMADA", area: "Medicina general" },
  ],
  filas: [
    fila("202609", "50110", "1053", { ofertadas: 120, asignadas: 100, inasistidas: 10, disponibles: 20 }),
    fila("202609", "50114", "1053", { ofertadas: 60, asignadas: 50, inasistidas: 10, disponibles: 10 }),
    fila("202610", "7000026", "2077", { ofertadas: 50, asignadas: 40, inasistidas: 4, disponibles: 10 }),
    fila("202610", "50114", "2077", { ofertadas: 60, asignadas: 60, inasistidas: 6, disponibles: 0 }),
    fila("202611", "50110", "1053", { ofertadas: 40, asignadas: 30, inasistidas: 3, disponibles: 10 }),
  ],
};
