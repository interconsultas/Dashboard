/**
 * Opciones de ECharts del tablero de productividad. Funciones puras: no
 * importan echarts (los degradados van como objetos planos), así que se
 * prueban sin canvas.
 */
import { escaparHtml } from "@/lib/html";
import {
  AZUL_SERIE,
  ESCALA_SECUENCIAL,
  FUENTE,
  NAVY,
  ROJO_MALO,
  TINTA,
  TINTA_2,
  TINTA_3,
  colorDeArea,
  fmtNumero,
  fmtPct,
  type ColoresArea,
} from "./presentacion";
import { COLORES, PASO_TINTA_CLARA } from "@/lib/tema/tokens";
import { umbralesDispersion, TOP_PARETO, type FilaPareto } from "./profesionales";
import type { ComparacionPares, Embudo, NodoArea, NodoServicio, PuntoSerie, ResumenProfesional, RespuestaProductividad } from "./tipos";

/* eslint-disable @typescript-eslint/no-explicit-any -- los parámetros de los formatters de ECharts no tienen un tipo útil */


// Tipografía, tintas, ejes, rejilla y caja del tooltip vienen del tema único
// (lib/tema/graficas). Aquí solo van colores con significado.

function degradado(color: string, alfaArriba: string) {
  return {
    type: "linear",
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: `${color}${alfaArriba}` },
      { offset: 1, color: `${color}00` },
    ],
  };
}

const enPuntos = (v: number | null) => (v === null ? null : Number((v * 100).toFixed(2)));
const fmtPuntos = (v: number) => `${v.toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`;

/* ── Sparkline de los KPIs ──────────────────── */

export function opcionesSparkline(valores: (number | null)[], etiquetas: string[], fmt: (v: number) => string) {
  const ultimo = valores.length - 1;
  return {
    grid: { left: 4, right: 4, top: 6, bottom: 2 },
    xAxis: { type: "category", show: false, data: etiquetas },
    yAxis: { type: "value", show: false, scale: true },
    tooltip: {
      trigger: "axis",
      formatter: (p: any) => `${p[0].name}: <b>${p[0].value === null || p[0].value === undefined ? "—" : fmt(p[0].value)}</b>`,
      axisPointer: { type: "line", lineStyle: { color: TINTA_3 } },
    },
    series: [
      {
        type: "line",
        data: valores,
        symbol: "none",
        lineStyle: { width: 2, color: AZUL_SERIE },
        areaStyle: { color: degradado(AZUL_SERIE, "33") },
        markPoint: {
          symbol: "circle",
          symbolSize: 7,
          itemStyle: { color: AZUL_SERIE, borderColor: COLORES.superficie, borderWidth: 2 },
          label: { show: false },
          data: ultimo >= 0 && valores[ultimo] !== null ? [{ coord: [ultimo, valores[ultimo]] }] : [],
        },
      },
    ],
  };
}

/* ── Tendencia ──────────────────────────────── */

/** `meta`: meta de inasistencia del año del periodo seleccionado (fracción). */
export function opcionesTendencia(serie: PuntoSerie[], seleccionado: string | null, meta: number) {
  const metaPct = enPuntos(meta) as number;
  const idx = serie.findIndex((p) => p.clave === seleccionado);
  const etiquetas = serie.map((p) => p.etiqueta);
  return {
    grid: { left: 46, right: 24, top: 24, bottom: 58 },
    tooltip: {
      trigger: "axis",
      formatter: (p: any) => {
        const d = serie[p[0].dataIndex];
        const nota = d.parcial ? "<br><i>Mes en curso: datos parciales</i>" : "";
        return `<b>${d.etiqueta}</b><br>% inasistencia: <b>${fmtPct(d.pct_inasistencia)}</b><br>${fmtNumero(d.inasistidas)} inasistidas de ${fmtNumero(d.asignadas)} asignadas${nota}`;
      },
    },
    xAxis: {
      type: "category",
      data: etiquetas,
    },
    yAxis: {
      type: "value",
      min: 0,
      axisLabel: { formatter: (v: number) => `${v} %` },
    },
    // Solo la barra: un zoom "inside" captura la rueda y el trackpad, y la página parece trabarse al hacer scroll
    dataZoom: [{ type: "slider", height: 18, bottom: 6, handleSize: 14 }],
    series: [
      {
        type: "line",
        // El mes en curso (carga parcial) va con un punto hueco
        data: serie.map((p) =>
          p.parcial
            ? {
                value: enPuntos(p.pct_inasistencia),
                symbol: "emptyCircle",
                itemStyle: { color: COLORES.superficie, borderColor: AZUL_SERIE, borderWidth: 2 },
              }
            : enPuntos(p.pct_inasistencia)
        ),
        symbol: "circle",
        symbolSize: (_v: unknown, p: any) => (p.dataIndex === idx ? 10 : 7),
        lineStyle: { width: 2, color: AZUL_SERIE },
        itemStyle: { color: AZUL_SERIE, borderColor: COLORES.superficie, borderWidth: 2 },
        areaStyle: { color: degradado(AZUL_SERIE, "2e") },
        label: {
          show: true,
          position: "top",
          color: TINTA,
          fontSize: 11,
          formatter: (p: any) => (p.dataIndex === idx && p.value !== null ? fmtPuntos(p.value) : ""),
        },
        markLine: {
          symbol: "none",
          silent: true,
          lineStyle: { type: "dashed", color: COLORES.referencia, width: 2 },
          label: { formatter: `Meta ${fmtPuntos(metaPct)}`, color: TINTA_3, position: "insideEndTop" },
          data: [{ yAxis: metaPct }],
        },
        markArea:
          idx >= 0
            ? { silent: true, itemStyle: { color: `${COLORES.primario}12` }, data: [[{ xAxis: etiquetas[idx] }, { xAxis: etiquetas[idx] }]] }
            : undefined,
      },
    ],
  };
}

/* ── Embudo ─────────────────────────────────── */

export function opcionesEmbudo(e: Embudo) {
  const pasos: [string, number][] = [
    ["Ofertadas", e.ofertadas],
    ["Asignadas", e.asignadas],
    ["Confirmadas", e.atendidas],
  ];
  const colores = [ESCALA_SECUENCIAL[2], ESCALA_SECUENCIAL[4], ESCALA_SECUENCIAL[5]];
  const pctDe = (v: number, base: number) => (base > 0 ? v / base : null);
  return {
    tooltip: {
      trigger: "item",
      formatter: (p: any) => `<b>${p.name}</b>: ${fmtNumero(p.value)}<br>${fmtPct(pctDe(p.value, e.ofertadas))} de lo ofertado`,
    },
    series: [
      {
        type: "funnel",
        left: "6%",
        right: "30%",
        top: 10,
        bottom: 10,
        sort: "none",
        gap: 3,
        minSize: "38%",
        label: { position: "inside", color: "#fff", fontWeight: 600, formatter: (p: any) => `${p.name}\n${fmtNumero(p.value)}` },
        itemStyle: { borderColor: COLORES.superficie, borderWidth: 2 },
        // El primer paso es claro: su etiqueta va en tinta oscura (contraste AA)
        data: pasos.map(([name, value], i) => ({ name, value, itemStyle: { color: colores[i] }, label: i === 0 ? { color: TINTA } : undefined })),
      },
    ],
    graphic: [
      {
        type: "text",
        right: 6,
        top: "30%",
        style: {
          text: `− ${fmtNumero(e.disponibles)}\nno asignadas\n(${fmtPct(pctDe(e.disponibles, e.ofertadas))})`,
          fill: TINTA_2,
          font: `12px ${FUENTE}`,
          align: "right",
        },
      },
      {
        type: "text",
        right: 6,
        top: "63%",
        style: {
          text: `− ${fmtNumero(e.inasistidas)}\ninasistidas\n(${fmtPct(pctDe(e.inasistidas, e.asignadas))})`,
          fill: ROJO_MALO,
          font: `600 12px ${FUENTE}`,
          align: "right",
        },
      },
    ],
  };
}

/* ── Mapa de calor ──────────────────────────── */

/** `areasSeleccionadas`: áreas filtradas, resaltadas en el eje. */
export function opcionesCalor(mapa: RespuestaProductividad["mapa_calor"], areasSeleccionadas: readonly string[]) {
  // Con filtros (p. ej. un servicio) varias áreas quedan sin datos: no se dibujan filas vacías
  const conDatos = new Set(mapa.celdas.map((c) => c.area));
  const areas = mapa.areas.filter((a) => conDatos.has(a));
  const xi = new Map(mapa.periodos.map((p, i) => [p.clave, i]));
  const yi = new Map(areas.map((a, i) => [a, i]));
  const filas = mapa.celdas
    .filter((c) => xi.has(c.clave) && yi.has(c.area))
    .map((c) => [xi.get(c.clave)!, yi.get(c.area)!, Number((c.pct_inasistencia * 100).toFixed(1)), c.inasistidas, c.asignadas]);
  const valores = filas.map((d) => d[2]);
  const lo = valores.length ? Math.min(...valores) : 0;
  const hi = valores.length ? Math.max(...valores) : 0;
  return {
    grid: { left: 150, right: 20, top: 8, bottom: 78 },
    tooltip: {
      formatter: (p: any) =>
        `<b>${escaparHtml(areas[p.value[1]])}</b> · ${mapa.periodos[p.value[0]].etiqueta}<br>% inasistencia: <b>${fmtPuntos(p.value[2])}</b><br>${fmtNumero(p.value[3])} de ${fmtNumero(p.value[4])} asignadas`,
    },
    xAxis: {
      type: "category",
      data: mapa.periodos.map((p) => p.etiqueta),
      splitArea: { show: false },
      axisLine: { show: false },
    },
    yAxis: {
      type: "category",
      data: areas,
      inverse: true,
      axisLine: { show: false },
      axisLabel: {
        color: TINTA,
        fontSize: 12,
        formatter: (v: string) => (areasSeleccionadas.includes(v) ? `{sel|${v}}` : v),
        rich: { sel: { fontWeight: 700, color: NAVY, fontSize: 12 } },
      },
    },
    visualMap: {
      dimension: 2,
      min: Math.floor(lo),
      max: Math.max(Math.ceil(hi), Math.floor(lo) + 1),
      calculable: true,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemHeight: 160,
      itemWidth: 10,
      inRange: { color: ESCALA_SECUENCIAL },
      formatter: (v: number) => `${Math.round(v)} %`,
    },
    series: [
      {
        type: "heatmap",
        data: filas.map((d) => ({ value: d, label: { color: d[2] > lo + ((hi - lo) * PASO_TINTA_CLARA) / (ESCALA_SECUENCIAL.length - 1) ? "#fff" : TINTA } })),
        label: {
          show: true,
          fontSize: 10.5,
          formatter: (p: any) => p.value[2].toLocaleString("es-CO", { maximumFractionDigits: 0 }),
        },
        itemStyle: { borderColor: COLORES.superficie, borderWidth: 2, borderRadius: 3 },
        emphasis: { itemStyle: { borderColor: TINTA, borderWidth: 2 } },
      },
    ],
  };
}

/* ── Árbol de citas perdidas ────────────────── */

export function opcionesArbol(
  arbol: NodoArea[],
  colores: ColoresArea,
  areasSeleccionadas: readonly string[],
  serviciosSeleccionados: readonly string[] = []
) {
  const hoja = (s: NodoArea["servicios"][number], color?: string) => ({
    name: s.nombre,
    value: s.perdidas,
    codigo: s.codigo,
    inasistidas: s.inasistidas,
    disponibles: s.disponibles,
    pct_inasistencia: s.pct_inasistencia,
    pct_disponibilidad: s.pct_disponibilidad,
    ...(color && {
      itemStyle: { color, opacity: serviciosSeleccionados.length === 0 || serviciosSeleccionados.includes(s.codigo) ? 1 : 0.4 },
    }),
  });
  // Con un área filtrada se dibujan solo sus servicios a todo el ancho; así no se
  // depende del zoom animado del treemap, que se pierde al llegar datos nuevos.
  // Con varias, solo esas áreas con sus servicios.
  const nodoArea = areasSeleccionadas.length === 1 ? arbol.find((a) => a.area === areasSeleccionadas[0]) : undefined;
  const visibles = areasSeleccionadas.length > 1 ? arbol.filter((a) => areasSeleccionadas.includes(a.area)) : arbol;
  const datos = nodoArea
    ? nodoArea.servicios.map((s) => hoja(s, colorDeArea(nodoArea.area, colores)))
    : visibles.map((a) => ({
        name: a.area,
        area: a.area,
        value: a.perdidas,
        itemStyle: { color: colorDeArea(a.area, colores) },
        children: a.servicios.map((s) => hoja(s)),
      }));

  // Los bloques pequeños no tienen espacio para nombre y valor: se etiquetan
  // según su participación en el total y el resto se lee en el tooltip.
  const total = datos.reduce((suma, d) => suma + d.value, 0);
  const etiquetaBloque = (p: any) => {
    const participacion = total ? p.value / total : 0;
    if (participacion >= 0.06) return `${p.name}\n${fmtNumero(p.value)}`;
    if (participacion >= 0.02) return fmtNumero(p.value);
    return "";
  };
  return {
    tooltip: {
      formatter: (p: any) => {
        const d = p.data ?? {};
        if (d.codigo) {
          return `<b>${escaparHtml(d.name)}</b><br>${fmtNumero(d.value)} citas perdidas<br>Inasistidas ${fmtNumero(d.inasistidas)} (${fmtPct(d.pct_inasistencia)}) · Disponibles ${fmtNumero(d.disponibles)} (${fmtPct(d.pct_disponibilidad)})`;
        }
        return d.name ? `<b>${escaparHtml(d.name)}</b><br>${fmtNumero(d.value)} citas perdidas` : "";
      },
    },
    series: [
      {
        type: "treemap",
        data: datos,
        roam: false,
        nodeClick: false,
        leafDepth: nodoArea ? undefined : 1,
        drillDownIcon: "",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        breadcrumb: { show: false },
        label: { show: true, formatter: etiquetaBloque, fontSize: 12, lineHeight: 15, color: "#fff", fontWeight: 600, overflow: "truncate" },
        upperLabel: { show: true, height: 22, color: "#fff", fontWeight: 600 },
        itemStyle: { borderColor: COLORES.superficie, borderWidth: 2, gapWidth: 2, borderRadius: 4 },
        levels: [
          { itemStyle: { borderWidth: 0, gapWidth: 3 } },
          { colorSaturation: [0.35, 0.6], itemStyle: { gapWidth: 2, borderColorSaturation: 0.7 } },
        ],
      },
    ],
  };
}

/* ── Dispersograma de profesionales ─────────── */

const recortar = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);

/** Puntos: profesionales ya elegibles (elegiblesDispersion). */
export function opcionesDispersion(puntos: ResumenProfesional[]) {
  const { promedio, medianaVolumen, maxEje } = umbralesDispersion(puntos);
  const maxDisponibles = Math.max(1, ...puntos.map((p) => p.disponibles));
  const promedioPts = promedio === null ? null : Number((promedio * 100).toFixed(1));
  const desde = medianaVolumen === null ? null : Math.max(medianaVolumen, 1);
  return {
    grid: { left: 54, right: 24, top: 24, bottom: 44 },
    tooltip: {
      formatter: (p: any) => {
        const d = puntos[p.dataIndex];
        if (!d) return "";
        return `<b>${escaparHtml(d.nombre)}</b><br>${escaparHtml(d.area_principal ?? "Sin área")}<br>Asignadas ${fmtNumero(d.asignadas)} · Inasistidas ${fmtNumero(d.inasistidas)}<br>% inasistencia <b>${fmtPct(d.pct_inasistencia)}</b><br>Disponibles sin asignar ${fmtNumero(d.disponibles)}<br><span style="opacity:.7">Clic para ver la ficha</span>`;
      },
    },
    xAxis: {
      type: "log",
      name: "Citas asignadas en el periodo (escala logarítmica)",
      nameLocation: "middle",
      nameGap: 28,
      axisLabel: { formatter: (v: number) => fmtNumero(v) },
      min: 10,
      max: maxEje,
    },
    yAxis: {
      type: "value",
      name: "% inasistencia",
      min: 0,
      axisLabel: { formatter: (v: number) => `${v} %` },
    },
    series: [
      {
        type: "scatter",
        data: puntos.map((p) => ({
          value: [Math.max(p.asignadas, 1), Number(((p.pct_inasistencia ?? 0) * 100).toFixed(1))],
          documento: p.documento,
          symbolSize: 8 + 26 * Math.sqrt(p.disponibles / maxDisponibles),
        })),
        itemStyle: { color: `${COLORES.primario}8c`, borderColor: COLORES.superficie, borderWidth: 1 },
        emphasis: { itemStyle: { color: ESCALA_SECUENCIAL[5], borderColor: TINTA, borderWidth: 2 } },
        cursor: "pointer",
        markLine: {
          symbol: "none",
          silent: true,
          lineStyle: { type: "dashed", color: COLORES.referencia },
          label: { color: TINTA_3, fontSize: 11 },
          data: [
            ...(promedioPts === null
              ? []
              : [{ yAxis: promedioPts, label: { formatter: `Promedio ${fmtPuntos(promedioPts)}`, position: "insideEndTop" } }]),
            ...(desde === null ? [] : [{ xAxis: desde, label: { show: false } }]),
          ],
        },
        markArea: {
          silent: true,
          label: { color: TINTA_3, fontSize: 11 },
          data:
            desde === null || promedioPts === null
              ? []
              : [
                  [
                    { name: "Alto volumen, baja inasistencia", xAxis: desde, yAxis: 0, itemStyle: { color: `${COLORES.bien}0d` }, label: { position: "insideBottomRight" } },
                    { xAxis: maxEje, yAxis: promedioPts },
                  ],
                  [
                    { name: "Alto volumen, alta inasistencia", xAxis: desde, yAxis: promedioPts, itemStyle: { color: `${COLORES.critico}0d` }, label: { position: "insideTopRight" } },
                    { xAxis: maxEje, yAxis: "max" },
                  ],
                ],
        },
      },
    ],
  };
}

/* ── Pareto de citas perdidas ───────────────── */

const leyendaBarras = { top: 0, left: 0, itemWidth: 12, itemHeight: 10 };

/** Filas: pareto(...).filas; se dibujan los 15 primeros. */
export function opcionesPareto(filas: FilaPareto[]) {
  const top = filas.slice(0, TOP_PARETO);
  return {
    grid: { left: 170, right: 76, top: 26, bottom: 20 },
    legend: { ...leyendaBarras, data: ["Inasistidas", "Disponibles"] },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (p: any) => {
        const d = top[p[0].dataIndex];
        return `<b>${escaparHtml(d.nombre)}</b><br>Inasistidas ${fmtNumero(d.inasistidas)} · Disponibles ${fmtNumero(d.disponibles)}<br>Acumulado: ${fmtPct(d.acumulado, 0)} del total<br><span style="opacity:.7">Clic para ver la ficha</span>`;
      },
    },
    xAxis: { type: "value" },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((p) => recortar(p.nombre, 24)),
      axisLine: { show: false },
      axisLabel: { color: TINTA, fontSize: 11.5 },
    },
    series: [
      {
        name: "Inasistidas",
        type: "bar",
        stack: "perdidas",
        barWidth: 13,
        cursor: "pointer",
        itemStyle: { color: ESCALA_SECUENCIAL[5] },
        // Fuera del corte del Pareto: tonos claros de la misma escala (cada barra lleva etiqueta)
        data: top.map((p) => ({ value: p.inasistidas, itemStyle: { color: p.dentro_corte ? ESCALA_SECUENCIAL[5] : ESCALA_SECUENCIAL[2] } })),
      },
      {
        name: "Disponibles",
        type: "bar",
        stack: "perdidas",
        barWidth: 13,
        cursor: "pointer",
        itemStyle: { color: ESCALA_SECUENCIAL[3] },
        data: top.map((p) => ({
          value: p.disponibles,
          itemStyle: { color: p.dentro_corte ? ESCALA_SECUENCIAL[3] : ESCALA_SECUENCIAL[1], borderRadius: [0, 4, 4, 0] },
        })),
        label: {
          show: true,
          position: "right",
          color: TINTA_2,
          fontSize: 11,
          formatter: (p: any) => `${fmtNumero(top[p.dataIndex].perdidas)} · ${Math.round(top[p.dataIndex].acumulado * 100)} %`,
        },
      },
    ],
  };
}

/* ── Ficha individual ───────────────────────── */

export function opcionesServiciosFicha(servicios: NodoServicio[]) {
  return {
    grid: { left: 190, right: 48, top: 24, bottom: 10 },
    legend: leyendaBarras,
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (p: any) => {
        const d = servicios[p[0].dataIndex];
        return `<b>${escaparHtml(d.nombre)}</b><br>Asignadas ${fmtNumero(d.asignadas)} · Inasistidas ${fmtNumero(d.inasistidas)} (${fmtPct(d.pct_inasistencia)})`;
      },
    },
    xAxis: { type: "value" },
    yAxis: {
      type: "category",
      inverse: true,
      data: servicios.map((s) => recortar(s.nombre, 30)),
      axisLine: { show: false },
      axisLabel: { color: TINTA, fontSize: 11 },
    },
    series: [
      { name: "Confirmadas", type: "bar", stack: "asignadas", barWidth: 14, itemStyle: { color: ESCALA_SECUENCIAL[4] }, data: servicios.map((s) => s.atendidas) },
      {
        name: "Inasistidas",
        type: "bar",
        stack: "asignadas",
        barWidth: 14,
        itemStyle: { color: ROJO_MALO, borderRadius: [0, 4, 4, 0] },
        data: servicios.map((s) => s.inasistidas),
        label: {
          show: true,
          position: "right",
          color: TINTA_2,
          fontSize: 11,
          formatter: (p: any) => fmtPct(servicios[p.dataIndex].pct_inasistencia, 0),
        },
      },
    ],
  };
}

/** Tendencia del % de inasistencia del profesional: la del tablero, sin zoom. */
export function opcionesTendenciaFicha(serie: PuntoSerie[], seleccionado: string | null, meta: number) {
  const { dataZoom: _zoom, ...base } = opcionesTendencia(serie, seleccionado, meta);
  return { ...base, grid: { left: 46, right: 24, top: 24, bottom: 28 } };
}

/** Desfase vertical alterno de los compañeros: separa puntos cercanos sin azar (mismo dibujo siempre). */
const DESFASE_PARES = 0.35;

/**
 * Franja de puntos del % de inasistencia: gris = compañeros del grupo (con
 * nombre en el tooltip y su documento para abrir su ficha con un clic),
 * azul = el profesional, con la meta como referencia.
 */
export function opcionesComparacionPares(c: ComparacionPares, meta: number) {
  const metaPct = enPuntos(meta) as number;
  const pares = c.companeros.map((p, i) => ({
    value: [enPuntos(p.pct_inasistencia) as number, i % 2 === 0 ? DESFASE_PARES : -DESFASE_PARES],
    documento: p.documento,
    nombre: p.nombre,
    asignadas: p.asignadas,
  }));
  const propio = enPuntos(c.propio);
  const maximo = Math.max(metaPct, propio ?? 0, ...pares.map((p) => p.value[0]));
  return {
    grid: { left: 16, right: 24, top: 34, bottom: 28 },
    tooltip: {
      trigger: "item",
      formatter: (p: any) =>
        p.seriesIndex === 1
          ? `Este profesional · <b>${fmtPct(p.value[0] / 100)}</b>`
          : `<b>${escaparHtml(p.data.nombre)}</b> · ${fmtPct(p.value[0] / 100)}<br>${fmtNumero(p.data.asignadas)} asignadas<br><span style="opacity:.7">Clic para ver su ficha</span>`,
    },
    xAxis: {
      type: "value",
      min: 0,
      // Siguiente múltiplo de 5 por encima del mayor valor: ningún punto queda pegado al borde
      max: (Math.floor(maximo / 5) + 1) * 5,
      axisLabel: { formatter: (v: number) => `${v} %` },
    },
    yAxis: { type: "value", show: false, min: -1, max: 1 },
    series: [
      {
        name: "Compañeros",
        type: "scatter",
        data: pares,
        cursor: "pointer",
        symbolSize: 10,
        itemStyle: { color: COLORES.referencia, borderColor: COLORES.superficie, borderWidth: 2 },
        markLine: {
          symbol: "none",
          silent: true,
          lineStyle: { type: "dashed", color: COLORES.referencia, width: 2 },
          label: { formatter: `Meta ${fmtPuntos(metaPct)}`, color: TINTA_3, fontSize: 11, position: "end" },
          data: [{ xAxis: metaPct }],
        },
      },
      {
        name: "Este profesional",
        type: "scatter",
        z: 3,
        cursor: "default",
        data: propio === null ? [] : [[propio, 0]],
        symbolSize: 16,
        itemStyle: { color: COLORES.primario, borderColor: COLORES.superficie, borderWidth: 2 },
        label: {
          show: true,
          position: "top",
          distance: 8,
          color: TINTA,
          fontSize: 11.5,
          fontWeight: 600,
          formatter: `Este profesional · ${fmtPct(c.propio)}`,
        },
      },
    ],
  };
}
