import { informeComparacion, informeFicha, informeMensual, informeVista } from "@/lib/informes/construir";
import { contenidoPdf, kpisPorGrupo, LIMITE_PROFESIONALES } from "@/lib/informes/documentosPdf";
import { altoServicios } from "@/lib/informes/graficasComparacion";
import { FILTROS_VACIOS } from "@/lib/productividad/filtros";
import { ALERTAS, COMPARACION, FICHA, PARAMETROS_COMPARACION, PRODUCTIVIDAD } from "@/test-utils/informes";

const AHORA = new Date("2026-11-18T15:32:00Z");
const ids = (c: ReturnType<typeof contenidoPdf>) => c.tablas.map((t) => t.id);

describe("contenidoPdf: del modelo a las secciones del documento", () => {
  it("encabezado con periodo, comparación, filtros y hora de generación", () => {
    const c = contenidoPdf(informeVista(PRODUCTIVIDAD, { ...FILTROS_VACIOS, periodo: "202610", areas: ["Salud oral"] }, AHORA));
    expect(c.encabezado).toMatchObject({
      titulo: "Productividad de la agenda",
      periodo: "Octubre 2026",
      comparado: "Comparado con Septiembre 2026",
      generado: "18/11/2026, 10:32",
      archivo: "Productividad_Octubre_2026.pdf",
    });
    expect(c.encabezado.filtros).toContainEqual({ etiqueta: "Área", valor: "Salud oral" });
  });

  it("vista: áreas, servicios y los profesionales con más citas (la tendencia va en gráfica)", () => {
    const c = contenidoPdf(informeVista(PRODUCTIVIDAD, FILTROS_VACIOS, AHORA));
    expect(ids(c)).toEqual(["areas", "servicios", "profesionales"]);
    expect(c.tablas[2].titulo).toBe("Profesionales con más citas asignadas");
    expect(c.kpis.map((k) => k.clave)).toContain("pct_inasistencia");
  });

  it("mensual con Inteligencia: prioridades y proyección primero, luego el detalle y el ranking", () => {
    const c = contenidoPdf(informeMensual(PRODUCTIVIDAD, ALERTAS, AHORA));
    expect(ids(c)).toEqual(["prioridades", "proyeccion", "areas", "servicios", "profesionales"]);
    expect(c.tablas[4].titulo).toBe("Ranking de profesionales por citas inasistidas");
    expect(c.encabezado.archivo).toBe("Informe_mensual_Octubre_2026.pdf");
    expect(c.notas).toEqual([]);
  });

  it("mensual sin Inteligencia: sin prioridades y con la nota que lo explica", () => {
    const c = contenidoPdf(informeMensual(PRODUCTIVIDAD, null, AHORA));
    expect(ids(c)).toEqual(["areas", "servicios", "profesionales"]);
    expect(c.notas).toEqual(["Prioridades y proyección omitidas: requieren acceso a Inteligencia."]);
  });

  it("los listados de profesionales se recortan al límite", () => {
    const lista = Array.from({ length: LIMITE_PROFESIONALES + 5 }, (_, i) => ({
      ...PRODUCTIVIDAD.profesionales.lista[0],
      documento: String(1000 + i),
    }));
    const c = contenidoPdf(informeVista({ ...PRODUCTIVIDAD, profesionales: { ...PRODUCTIVIDAD.profesionales, lista } }, FILTROS_VACIOS, AHORA));
    const t = c.tablas.find((x) => x.id === "profesionales")!;
    expect(t.filas).toHaveLength(LIMITE_PROFESIONALES);
    expect(t.total).toBeNull();
  });

  it("ficha: servicios y tendencia; subtítulo con documento y área", () => {
    const c = contenidoPdf(informeFicha(FICHA, AHORA));
    expect(ids(c)).toEqual(["servicios", "tendencia"]);
    expect(c.encabezado.subtitulo).toContain("CC 1053");
    expect(c.encabezado.archivo).toBe("Ficha_1053_Octubre_2026.pdf");
  });

  it("sin cargas el periodo dice Sin cargas y no hay comparación", () => {
    const vacio = { ...PRODUCTIVIDAD, periodo: null, kpis: { ...PRODUCTIVIDAD.kpis, actual: null, anterior: null, periodo_anterior: null } };
    const c = contenidoPdf(informeVista(vacio, FILTROS_VACIOS, AHORA));
    expect(c.encabezado.periodo).toBe("Sin cargas");
    expect(c.encabezado.comparado).toBeNull();
    expect(c.encabezado.archivo).toBe("Productividad.pdf");
  });

  it("comparación: sin tablas (van en el Excel), indicadores por grupo; periodo = rango", () => {
    const c = contenidoPdf(informeComparacion(COMPARACION, PARAMETROS_COMPARACION, AHORA));
    expect(c.tipo).toBe("comparacion");
    expect(ids(c)).toEqual([]);
    expect(c.encabezado.periodo).toBe("Septiembre 2026 – Noviembre 2026 · acumulado al 15 nov");
    expect(c.encabezado.comparado).toBeNull();
    expect(c.encabezado.archivo).toBe("Comparacion_servicios_Septiembre_2026_Noviembre_2026.pdf");
    expect(c.kpis).toHaveLength(14);
  });

  it("comparación: títulos y notas de las gráficas salen del modelo (meta, conteos, último grupo)", () => {
    const c = contenidoPdf(informeComparacion(COMPARACION, PARAMETROS_COMPARACION, AHORA));
    expect(Object.keys(c.graficas)).toEqual([
      "participacion",
      "indicadores",
      "mes_a_mes",
      "participacion_mes",
      "inasistencia_mes",
      "servicios",
      "profesionales",
    ]);
    expect(c.graficas.indicadores?.ayuda).toContain("meta del 10 %");
    expect(c.graficas.inasistencia_mes?.ayuda).toContain("meta del 10 %");
    expect(c.graficas.servicios?.ayuda).not.toContain("Excel");
    // Tres servicios: caja más baja que con el tope
    expect(c.graficas.servicios?.alto).toBe(altoServicios(3).pdf);
    expect(c.graficas.profesionales).toEqual({
      titulo: "Los 2 profesionales con más citas asignadas",
      ayuda: "Asignadas de cada grupo; al final de la barra, el total. Detalle completo de 2 profesionales en el Excel.",
    });
    expect(c.graficas).not.toHaveProperty("dispersion");
  });

  it("comparación: con más de 15 servicios o profesionales lo dice y remite al Excel", () => {
    const servicios = Array.from({ length: 18 }, (_, i) => ({ codigo: String(900 + i), nombre: `S${i}`, area: "Medicina general" }));
    const p = { ...PARAMETROS_COMPARACION, grupos: [{ nombre: "A", servicios: servicios.slice(0, 9).map((s) => s.codigo) }, { nombre: "B", servicios: servicios.slice(9).map((s) => s.codigo) }] };
    const filas = Array.from({ length: 30 }, (_, i) => ({
      ...COMPARACION.filas[0],
      codigo_servicio: servicios[i % 18].codigo,
      documento: String(5000 + i),
      asignadas: i,
    }));
    const c = contenidoPdf(informeComparacion({ ...COMPARACION, servicios, filas }, p, AHORA));
    expect(c.graficas.servicios?.ayuda).toContain("Se muestran los 15 servicios con más citas asignadas de 18; el Excel incluye todos.");
    expect(c.graficas.profesionales?.titulo).toBe("Los 15 profesionales con más citas asignadas");
    expect(c.graficas.profesionales?.ayuda).toContain("Detalle completo de 29 profesionales en el Excel.");
  });

  it("los demás tipos no llevan textos de gráficas", () => {
    expect(contenidoPdf(informeVista(PRODUCTIVIDAD, FILTROS_VACIOS, AHORA)).graficas).toEqual({});
  });

  it("kpisPorGrupo: los indicadores de cada grupo juntos, sin el nombre del grupo en la etiqueta", () => {
    const c = contenidoPdf(informeComparacion(COMPARACION, PARAMETROS_COMPARACION, AHORA));
    const g = kpisPorGrupo(c.kpis);
    expect(g.map((x) => [x.nombre, x.kpis.length])).toEqual([
      ["Programadas", 7],
      ["No programadas", 7],
    ]);
    expect(g[0].kpis[0]).toMatchObject({ etiqueta: "Citas ofertadas", valor: "210" });
    expect(g[1].kpis.map((k) => k.etiqueta)).toContain("Participación en asignadas");
  });
});
