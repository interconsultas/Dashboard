/**
 * Opción de ECharts del simulador: Actual vs Escenario en barras
 * horizontales (un solo eje de valores). Función pura, se prueba sin canvas.
 */
import { TINTA_2, fmtNumero } from "@/lib/productividad/presentacion";
import { COLORES } from "@/lib/tema/tokens";
import type { Diferencia, MetricaComparada } from "./simulador";

/* eslint-disable @typescript-eslint/no-explicit-any -- los parámetros de los formatters de ECharts no tienen un tipo útil */

export const METRICAS_GRAFICA: { clave: Exclude<MetricaComparada, "perdidas">; etiqueta: string }[] = [
  { clave: "ofertadas", etiqueta: "Ofertadas" },
  { clave: "asignadas", etiqueta: "Asignadas" },
  { clave: "atendidas", etiqueta: "Confirmadas" },
  { clave: "inasistidas", etiqueta: "Inasistidas" },
  { clave: "disponibles", etiqueta: "Disponibles" },
];

/**
 * Colores del logo: azul primario para la realidad, verde de acento para el
 * escenario. El verde no llega a 3:1 sobre blanco; lo compensan la etiqueta de
 * valor en cada barra y la leyenda.
 */
export const COLOR_ACTUAL = COLORES.primario;
export const COLOR_ESCENARIO = COLORES.acento;

const fmtDelta = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmtNumero(Math.abs(v))}`;

export function opcionesComparacion(comparacion: Record<MetricaComparada, Diferencia>) {
  const filas = METRICAS_GRAFICA.map((m) => ({ ...m, ...comparacion[m.clave] }));
  const serie = (name: string, color: string, valor: (f: (typeof filas)[number]) => number) => ({
    type: "bar",
    name,
    data: filas.map(valor),
    barMaxWidth: 16,
    barGap: "15%",
    itemStyle: { color, borderRadius: [0, 4, 4, 0] },
    label: { show: true, position: "right", color: TINTA_2, fontSize: 11, formatter: (p: any) => fmtNumero(p.value) },
  });
  return {
    grid: { left: 88, right: 56, top: 32, bottom: 8 },
    legend: { data: ["Actual", "Escenario"], top: 0, left: 0, itemWidth: 12, itemHeight: 8 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (p: any) => {
        const f = filas[p[0].dataIndex];
        return `<b>${f.etiqueta}</b><br>Actual: <b>${fmtNumero(f.base)}</b><br>Escenario: <b>${fmtNumero(f.escenario)}</b><br>Diferencia: <b>${fmtDelta(f.delta)}</b>`;
      },
    },
    xAxis: {
      type: "value",
      min: 0,
      axisLabel: { formatter: (v: number) => fmtNumero(v) },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: filas.map((f) => f.etiqueta),
      // Nombres de las métricas en tinta de cuerpo (más legibles que la de los ejes)
      axisLabel: { color: TINTA_2 },
    },
    series: [serie("Actual", COLOR_ACTUAL, (f) => f.base), serie("Escenario", COLOR_ESCENARIO, (f) => f.escenario)],
  };
}
