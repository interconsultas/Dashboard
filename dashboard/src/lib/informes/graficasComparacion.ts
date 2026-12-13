/**
 * Gráficas del PDF de la comparación de servicios: participación,
 * indicadores, evolución mensual, servicios y profesionales de cada grupo.
 * Cada grupo lleva su color fijo (colorGrupo) en todas, y el mes en curso va
 * marcado igual en todas las mensuales. Se dibujan solo para el PDF (fuera
 * de pantalla, sin animación ni tooltip). También arma, desde el modelo, los
 * títulos y notas que acompañan cada gráfica en el documento. Módulo puro.
 */
import { pctMeta } from "@/lib/metas/indicadores";
import { TINTA, TINTA_2, TINTA_3, colorGrupo, fmtNumero, fmtPct } from "@/lib/productividad/presentacion";
import { COLORES } from "@/lib/tema/tokens";
import type { ModeloInforme, TablaInforme } from "./modelo";

/* eslint-disable @typescript-eslint/no-explicit-any -- los parámetros de los formatters de ECharts no tienen un tipo útil */

/** Servicios que se dibujan; el Excel lleva todos. */
export const TOPE_SERVICIOS = 15;
/** Profesionales de la gráfica de barras; el Excel lleva todos. */
export const TOPE_PROFESIONALES = 15;

export interface GrupoGrafica {
  nombre: string;
  /** Una por mes. */
  asignadas: number[];
  /** % de inasistencia (fracción) de cada mes; null sin asignadas. */
  inasistencia: (number | null)[];
  total: { asignadas: number; inasistidas: number; pct_inasistencia: number | null; pct_disponibilidad: number | null };
}

export interface ServicioGrafica {
  codigo: string;
  nombre: string;
  /** Posición del grupo. */
  grupo: number;
  asignadas: number;
  pct_inasistencia: number | null;
}

export interface ProfesionalGrafica {
  nombre: string;
  /** Asignadas en cada grupo, en el orden de los grupos. */
  asignadas: number[];
}

/* ── Formatos y piezas comunes ────────────────── */

const enPuntos = (v: number | null) => (v === null ? null : Number((v * 100).toFixed(2)));
const fmtPuntos = (v: number, decimales = 1) => `${v.toLocaleString("es-CO", { maximumFractionDigits: decimales })} %`;
const recortar = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto);

/** Tamaños pensados para el lienzo que se reduce a media página o a página completa del PDF. */
const LETRA = 14;
const eje = { axisLabel: { fontSize: 13.5 } };
const leyenda = (nombres: string[]) => ({
  data: nombres,
  top: 0,
  left: 0,
  itemWidth: 14,
  itemHeight: 10,
  textStyle: { fontSize: LETRA, color: TINTA_2 },
});

const lineaMeta = (meta: number) => {
  const pts = enPuntos(meta) as number;
  return {
    symbol: "none",
    silent: true,
    lineStyle: { type: "dashed", color: COLORES.referencia, width: 2 },
    // Fuera del área de trazado (a la derecha): no tapa las series
    label: { formatter: `Meta ${fmtPuntos(pts)}`, color: TINTA_2, fontSize: 13, position: "end" },
    data: [{ yAxis: pts }],
  };
};

/** Etiquetas del eje de meses: el mes en curso dice que es parcial. */
export function etiquetasMes(etiquetas: string[], parciales: boolean[]): string[] {
  return etiquetas.map((e, i) => (parciales[i] ? `${e}\n(parcial)` : e));
}

/** Opacidad del mes en curso en las barras. */
const OPACIDAD_PARCIAL = 0.45;

/* ── Resumen ──────────────────────────────────── */

/** Dona de las asignadas de cada grupo: "Grupo · N · %". */
export function opcionesParticipacion(grupos: GrupoGrafica[]) {
  const total = grupos.reduce((s, g) => s + g.total.asignadas, 0);
  return {
    animation: false,
    series: [
      {
        type: "pie",
        radius: ["50%", "75%"],
        center: ["50%", "54%"],
        avoidLabelOverlap: true,
        startAngle: 90,
        itemStyle: { borderColor: COLORES.superficie, borderWidth: 2 },
        label: {
          show: true,
          color: TINTA,
          fontSize: LETRA,
          lineHeight: 18,
          // Sin recorte: el rótulo completo cabe al lado de la dona
          overflow: "none",
          edgeDistance: 4,
          formatter: (p: any) => `${p.name} · ${fmtNumero(p.value)} · ${fmtPct(total > 0 ? p.value / total : null)}`,
        },
        labelLine: { length: 12, length2: 10, lineStyle: { color: COLORES.referencia } },
        data: grupos.map((g, i) => ({ name: g.nombre, value: g.total.asignadas, itemStyle: { color: colorGrupo(i) } })),
      },
    ],
  };
}

/**
 * Tramo de la meta sobre la categoría "% inasistencia": en un eje de
 * categorías la línea solo cae en el centro, así que va en un eje de valores
 * oculto (0 a 2, una unidad por categoría) con una serie auxiliar sin datos.
 */
const TRAMO_META: [number, number] = [0.06, 0.94];

/** % inasistencia y % disponibilidad de cada grupo; la meta, sobre la inasistencia. */
export function opcionesIndicadoresGrupo(grupos: GrupoGrafica[], meta: number) {
  const metaPts = enPuntos(meta) as number;
  const valores = (g: GrupoGrafica) => [g.total.pct_inasistencia, g.total.pct_disponibilidad];
  return {
    animation: false,
    grid: { left: 52, right: 16, top: 40, bottom: 28 },
    legend: leyenda(grupos.map((g) => g.nombre)),
    xAxis: [
      { type: "category", data: ["% inasistencia", "% disponibilidad"], axisLabel: { fontSize: LETRA, color: TINTA } },
      { type: "value", min: 0, max: 2, show: false },
    ],
    yAxis: { type: "value", min: 0, ...eje, axisLabel: { ...eje.axisLabel, formatter: (v: number) => `${v} %` } },
    series: [
      ...grupos.map((g, i) => ({
        name: g.nombre,
        type: "bar",
        barMaxWidth: 56,
        barGap: "12%",
        itemStyle: { color: colorGrupo(i) },
        data: valores(g).map(enPuntos),
        label: {
          show: true,
          position: "top",
          color: TINTA,
          fontSize: LETRA,
          formatter: (p: any) => fmtPct(valores(g)[p.dataIndex]),
        },
      })),
      {
        name: "Meta",
        type: "line",
        xAxisIndex: 1,
        data: [],
        // Encima de las barras: la meta se lee sobre ellas
        z: 10,
        markLine: {
          ...lineaMeta(meta),
          z: 10,
          // Más oscura que la de referencia: cruza las barras
          lineStyle: { ...lineaMeta(meta).lineStyle, color: TINTA_2 },
          // El rótulo queda al final del tramo, en el hueco entre las dos categorías
          data: [[{ coord: [TRAMO_META[0], metaPts] }, { coord: [TRAMO_META[1], metaPts] }]],
        },
      },
    ],
  };
}

/* ── Evolución mensual ────────────────────────── */

/** Parte de cada grupo en las asignadas del mes (barras apiladas al 100 %). */
export function opcionesParticipacionMes(etiquetas: string[], grupos: GrupoGrafica[], parciales: boolean[]) {
  const totales = etiquetas.map((_, j) => grupos.reduce((s, g) => s + (g.asignadas[j] ?? 0), 0));
  return {
    animation: false,
    grid: { left: 52, right: 12, top: 40, bottom: 48 },
    legend: leyenda(grupos.map((g) => g.nombre)),
    xAxis: { type: "category", data: etiquetasMes(etiquetas, parciales), ...eje },
    yAxis: { type: "value", min: 0, max: 100, interval: 25, ...eje, axisLabel: { ...eje.axisLabel, formatter: (v: number) => `${v} %` } },
    series: grupos.map((g, i) => ({
      name: g.nombre,
      type: "bar",
      stack: "participacion",
      barMaxWidth: 48,
      itemStyle: { color: colorGrupo(i), borderRadius: 0 },
      data: etiquetas.map((_, j) => {
        if (totales[j] === 0) return null;
        const v = (g.asignadas[j] / totales[j]) * 100;
        // Más claro, con la etiqueta en tinta oscura (el blanco no se lee sobre el tono claro)
        return parciales[j] ? { value: v, itemStyle: { opacity: OPACIDAD_PARCIAL }, label: { color: TINTA } } : v;
      }),
      label: {
        show: true,
        position: "inside",
        color: "#fff",
        fontSize: 13,
        fontWeight: 600,
        // Los tramos angostos no caben con etiqueta
        formatter: (p: any) => (p.value >= 6 ? fmtPuntos(p.value, 0) : ""),
      },
    })),
  };
}

/** % de inasistencia de cada grupo por mes contra la meta. */
export function opcionesInasistenciaMes(etiquetas: string[], grupos: GrupoGrafica[], parciales: boolean[], meta: number) {
  return {
    animation: false,
    // A la derecha, espacio para el rótulo de la meta
    grid: { left: 52, right: 84, top: 40, bottom: 48 },
    legend: leyenda(grupos.map((g) => g.nombre)),
    xAxis: { type: "category", data: etiquetasMes(etiquetas, parciales), ...eje },
    yAxis: { type: "value", min: 0, ...eje, axisLabel: { ...eje.axisLabel, formatter: (v: number) => `${v} %` } },
    series: grupos.map((g, i) => {
      const color = colorGrupo(i);
      return {
        name: g.nombre,
        type: "line",
        symbol: "circle",
        symbolSize: 8,
        lineStyle: { width: 2.5, color },
        itemStyle: { color, borderColor: COLORES.superficie, borderWidth: 2 },
        data: g.inasistencia.map((v, j) =>
          parciales[j] || v === null
            ? { value: enPuntos(v), symbol: "emptyCircle", itemStyle: { color: COLORES.superficie, borderColor: color, borderWidth: 2 } }
            : enPuntos(v)
        ),
        ...(i === 0 ? { markLine: lineaMeta(meta) } : {}),
      };
    }),
  };
}

/* ── Servicios ────────────────────────────────── */

/** Ancho del lienzo de las gráficas de página completa y ancho útil de su caja en el PDF (pt). */
export const ANCHO_COMPLETO = { lienzo: 1300, pdf: 768 };

/**
 * Alto de la gráfica de servicios según cuántos se dibujan: el lienzo (px)
 * y la caja del PDF (pt) con la misma proporción, para que pocos servicios
 * no queden en barras sueltas en una caja enorme.
 */
export function altoServicios(total: number): { lienzo: number; pdf: number } {
  const lienzo = 80 + 36 * Math.max(3, Math.min(TOPE_SERVICIOS, total));
  return { lienzo, pdf: Math.round((lienzo * ANCHO_COMPLETO.pdf) / ANCHO_COMPLETO.lienzo) };
}

/** Asignadas de los servicios con más citas, cada barra con el color de su grupo. */
export function opcionesServiciosComparacion(servicios: ServicioGrafica[], nombresGrupos: string[]) {
  const top = [...servicios].sort((a, b) => b.asignadas - a.asignadas).slice(0, TOPE_SERVICIOS);
  return {
    animation: false,
    grid: { left: 310, right: 170, top: 36, bottom: 26 },
    legend: leyenda(nombresGrupos),
    xAxis: { type: "value", ...eje, axisLabel: { ...eje.axisLabel, formatter: (v: number) => fmtNumero(v) } },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((s) => recortar(`${s.codigo} · ${s.nombre}`, 40)),
      axisLine: { show: false },
      axisLabel: { color: TINTA, fontSize: 14 },
    },
    // Una serie por grupo (para la leyenda); cada servicio solo tiene valor en la de su grupo
    series: nombresGrupos.map((nombre, i) => ({
      name: nombre,
      type: "bar",
      stack: "servicios",
      barMaxWidth: 22,
      itemStyle: { color: colorGrupo(i), borderRadius: [0, 4, 4, 0] },
      data: top.map((s) => (s.grupo === i ? s.asignadas : null)),
      label: {
        show: true,
        position: "right",
        color: TINTA_2,
        fontSize: 13.5,
        formatter: (p: any) => `${fmtNumero(top[p.dataIndex].asignadas)} · ${fmtPct(top[p.dataIndex].pct_inasistencia)} inasist.`,
      },
    })),
  };
}

/* ── Profesionales ────────────────────────────── */

const totalDe = (p: ProfesionalGrafica) => p.asignadas.reduce((s, v) => s + v, 0);

/** Los profesionales con más asignadas: un tramo por grupo y el total al final. */
export function opcionesProfesionalesComparacion(profesionales: ProfesionalGrafica[], nombresGrupos: string[]) {
  const top = [...profesionales].sort((a, b) => totalDe(b) - totalDe(a)).slice(0, TOPE_PROFESIONALES);
  const ultimo = nombresGrupos.length - 1;
  return {
    animation: false,
    grid: { left: 200, right: 52, top: 34, bottom: 24 },
    legend: leyenda(nombresGrupos),
    xAxis: { type: "value", ...eje, axisLabel: { ...eje.axisLabel, formatter: (v: number) => fmtNumero(v) } },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((p) => recortar(p.nombre, 28)),
      axisLine: { show: false },
      axisLabel: { color: TINTA, fontSize: 13 },
    },
    series: nombresGrupos.map((nombre, i) => ({
      name: nombre,
      type: "bar",
      stack: "profesionales",
      barMaxWidth: 18,
      itemStyle: { color: colorGrupo(i), borderRadius: i === ultimo ? [0, 4, 4, 0] : 0 },
      data: top.map((p) => p.asignadas[i] ?? 0),
      ...(i === ultimo
        ? {
            label: {
              show: true,
              position: "right",
              color: TINTA_2,
              fontSize: 13,
              formatter: (p: any) => fmtNumero(totalDe(top[p.dataIndex])),
            },
          }
        : {}),
    })),
  };
}

/* ── Textos de las gráficas en el documento ───── */

export type IdGraficaComparacion =
  | "participacion"
  | "indicadores"
  | "mes_a_mes"
  | "participacion_mes"
  | "inasistencia_mes"
  | "servicios"
  | "profesionales";

export interface TextoGrafica {
  titulo: string;
  ayuda: string;
  /** Alto de la imagen en el PDF (pt) cuando depende de los datos. */
  alto?: number;
}

const filasDe = (m: ModeloInforme, id: string): TablaInforme["filas"] => m.tablas.find((t) => t.id === id)?.filas ?? [];

/** Títulos y notas de cada gráfica, con los conteos que solo el modelo (y el Excel) tiene completos. */
export function textosGraficasComparacion(m: ModeloInforme): Record<IdGraficaComparacion, TextoGrafica> {
  const meta = `${pctMeta(m.meta_inasistencia)} %`;
  const servicios = filasDe(m, "servicios").length;
  const profesionales = filasDe(m, "profesionales");

  return {
    participacion: {
      titulo: "Participación en citas asignadas",
      ayuda: "Asignadas de cada grupo y su parte en el total de los grupos comparados.",
    },
    indicadores: {
      titulo: "Indicadores por grupo",
      ayuda: `% inasistencia (inasistidas ÷ asignadas) contra la meta del ${meta}; % disponibilidad (sin asignar ÷ ofertadas).`,
    },
    mes_a_mes: {
      titulo: "Citas asignadas por mes",
      ayuda: "Una línea por grupo; el punto hueco marca el mes en curso (datos parciales).",
    },
    participacion_mes: {
      titulo: "Participación por mes",
      ayuda: "Parte de cada grupo en las asignadas del mes; el mes en curso va más claro.",
    },
    inasistencia_mes: {
      titulo: "% de inasistencia por mes",
      ayuda: `Una línea por grupo contra la meta del ${meta}; el punto hueco marca el mes en curso.`,
    },
    servicios: {
      titulo: "Citas asignadas por servicio",
      alto: altoServicios(servicios).pdf,
      ayuda: [
        "Cada barra con el color de su grupo; al final, asignadas y % de inasistencia.",
        servicios > TOPE_SERVICIOS
          ? `Se muestran los ${TOPE_SERVICIOS} servicios con más citas asignadas de ${servicios}; el Excel incluye todos.`
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    },
    profesionales: {
      titulo: `Los ${Math.min(TOPE_PROFESIONALES, profesionales.length)} profesionales con más citas asignadas`,
      ayuda: `Asignadas de cada grupo; al final de la barra, el total. Detalle completo de ${fmtNumero(profesionales.length)} profesionales en el Excel.`,
    },
  };
}
