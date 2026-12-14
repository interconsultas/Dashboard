import { informeComparacion } from "@/lib/informes/construir";
import { filaTotales } from "@/lib/informes/presentacionPdf";
import type { TablaInforme } from "@/lib/informes/modelo";
import { COMPARACION, PARAMETROS_COMPARACION } from "@/test-utils/informes";

// 18 nov 2026, 15:32 UTC = 10:32 en Bogotá
const GENERADO = new Date(Date.UTC(2026, 10, 18, 15, 32));

const tabla = (tablas: TablaInforme[], id: string) => {
  const t = tablas.find((x) => x.id === id);
  if (!t) throw new Error(`Sin tabla ${id}`);
  return t;
};
const claves = (t: TablaInforme) => t.columnas.map((c) => c.clave);

describe("informeComparacion", () => {
  const m = informeComparacion(COMPARACION, PARAMETROS_COMPARACION, GENERADO);

  it("encabezado con el rango (mes en curso marcado), los grupos y el nombre del archivo", () => {
    expect(m.tipo).toBe("comparacion");
    expect(m.titulo).toBe("Comparación de servicios");
    expect(m.subtitulo).toBe("Programadas vs No programadas · Septiembre 2026 – Noviembre 2026");
    expect(m.periodo).toBe("Septiembre 2026 – Noviembre 2026 · acumulado al 15 nov");
    expect(m.periodo_anterior).toBeNull();
    expect(m.meta_inasistencia).toBe(0.1);
    expect(m.generado).toBe("18/11/2026, 10:32");
    expect(m.archivo).toBe("Comparacion_servicios_Septiembre_2026_Noviembre_2026");
    expect(m.hoja_resumen).toBe("Resumen");
    expect(m.filtros).toEqual([
      { etiqueta: "Periodo", valor: "Septiembre 2026 – Noviembre 2026 · acumulado al 15 nov" },
      { etiqueta: "Meses", valor: "3" },
      { etiqueta: "Grupo «Programadas»", valor: "CONSULTA PRESENCIAL (50110), CONSULTA VIRTUAL (7000026)" },
      { etiqueta: "Grupo «No programadas»", valor: "CONSULTA NO PROGRAMADA (50114)" },
    ]);
  });

  it("un solo mes: el rango y el archivo llevan ese mes", () => {
    const uno = informeComparacion(
      { ...COMPARACION, periodos: [COMPARACION.periodos[0]] },
      { ...PARAMETROS_COMPARACION, hasta: "202609" },
      GENERADO
    );
    expect(uno.periodo).toBe("Septiembre 2026");
    expect(uno.archivo).toBe("Comparacion_servicios_Septiembre_2026");
    expect(uno.notas).toEqual([]);
  });

  it("indicadores por grupo, con la participación en las asignadas de los grupos comparados", () => {
    const k = Object.fromEntries(m.kpis.map((x) => [x.clave, x]));
    expect(m.kpis.map((x) => x.clave).slice(0, 7)).toEqual([
      "g1_ofertadas",
      "g1_asignadas",
      "g1_atendidas",
      "g1_inasistidas",
      "g1_pct_inasistencia",
      "g1_pct_disponibilidad",
      "g1_participacion",
    ]);
    expect(m.kpis).toHaveLength(14);
    expect(k.g1_asignadas).toMatchObject({ etiqueta: "Programadas · Citas asignadas", valor: 170, anterior: null, variacion: null });
    expect(k.g1_atendidas.valor).toBe(153);
    expect(k.g1_pct_inasistencia).toMatchObject({ valor: 0.1, semaforo: true, formula: { numerador: "g1_inasistidas", denominador: "g1_asignadas" } });
    expect(k.g1_pct_disponibilidad.valor).toBeCloseTo(40 / 210);
    expect(k.g1_participacion.valor).toBeCloseTo(170 / 280);
    expect(k.g2_ofertadas.valor).toBe(120);
    expect(k.g2_pct_inasistencia.valor).toBeCloseTo(16 / 110);
    expect(k.g2_participacion).toMatchObject({ etiqueta: "No programadas · Participación en asignadas" });
    expect(k.g2_participacion.valor).toBeCloseTo(110 / 280);
  });

  it("resumen por grupo: una fila por grupo, totales con fórmulas y participación", () => {
    const t = tabla(m.tablas, "resumen");
    expect(t.titulo).toBe("Resumen por grupo");
    expect(t.totales).toBe(true);
    expect(claves(t).slice(0, 2)).toEqual(["grupo", "servicios"]);
    expect(claves(t)).toContain("participacion");
    expect(t.columnas.find((c) => c.clave === "pct_inasistencia")?.formula).toEqual({ numerador: "inasistidas", denominador: "asignadas" });
    expect(t.filas.map((f) => [f.grupo, f.servicios, f.asignadas, f.atendidas])).toEqual([
      ["Programadas", "50110, 7000026", 170, 153],
      ["No programadas", "50114", 110, 94],
    ]);
    expect(t.filas[0].participacion).toBeCloseTo(170 / 280);
    const total = filaTotales(t)!;
    expect(total.asignadas).toBe(280);
    expect(total.pct_inasistencia).toBeCloseTo(33 / 280);
  });

  it("mes a mes: periodo × grupo con los indicadores; el mes en curso marcado y un grupo sin citas queda en cero", () => {
    const t = tabla(m.tablas, "mes_a_mes");
    expect(t.titulo).toBe("Mes a mes");
    expect(claves(t).slice(0, 2)).toEqual(["periodo", "grupo"]);
    expect(t.filas.map((f) => [f.periodo, f.grupo, f.asignadas])).toEqual([
      ["Septiembre 2026", "Programadas", 100],
      ["Septiembre 2026", "No programadas", 50],
      ["Octubre 2026", "Programadas", 40],
      ["Octubre 2026", "No programadas", 60],
      ["Noviembre 2026 · acumulado al 15 nov", "Programadas", 30],
      ["Noviembre 2026 · acumulado al 15 nov", "No programadas", 0],
    ]);
    expect(t.filas[0].participacion).toBeCloseTo(100 / 150);
    expect(t.filas[5].pct_inasistencia).toBeNull();
    expect(t.filas[4].participacion).toBe(1);
  });

  it("detalle por servicio: cada servicio con su grupo, también los que no tienen citas", () => {
    const sinCitas = informeComparacion(
      COMPARACION,
      { ...PARAMETROS_COMPARACION, grupos: [PARAMETROS_COMPARACION.grupos[0], { nombre: "No programadas", servicios: ["50114", "999"] }] },
      GENERADO
    );
    const t = tabla(sinCitas.tablas, "servicios");
    expect(t.titulo).toBe("Detalle por servicio");
    expect(t.totales).toBe(true);
    expect(claves(t).slice(0, 3)).toEqual(["grupo", "codigo", "servicio"]);
    expect(t.filas.map((f) => [f.grupo, f.codigo, f.servicio, f.asignadas])).toEqual([
      ["Programadas", "50110", "CONSULTA PRESENCIAL", 130],
      ["Programadas", "7000026", "CONSULTA VIRTUAL", 40],
      ["No programadas", "50114", "CONSULTA NO PROGRAMADA", 110],
      ["No programadas", "999", "Servicio 999", 0],
    ]);
  });

  it("por profesional: asignadas y confirmadas de cada grupo lado a lado, total y % de cada grupo, de más a menos citas", () => {
    const t = tabla(m.tablas, "profesionales");
    expect(t.titulo).toBe("Por profesional");
    expect(claves(t)).toEqual([
      "documento",
      "nombre",
      "g1_asignadas",
      "g1_atendidas",
      "g2_asignadas",
      "g2_atendidas",
      "total_asignadas",
      "total_atendidas",
      "g1_pct",
      "g2_pct",
    ]);
    expect(t.columnas.map((c) => c.etiqueta).slice(2)).toEqual([
      "Asignadas · Programadas",
      "Confirmadas · Programadas",
      "Asignadas · No programadas",
      "Confirmadas · No programadas",
      "Asignadas · total",
      "Confirmadas · total",
      "% Programadas",
      "% No programadas",
    ]);
    expect(t.columnas.find((c) => c.clave === "g2_pct")?.formula).toEqual({ numerador: "g2_asignadas", denominador: "total_asignadas" });
    expect(t.filas.map((f) => [f.documento, f.nombre, f.g1_asignadas, f.g2_asignadas, f.total_asignadas, f.total_atendidas])).toEqual([
      ["1053", "PROFESIONAL A", 130, 50, 180, 157],
      ["2077", "PROFESIONAL B", 40, 60, 100, 90],
    ]);
    expect(t.filas[0].g2_pct).toBeCloseTo(50 / 180);
    expect(t.filas[1].g2_pct).toBeCloseTo(0.6);
    expect(t.totales).toBe(true);
    expect(filaTotales(t)!.g2_pct).toBeCloseTo(110 / 280);
  });

  it("nota del mes en curso y de los meses sin carga dentro del rango", () => {
    expect(m.notas).toEqual([
      "Noviembre 2026 es un mes en curso (acumulado al 15 nov): sus conteos no se comparan con los de un mes completo.",
    ]);
    const conHueco = informeComparacion(
      { ...COMPARACION, periodos: [COMPARACION.periodos[0], COMPARACION.periodos[2]] },
      PARAMETROS_COMPARACION,
      GENERADO
    );
    expect(conHueco.filtros[1]).toEqual({ etiqueta: "Meses", valor: "2" });
    expect(conHueco.notas).toContain("Meses sin carga dentro del rango: Octubre 2026.");
  });

  it("serie de asignadas por mes, una por grupo", () => {
    expect(m.series).toEqual([
      {
        id: "mes_a_mes",
        titulo: "Asignadas por mes y grupo",
        etiquetas: ["Sep 2026", "Oct 2026", "Nov 2026"],
        series: [
          { nombre: "Programadas", tipo: "entero", valores: [100, 40, 30] },
          { nombre: "No programadas", tipo: "entero", valores: [50, 60, 0] },
        ],
      },
    ]);
  });
});
