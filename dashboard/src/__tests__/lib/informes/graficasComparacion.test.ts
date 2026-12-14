import {
  ANCHO_COMPLETO,
  altoServicios,
  TOPE_PROFESIONALES,
  TOPE_SERVICIOS,
  etiquetasMes,
  opcionesIndicadoresGrupo,
  opcionesInasistenciaMes,
  opcionesParticipacion,
  opcionesParticipacionMes,
  opcionesProfesionalesComparacion,
  opcionesServiciosComparacion,
  type GrupoGrafica,
  type ProfesionalGrafica,
  type ServicioGrafica,
} from "@/lib/informes/graficasComparacion";
import { colorGrupo } from "@/lib/productividad/presentacion";
import { PALETA_CATEGORICA } from "@/lib/tema/tokens";

/* eslint-disable @typescript-eslint/no-explicit-any */

const total = (asignadas: number, inasistidas: number, pct_disponibilidad: number | null) => ({
  asignadas,
  inasistidas,
  pct_inasistencia: asignadas > 0 ? inasistidas / asignadas : null,
  pct_disponibilidad,
});

const GRUPOS: GrupoGrafica[] = [
  { nombre: "Programadas", asignadas: [100, 40, 30], inasistencia: [0.1, 0.1, 0.1], total: total(170, 17, 0.2) },
  { nombre: "No programadas", asignadas: [50, 60, 0], inasistencia: [0.2, 0.1, null], total: total(110, 16, 0.1) },
];
const ETIQUETAS = ["Sep 2026", "Oct 2026", "Nov 2026"];
const PARCIALES = [false, false, true];

const colores = (o: any) => o.series.map((s: any) => s.itemStyle?.color ?? s.lineStyle?.color);

describe("colorGrupo", () => {
  it("cada grupo tiene un color fijo de la paleta categórica", () => {
    expect([0, 1, 2, 3].map(colorGrupo)).toEqual(PALETA_CATEGORICA.slice(0, 4));
    expect(colorGrupo(8)).toBe(PALETA_CATEGORICA[0]);
  });
});

describe("etiquetasMes", () => {
  it("marca el mes en curso como parcial", () => {
    expect(etiquetasMes(ETIQUETAS, PARCIALES)).toEqual(["Sep 2026", "Oct 2026", "Nov 2026\n(parcial)"]);
  });
});

describe("opcionesParticipacion (dona)", () => {
  const o: any = opcionesParticipacion(GRUPOS);

  it("una porción por grupo con sus asignadas y su color, en dona", () => {
    const s = o.series[0];
    expect(s.type).toBe("pie");
    expect(s.radius).toEqual(["50%", "75%"]);
    expect(s.data.map((d: any) => [d.name, d.value, d.itemStyle.color])).toEqual([
      ["Programadas", 170, colorGrupo(0)],
      ["No programadas", 110, colorGrupo(1)],
    ]);
    expect(o.animation).toBe(false);
  });

  it("etiqueta «Grupo · N · %»", () => {
    const f = o.series[0].label.formatter;
    expect(f({ name: "Programadas", value: 170, percent: 60.71 })).toBe("Programadas · 170 · 60,7 %");
    // El % sale del valor exacto (como el de los indicadores), no del redondeado por ECharts
    const tercios: any = opcionesParticipacion([
      { ...GRUPOS[0], total: total(66501, 0, null) },
      { ...GRUPOS[1], total: total(33499, 0, null) },
    ]);
    expect(tercios.series[0].label.formatter({ name: "B", value: 33499, percent: 33.5 })).toBe("B · 33.499 · 33,5 %");
    expect(tercios.series[0].label.formatter({ name: "B", value: 33249, percent: 33.25 })).toContain("33,2 %");
  });
});

describe("opcionesIndicadoresGrupo", () => {
  const o: any = opcionesIndicadoresGrupo(GRUPOS, 0.1);

  it("barras agrupadas: % inasistencia y % disponibilidad, una serie por grupo", () => {
    expect(o.xAxis[0].data).toEqual(["% inasistencia", "% disponibilidad"]);
    expect(o.series.slice(0, 2).map((s: any) => [s.type, s.name, s.data])).toEqual([
      ["bar", "Programadas", [10, 20]],
      ["bar", "No programadas", [14.55, 10]],
    ]);
    expect(colores(o).slice(0, 2)).toEqual([colorGrupo(0), colorGrupo(1)]);
    expect(o.series[0].label.show).toBe(true);
    // La etiqueta sale del valor exacto (16 ÷ 110), no del redondeado a dos decimales
    expect(o.series[1].label.formatter({ dataIndex: 0, value: 14.55 })).toBe("14,5 %");
    expect(o.series[1].label.formatter({ dataIndex: 1, value: 10 })).toBe("10,0 %");
  });

  it("la meta va como tramo solo sobre la inasistencia (eje de valores oculto, una unidad por categoría)", () => {
    const conMeta = o.series.filter((s: any) => s.markLine);
    expect(conMeta).toHaveLength(1);
    expect(conMeta[0]).toMatchObject({ xAxisIndex: 1, data: [] });
    expect(o.xAxis[1]).toMatchObject({ type: "value", min: 0, max: 2, show: false });
    const ml = conMeta[0].markLine;
    expect(ml.label.formatter).toBe("Meta 10 %");
    expect(ml.lineStyle.type).toBe("dashed");
    expect(ml.data[0].map((p: any) => p.coord[1])).toEqual([10, 10]);
    expect(ml.data[0].every((p: any) => p.coord[0] > 0 && p.coord[0] < 1)).toBe(true);
    // La leyenda solo nombra los grupos
    expect(o.legend.data).toEqual(["Programadas", "No programadas"]);
  });
});

describe("opcionesParticipacionMes (100 % apilado)", () => {
  const o: any = opcionesParticipacionMes(ETIQUETAS, GRUPOS, PARCIALES);
  const valor = (d: any) => (typeof d === "object" && d !== null ? d.value : d);

  it("cada mes suma 100 % entre los grupos, con sus colores", () => {
    for (let j = 0; j < 2; j++) {
      const suma = o.series.reduce((s: number, x: any) => s + valor(x.data[j]), 0);
      expect(suma).toBeCloseTo(100, 5);
    }
    expect(valor(o.series[0].data[0])).toBeCloseTo(66.667, 2);
    expect(o.series.every((s: any) => s.stack === "participacion")).toBe(true);
    expect(colores(o)).toEqual([colorGrupo(0), colorGrupo(1)]);
    expect(o.yAxis.max).toBe(100);
  });

  it("el mes en curso va más claro y marcado en el eje", () => {
    expect(o.series[0].data[2]).toMatchObject({ value: 100, itemStyle: { opacity: expect.any(Number) } });
    expect(o.series[0].data[2].itemStyle.opacity).toBeLessThan(1);
    // Sobre el tono claro la etiqueta va oscura
    expect(o.series[0].data[2].label.color).not.toBe("#fff");
    expect(o.xAxis.data[2]).toContain("(parcial)");
  });

  it("etiquetas en %; un mes sin asignadas no inventa porcentajes", () => {
    expect(o.series[0].label.formatter({ value: 66.667 })).toBe("67 %");
    expect(o.series[0].label.formatter({ value: 2 })).toBe("");
    const vacio: any = opcionesParticipacionMes(["Sep"], GRUPOS.map((g) => ({ ...g, asignadas: [0] })), [false]);
    expect(vacio.series.map((s: any) => s.data[0])).toEqual([null, null]);
  });
});

describe("opcionesInasistenciaMes", () => {
  const o: any = opcionesInasistenciaMes(ETIQUETAS, GRUPOS, PARCIALES, 0.1);

  it("una línea de % inasistencia por grupo, en puntos, con hueco sin datos", () => {
    expect(o.series.map((s: any) => s.name)).toEqual(["Programadas", "No programadas"]);
    expect(o.series[1].data.slice(0, 2)).toEqual([20, 10]);
    expect(o.series[1].data[2]).toMatchObject({ value: null });
    expect(colores(o)).toEqual([colorGrupo(0), colorGrupo(1)]);
  });

  it("el mes en curso va con punto hueco y la meta punteada", () => {
    expect(o.series[0].data[2]).toMatchObject({ value: 10, symbol: "emptyCircle" });
    expect(o.series[0].markLine.data).toEqual([{ yAxis: 10 }]);
    expect(o.series[0].markLine.lineStyle.type).toBe("dashed");
    expect(o.series[0].markLine.label.formatter).toBe("Meta 10 %");
    expect(o.xAxis.data[2]).toContain("(parcial)");
  });
});

describe("opcionesServiciosComparacion", () => {
  const servicio = (codigo: string, grupo: number, asignadas: number): ServicioGrafica => ({
    codigo,
    nombre: `SERVICIO ${codigo} CON UN NOMBRE MUY LARGO PARA LA ETIQUETA`,
    grupo,
    asignadas,
    pct_inasistencia: 0.125,
  });
  const muchos = Array.from({ length: 20 }, (_, i) => servicio(String(100 + i), i % 2, i * 10));
  const o: any = opcionesServiciosComparacion(muchos, ["Programadas", "No programadas"]);

  it("los 15 servicios con más asignadas, de mayor a menor, con código y nombre recortado", () => {
    expect(o.yAxis.data).toHaveLength(TOPE_SERVICIOS);
    expect(o.yAxis.inverse).toBe(true);
    expect(o.yAxis.data[0]).toMatch(/^119 · SERVICIO 119/);
    expect(o.yAxis.data[0].length).toBeLessThanOrEqual(40);
    expect(o.yAxis.data[0].endsWith("…")).toBe(true);
  });

  it("una serie por grupo (leyenda) con su color: cada barra solo en la serie de su grupo", () => {
    expect(o.series.map((s: any) => s.name)).toEqual(["Programadas", "No programadas"]);
    expect(colores(o)).toEqual([colorGrupo(0), colorGrupo(1)]);
    // 119 es del grupo 1 (impar): en la serie 0 va vacía
    expect(o.series[0].data[0]).toBeNull();
    expect(o.series[1].data[0]).toBe(190);
    expect(o.series.every((s: any) => s.stack === "servicios")).toBe(true);
  });

  it("el alto crece con los servicios dibujados (hasta el tope) y la caja del PDF guarda la proporción del lienzo", () => {
    expect(altoServicios(3).lienzo).toBeLessThan(altoServicios(10).lienzo);
    expect(altoServicios(40)).toEqual(altoServicios(TOPE_SERVICIOS));
    expect(altoServicios(1)).toEqual(altoServicios(3));
    const a = altoServicios(TOPE_SERVICIOS);
    expect(a.pdf / ANCHO_COMPLETO.pdf).toBeCloseTo(a.lienzo / ANCHO_COMPLETO.lienzo, 2);
  });

  it("etiqueta «N · x,x % inasist.»", () => {
    expect(o.series[1].label.formatter({ dataIndex: 0, value: 190 })).toBe("190 · 12,5 % inasist.");
  });
});

describe("profesionales", () => {
  const prof = (nombre: string, asignadas: number[]): ProfesionalGrafica => ({ nombre, asignadas });
  const lista = Array.from({ length: 30 }, (_, i) => prof(`PROFESIONAL NUMERO ${i} CON NOMBRE LARGO`, [i * 2, i]));

  it("barras apiladas de los 15 con más asignadas, un segmento por grupo", () => {
    const o: any = opcionesProfesionalesComparacion(lista, ["Programadas", "No programadas"]);
    expect(o.yAxis.data).toHaveLength(TOPE_PROFESIONALES);
    expect(o.yAxis.data[0]).toMatch(/^PROFESIONAL NUMERO 29/);
    expect(o.yAxis.data[0].length).toBeLessThanOrEqual(28);
    expect(o.series.map((s: any) => [s.name, s.stack, s.data[0]])).toEqual([
      ["Programadas", "profesionales", 58],
      ["No programadas", "profesionales", 29],
    ]);
    expect(colores(o)).toEqual([colorGrupo(0), colorGrupo(1)]);
    // El total va al final de la barra
    expect(o.series[1].label.formatter({ dataIndex: 0 })).toBe("87");
  });
});
