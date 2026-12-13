import { datosGraficasComparacion, datosGraficasFicha, datosGraficasMensual, datosGraficasVista } from "@/lib/informes/graficas";
import { graficasPdf } from "@/lib/informes/registro";
import { altoServicios } from "@/lib/informes/graficasComparacion";
import { COMPARACION, FICHA, PRODUCTIVIDAD, PARAMETROS_COMPARACION } from "@/test-utils/informes";

const EMBUDO = { ofertadas: 1000, asignadas: 800, atendidas: 680, disponibles: 200, inasistidas: 120 };

describe("datos de las gráficas del informe", () => {
  it("vista: tendencia del tablero, periodo seleccionado y embudo", () => {
    expect(datosGraficasVista({ ...PRODUCTIVIDAD, embudo: EMBUDO })).toEqual({
      tipo: "vista",
      tendencia: PRODUCTIVIDAD.tendencia,
      seleccionado: "202610",
      meta: 0.1,
      embudo: EMBUDO,
    });
  });

  it("mensual: la serie de 12 periodos de los indicadores", () => {
    expect(datosGraficasMensual(PRODUCTIVIDAD)).toEqual({ tipo: "mensual", tendencia: PRODUCTIVIDAD.kpis.serie, seleccionado: "202610", meta: 0.1 });
  });

  it("ficha: servicios y tendencia del profesional", () => {
    expect(datosGraficasFicha(FICHA)).toEqual({
      tipo: "ficha",
      tendencia: FICHA.tendencia,
      seleccionado: "202610",
      meta: 0.1,
      servicios: FICHA.servicios,
    });
  });

  it("comparación: por grupo (mes a mes y total), servicios y profesionales, con la meta y el mes en curso", () => {
    expect(datosGraficasComparacion(COMPARACION, PARAMETROS_COMPARACION)).toEqual({
      tipo: "comparacion",
      meta: 0.1,
      etiquetas: ["Sep 2026", "Oct 2026", "Nov 2026"],
      parciales: [false, false, true],
      grupos: [
        {
          nombre: "Programadas",
          asignadas: [100, 40, 30],
          inasistencia: [0.1, 0.1, 0.1],
          total: { asignadas: 170, inasistidas: 17, pct_inasistencia: 0.1, pct_disponibilidad: 40 / 210 },
        },
        {
          nombre: "No programadas",
          asignadas: [50, 60, 0],
          inasistencia: [0.2, 0.1, null],
          total: { asignadas: 110, inasistidas: 16, pct_inasistencia: 16 / 110, pct_disponibilidad: 10 / 120 },
        },
      ],
      servicios: [
        { codigo: "50110", nombre: "CONSULTA PRESENCIAL", grupo: 0, asignadas: 130, pct_inasistencia: 0.1 },
        { codigo: "7000026", nombre: "CONSULTA VIRTUAL", grupo: 0, asignadas: 40, pct_inasistencia: 0.1 },
        { codigo: "50114", nombre: "CONSULTA NO PROGRAMADA", grupo: 1, asignadas: 110, pct_inasistencia: 16 / 110 },
      ],
      profesionales: [
        { nombre: "PROFESIONAL A", asignadas: [130, 50] },
        { nombre: "PROFESIONAL B", asignadas: [40, 60] },
      ],
    });
  });
});

describe("graficasPdf", () => {
  it("vista: tendencia y embudo, enlazadas con las gráficas en pantalla", () => {
    const g = graficasPdf(datosGraficasVista({ ...PRODUCTIVIDAD, embudo: EMBUDO }));
    expect(g.map((x) => [x.id, x.enPantalla])).toEqual([
      ["tendencia", "Tendencia del % de inasistencia"],
      ["embudo", "A dónde va la agenda"],
    ]);
    // Fuera de pantalla la tendencia va sin zoom y sin animación
    expect(g[0].opcion).not.toHaveProperty("dataZoom");
    expect(g[0].opcion).toMatchObject({ animation: false });
    expect(g[0].ancho).toBeGreaterThan(g[0].alto);
  });

  it("vista: sin embudo ni tendencia no hay gráficas", () => {
    expect(graficasPdf({ tipo: "vista", tendencia: [], seleccionado: null, meta: 0.1, embudo: null })).toEqual([]);
    expect(graficasPdf({ tipo: "vista", tendencia: [], seleccionado: null, meta: 0.1, embudo: { ...EMBUDO, ofertadas: 0 } })).toEqual([]);
  });

  it("mensual: solo la tendencia, que no está en pantalla", () => {
    const g = graficasPdf(datosGraficasMensual(PRODUCTIVIDAD));
    expect(g.map((x) => [x.id, x.enPantalla])).toEqual([["tendencia", null]]);
    // Ocupa todo el ancho de la portada: más apaisada que la del tablero
    const vista = graficasPdf(datosGraficasVista(PRODUCTIVIDAD))[0];
    expect(g[0].ancho / g[0].alto).toBeGreaterThan(vista.ancho / vista.alto);
  });

  it("ficha: servicios (alto según el número de servicios) y tendencia", () => {
    const g = graficasPdf(datosGraficasFicha(FICHA));
    expect(g.map((x) => [x.id, x.enPantalla])).toEqual([
      ["servicios", "Servicios del profesional"],
      ["tendencia", "Tendencia de inasistencia del profesional"],
    ]);
    const muchos = graficasPdf({ ...datosGraficasFicha(FICHA), servicios: Array(10).fill(FICHA.servicios[0]) } as never);
    expect(muchos[0].alto).toBeGreaterThan(g[0].alto);
  });

  it("comparación: ocho gráficas en el orden del documento, dibujadas fuera de pantalla y sin animación", () => {
    const g = graficasPdf(datosGraficasComparacion(COMPARACION, PARAMETROS_COMPARACION));
    expect(g.map((x) => x.id)).toEqual([
      "participacion",
      "indicadores",
      "mes_a_mes",
      "participacion_mes",
      "inasistencia_mes",
      "servicios",
      "profesionales",
    ]);
    for (const x of g) {
      expect(x.enPantalla).toBeNull();
      expect(x.opcion).toMatchObject({ animation: false });
    }
    // Las de media página van lado a lado: mismo lienzo
    const lienzo = (id: string) => g.find((x) => x.id === id)!;
    expect([lienzo("participacion").ancho, lienzo("participacion").alto]).toEqual([lienzo("indicadores").ancho, lienzo("indicadores").alto]);
    // Profesionales, sola en su página: a todo el ancho
    expect(lienzo("profesionales").ancho).toBe(lienzo("servicios").ancho);
    expect(lienzo("mes_a_mes").ancho).toBeGreaterThan(lienzo("participacion_mes").ancho);
    // Servicios: alto según cuántos se dibujan
    expect(lienzo("servicios").alto).toBe(altoServicios(3).lienzo);
  });

  it("comparación: la línea de asignadas por mes y la de inasistencia marcan el mes en curso en el eje", () => {
    const g = graficasPdf(datosGraficasComparacion(COMPARACION, PARAMETROS_COMPARACION));
    const eje = (id: string) => (g.find((x) => x.id === id)!.opcion as { xAxis: { data: string[] } }).xAxis.data;
    expect(eje("mes_a_mes")[2]).toBe("Nov 2026\n(parcial)");
    expect(eje("inasistencia_mes")).toEqual(eje("mes_a_mes"));
  });

  it("comparación: sin profesionales no hay gráfica de profesionales", () => {
    const d = datosGraficasComparacion(COMPARACION, PARAMETROS_COMPARACION);
    const ids = (x: typeof d) => graficasPdf(x).map((y) => y.id);
    expect(ids({ ...d, profesionales: [] } as typeof d)).not.toContain("profesionales");
  });

  it("comparación sin meses no lleva gráficas", () => {
    expect(
      graficasPdf({ tipo: "comparacion", meta: 0.1, etiquetas: [], parciales: [], grupos: [], servicios: [], profesionales: [] })
    ).toEqual([]);
  });
});
