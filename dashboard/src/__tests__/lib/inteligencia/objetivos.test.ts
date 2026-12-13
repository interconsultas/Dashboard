import {
  citasSugeridas,
  guiaEscenario,
  historialTasas,
  planAtender,
  planDisponibilidad,
  planInasistencia,
  planObjetivo,
  realismoTasa,
  textoEquivalencia,
  textoRealismo,
  type TasaMes,
} from "@/lib/inteligencia/objetivos";
import { palancasBase, resultadoBase, simular, type BaseSimulador } from "@/lib/inteligencia/simulador";
import { indicadores, metricasVacias } from "@/lib/productividad/metricas";
import type { PuntoSerie } from "@/lib/productividad/tipos";

/** 10 % disponibilidad, 20 % inasistencia, 100 ofertadas por profesional. */
const BASE: BaseSimulador = { ofertadas: 1000, disponibles: 100, asignadas: 900, inasistidas: 180, profesionales: 10, meta: 0.1 };
const REAL = palancasBase(BASE);
const ACTUAL = resultadoBase(BASE);

function punto(clave: string, etiqueta: string, disp: number, inas: number, parcial = false): PuntoSerie {
  const ofertadas = 1000;
  const disponibles = Math.round(ofertadas * disp);
  const asignadas = ofertadas - disponibles;
  const inasistidas = Math.round(asignadas * inas);
  return { clave, etiqueta, parcial, ...indicadores({ ...metricasVacias(), ofertadas, disponibles, asignadas, inasistidas }) };
}

/** Ago y Sep completos, Oct (el actual) completo y Nov en curso. */
const SERIE: PuntoSerie[] = [
  punto("202608", "Ago 2026", 0.08, 0.15),
  punto("202609", "Sep 2026", 0.06, 0.12),
  punto("202610", "Oct 2026", 0.1, 0.2),
  punto("202611", "Nov 2026", 0.03, 0.05, true),
];
const HISTORIAL = historialTasas(SERIE);

const conInasistencia = (h: TasaMes[], clave: string, valor: number) =>
  h.map((m) => (m.clave === clave ? { ...m, inasistencia: valor } : m));

describe("historialTasas", () => {
  it("toma solo los meses completos, en orden, con sus tasas", () => {
    expect(HISTORIAL.map((m) => m.etiqueta)).toEqual(["Ago 2026", "Sep 2026", "Oct 2026"]);
    expect(HISTORIAL[1]).toEqual({ clave: "202609", etiqueta: "Sep 2026", inasistencia: expect.closeTo(0.12, 3), disponibilidad: 0.06 });
  });

  it("deja la tasa en null si el mes no tiene la base", () => {
    const vacio = { clave: "202607", etiqueta: "Jul 2026", ...indicadores(metricasVacias()) };
    expect(historialTasas([vacio])).toEqual([{ clave: "202607", etiqueta: "Jul 2026", inasistencia: null, disponibilidad: null }]);
  });
});

describe("realismoTasa", () => {
  const historia = [
    { etiqueta: "Ago 2026", valor: 0.15 },
    { etiqueta: "Sep 2026", valor: 0.11 },
    { etiqueta: "Oct 2026", valor: 0.09 },
  ];

  it("realista si algún mes lo logró (el más reciente)", () => {
    expect(realismoTasa(0.12, historia)).toEqual({ nivel: "realista", referencia: { etiqueta: "Oct 2026", valor: 0.09 } });
    expect(realismoTasa(0.09, historia).nivel).toBe("realista");
  });

  it("exigente si queda a 2 pp o menos del mejor mes", () => {
    expect(realismoTasa(0.075, historia)).toEqual({ nivel: "exigente", referencia: { etiqueta: "Oct 2026", valor: 0.09 } });
    expect(realismoTasa(0.07, historia).nivel).toBe("exigente");
  });

  it("sin precedente si está más lejos; sin historial si no hay meses", () => {
    expect(realismoTasa(0.069, historia)).toEqual({ nivel: "sin_precedente", referencia: { etiqueta: "Oct 2026", valor: 0.09 } });
    expect(realismoTasa(0.1, [])).toEqual({ nivel: "sin_historial", referencia: null });
  });

  it("lo describe en una frase", () => {
    expect(textoRealismo(realismoTasa(0.12, historia))).toBe("Realista: ya lo logró en Oct 2026");
    expect(textoRealismo(realismoTasa(0.075, historia))).toBe("Exigente: su mejor mes fue Oct 2026 (9,0 %)");
    expect(textoRealismo(realismoTasa(0.05, historia))).toBe("Sin precedente: su mejor mes fue Oct 2026 (9,0 %)");
    expect(textoRealismo(realismoTasa(0.05, []))).toBe("Sin historial suficiente");
  });
});

describe("planInasistencia", () => {
  it("lleva la inasistencia justo bajo la meta y cumple", () => {
    const plan = planInasistencia(BASE, HISTORIAL);
    expect(plan.objetivo).toBe("inasistencia");
    expect(plan.palancas).toEqual({ pctInasistencia: 0.099 });
    expect(plan.escenario.cumple_meta).toBe(true);
    expect(plan.yaCumple).toBe(false);
    expect(plan.alcanzable).toBe(true);
    expect(plan.pasos).toEqual([
      { clave: "pctInasistencia", texto: "Bajar la inasistencia de 20,0 % a 9,9 % (91 inasistencias menos)", ganancia: 91 },
    ]);
  });

  it("mide el realismo contra el historial de inasistencia", () => {
    expect(planInasistencia(BASE, HISTORIAL).realismo.nivel).toBe("sin_precedente");
    expect(planInasistencia(BASE, conInasistencia(HISTORIAL, "202609", 0.11)).realismo.nivel).toBe("exigente");
    expect(planInasistencia(BASE, conInasistencia(HISTORIAL, "202609", 0.09)).realismo).toEqual({
      nivel: "realista",
      referencia: { etiqueta: "Sep 2026", valor: 0.09 },
    });
  });

  it("si ya cumple la meta no mueve nada", () => {
    const plan = planInasistencia({ ...BASE, inasistidas: 45 }, HISTORIAL);
    expect(plan.yaCumple).toBe(true);
    expect(plan.palancas).toEqual({});
    expect(plan.pasos).toEqual([]);
  });
});

describe("planDisponibilidad", () => {
  it("apunta al mejor mes completo del historial", () => {
    const plan = planDisponibilidad(BASE, HISTORIAL);
    expect(plan.valorObjetivo).toBe(0.06);
    expect(plan.palancas).toEqual({ pctDisponibilidad: 0.06 });
    expect(plan.escenario.disponibles).toBe(60);
    expect(plan.pasos).toEqual([
      { clave: "pctDisponibilidad", texto: "Asignar más agenda: citas sin asignar de 10,0 % a 6,0 % (40 citas más asignadas)", ganancia: 32 },
    ]);
    expect(plan.realismo).toEqual({ nivel: "realista", referencia: { etiqueta: "Sep 2026", valor: 0.06 } });
  });

  it("con menos de 2 meses completos baja 5 pp y lo marca sin historial", () => {
    const plan = planDisponibilidad(BASE, HISTORIAL.slice(2));
    expect(plan.valorObjetivo).toBeCloseTo(0.05);
    expect(plan.escenario.disponibles).toBe(50);
    expect(plan.realismo).toEqual({ nivel: "sin_historial", referencia: null });
  });

  it("si ya está en su mejor nivel no mueve nada", () => {
    const plan = planDisponibilidad({ ...BASE, disponibles: 50, asignadas: 950 }, HISTORIAL);
    expect(plan.yaCumple).toBe(true);
    expect(plan.palancas).toEqual({});
  });
});

describe("planAtender", () => {
  const realista = conInasistencia(HISTORIAL, "202609", 0.09);

  it("sugiere el 5 % de las atendidas, redondeado a 10", () => {
    expect(citasSugeridas(ACTUAL)).toBe(40);
    expect(citasSugeridas({ ...ACTUAL, atendidas: 50 })).toBe(10);
  });

  it("primero las tasas, y se detiene al llegar", () => {
    const plan = planAtender(BASE, realista, 50);
    expect(plan.palancas).toEqual({ pctInasistencia: 0.099 });
    expect(plan.pasos.map((p) => p.clave)).toEqual(["pctInasistencia"]);
    expect(plan.valorObjetivo).toBe(770);
  });

  it("aplica inasistencia y disponibilidad si hacen falta", () => {
    const plan = planAtender(BASE, realista, 100);
    expect(plan.palancas).toEqual({ pctInasistencia: 0.099, pctDisponibilidad: 0.06 });
    expect(plan.pasos.map((p) => p.ganancia)).toEqual([91, 36]);
    expect(plan.escenario.atendidas).toBe(847);
    expect(plan.alcanzable).toBe(true);
    expect(plan.realismo.nivel).toBe("realista");
  });

  it("después suma el mínimo de profesionales que cierra la brecha (confirmado con simular)", () => {
    const plan = planAtender(BASE, realista, 300);
    expect(plan.palancas).toEqual({ pctInasistencia: 0.099, pctDisponibilidad: 0.06, deltaProfesionales: 3 });
    expect(plan.escenario.atendidas).toBeGreaterThanOrEqual(1020);
    expect(simular(BASE, { ...REAL, ...plan.palancas, deltaProfesionales: 2 }).atendidas).toBeLessThan(1020);
    expect(plan.pasos[2]).toMatchObject({ clave: "deltaProfesionales", texto: "Sumar 3 profesionales con agenda (13 en total)" });
    // 3 profesionales son más del 10 % de 10
    expect(plan.realismo.nivel).toBe("exigente");
  });

  it("si ni con el máximo de profesionales llega, no es alcanzable y dice cuánto se logra", () => {
    const plan = planAtender(BASE, realista, 1000);
    expect(plan.alcanzable).toBe(false);
    expect(plan.palancas.deltaProfesionales).toBe(5);
    expect(plan.escenario.atendidas - ACTUAL.atendidas).toBe(550);
  });

  it("el realismo por profesionales se explica sin mes de referencia", () => {
    const soloProfesionales = planAtender({ ...BASE, disponibles: 0, asignadas: 1000, inasistidas: 50 }, HISTORIAL, 300);
    expect(soloProfesionales.pasos.map((p) => p.clave)).toEqual(["deltaProfesionales"]);
    expect(textoRealismo(soloProfesionales.realismo)).toBe("Exigente: suma más del 10 % de los profesionales actuales");
    expect(textoRealismo(planAtender(BASE, HISTORIAL.map((m) => ({ ...m, inasistencia: 0.05 })), 1000).realismo)).toBe(
      "Sin precedente: ni con el máximo de profesionales se alcanza"
    );
    expect(textoRealismo(planAtender({ ...BASE, disponibles: 0, asignadas: 1000, inasistidas: 50 }, HISTORIAL, 50).realismo)).toBe(
      "Realista"
    );
  });

  it("el realismo es el peor de los pasos", () => {
    expect(planAtender(BASE, HISTORIAL, 100).realismo.nivel).toBe("sin_precedente");
  });
});

describe("planObjetivo", () => {
  it("despacha según el objetivo; atender usa las citas sugeridas sin N", () => {
    expect(planObjetivo("inasistencia", BASE, HISTORIAL).objetivo).toBe("inasistencia");
    expect(planObjetivo("disponibilidad", BASE, HISTORIAL).objetivo).toBe("disponibilidad");
    expect(planObjetivo("atender", BASE, HISTORIAL, null).valorObjetivo).toBe(760);
    expect(planObjetivo("atender", BASE, HISTORIAL, 100).valorObjetivo).toBe(820);
  });
});

describe("textoEquivalencia", () => {
  it("se reexporta para la vista", () => {
    expect(textoEquivalencia(200, ACTUAL)).toBe("equivale a la agenda de ~2 profesionales promedio");
  });
});

describe("guiaEscenario", () => {
  it("inasistencia: lo que falta para la meta o que se cumple", () => {
    const plan = planInasistencia(BASE, HISTORIAL);
    const parcial = simular(BASE, { ...REAL, pctInasistencia: 0.14 });
    expect(guiaEscenario(plan, parcial, ACTUAL)).toBe("Con estos ajustes aún faltan 37 inasistencias por evitar para la meta.");
    expect(guiaEscenario(plan, plan.escenario, ACTUAL)).toBe("Con estos ajustes la inasistencia queda bajo la meta del 10 %.");
  });

  it("disponibilidad: citas por asignar o nivel alcanzado", () => {
    const plan = planDisponibilidad(BASE, HISTORIAL);
    expect(guiaEscenario(plan, ACTUAL, ACTUAL)).toBe("Con estos ajustes aún faltan 40 citas por asignar para llegar al 6,0 % sin asignar.");
    expect(guiaEscenario(plan, plan.escenario, ACTUAL)).toBe("Con estos ajustes las citas sin asignar quedan en 6,0 %: se cumple el objetivo.");
  });

  it("atender: citas que faltan o el objetivo cumplido", () => {
    const plan = planAtender(BASE, HISTORIAL, 100);
    expect(guiaEscenario(plan, ACTUAL, ACTUAL)).toBe("Con estos ajustes aún faltan 100 citas confirmadas para el objetivo de +100.");
    expect(guiaEscenario(plan, plan.escenario, ACTUAL)).toBe("Con estos ajustes se atenderían 127 citas más: se cumple el objetivo de +100.");
  });
});
