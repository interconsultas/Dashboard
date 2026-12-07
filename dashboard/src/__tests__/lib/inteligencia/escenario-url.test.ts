import {
  leerPestana,
  leerEstadoSimulador,
  queryEstadoAlertas,
  queryPestana,
  queryEstadoSimulador,
  type EstadoSimulador,
} from "@/lib/inteligencia/parametros";

const qs = (s: string) => new URLSearchParams(s);

describe("leerPestana", () => {
  it("simulador por defecto; mapa o alertas si se piden", () => {
    expect(leerPestana(qs(""))).toBe("simulador");
    expect(leerPestana(qs("pestana=otra"))).toBe("simulador");
    expect(leerPestana(qs("pestana=mapa"))).toBe("mapa");
    expect(leerPestana(qs("pestana=simulador"))).toBe("simulador");
    expect(leerPestana(qs("pestana=alertas"))).toBe("alertas");
  });

  it("los enlaces anteriores al mapa (con nodo y sin pestaña) siguen abriendo el mapa", () => {
    expect(leerPestana(qs("nodo=servicio%3A11&periodo=202611"))).toBe("mapa");
  });
});

describe("estado de Alertas en la URL", () => {
  it("solo la pestaña: siempre se evalúa el último mes cargado", () => {
    expect(queryEstadoAlertas()).toBe("pestana=alertas");
  });
});

describe("queryPestana", () => {
  const ctx = { periodo: "202611" };
  it("conserva el periodo al cambiar de pestaña (Alertas usa siempre el último periodo)", () => {
    expect(queryPestana("mapa", ctx)).toBe("pestana=mapa&periodo=202611");
    expect(queryPestana("simulador", ctx)).toBe("pestana=simulador&periodo=202611");
    expect(queryPestana("alertas", ctx)).toBe("pestana=alertas");
    expect(queryPestana("mapa", { periodo: null })).toBe("pestana=mapa");
  });
});

describe("leerEstadoSimulador", () => {
  it("sin parámetros: periodo más reciente, sin filtros y palancas reales", () => {
    expect(leerEstadoSimulador(qs("pestana=simulador"))).toEqual({
      periodo: null,
      area: null,
      servicio: null,
      objetivo: null,
      citas: null,
      palancas: {},
    });
  });

  it("lee filtros y palancas (porcentajes en la URL como %)", () => {
    expect(
      leerEstadoSimulador(qs("pestana=simulador&periodo=202610&area=Salud+oral&servicio=50110&prof=5&oferta=-10&disp=8.5&inas=10"))
    ).toEqual({
      periodo: "202610",
      area: "Salud oral",
      servicio: "50110",
      objetivo: null,
      citas: null,
      palancas: { deltaProfesionales: 5, deltaOferta: -0.1, pctDisponibilidad: 0.085, pctInasistencia: 0.1 },
    });
  });

  it("lee el objetivo y, solo para atender, las citas", () => {
    expect(leerEstadoSimulador(qs("pestana=simulador&objetivo=inasistencia"))).toMatchObject({ objetivo: "inasistencia", citas: null });
    expect(leerEstadoSimulador(qs("objetivo=atender&citas=120"))).toMatchObject({ objetivo: "atender", citas: 120 });
    expect(leerEstadoSimulador(qs("objetivo=disponibilidad&citas=120"))).toMatchObject({ objetivo: "disponibilidad", citas: null });
  });

  it("ignora objetivos y citas no válidos", () => {
    for (const q of ["objetivo=otro&citas=5", "objetivo=atender&citas=0", "objetivo=atender&citas=1234567", "objetivo=atender&citas=-5", "objetivo=atender&citas=1e3"]) {
      const e = leerEstadoSimulador(qs(q));
      expect(e.citas).toBeNull();
    }
    expect(leerEstadoSimulador(qs("objetivo=otro")).objetivo).toBeNull();
  });

  it("los enlaces anteriores (solo palancas) siguen abriendo el escenario personalizado", () => {
    expect(leerEstadoSimulador(qs("pestana=simulador&prof=5&inas=10"))).toEqual({
      periodo: null,
      area: null,
      servicio: null,
      objetivo: null,
      citas: null,
      palancas: { deltaProfesionales: 5, pctInasistencia: 0.1 },
    });
  });

  it("ignora valores no válidos", () => {
    expect(leerEstadoSimulador(qs("granularidad=semanal&periodo=2026-10-05&servicio=a%20b&prof=1.5&oferta=x&disp=&inas=-3"))).toEqual({
      periodo: null,
      area: null,
      servicio: null,
      objetivo: null,
      citas: null,
      palancas: {},
    });
  });
});

describe("queryEstadoSimulador", () => {
  const vacio: EstadoSimulador = { periodo: null, area: null, servicio: null, objetivo: null, citas: null, palancas: {} };

  it("siempre lleva la pestaña; el resto solo si no es por defecto", () => {
    expect(queryEstadoSimulador(vacio)).toBe("pestana=simulador");
  });

  it("es el inverso de leerEstadoSimulador", () => {
    const e: EstadoSimulador = {
      periodo: "202611",
      area: "Medicina general",
      servicio: "50110",
      objetivo: null,
      citas: null,
      palancas: { deltaProfesionales: -2, deltaOferta: 0.15, pctDisponibilidad: 0.0534, pctInasistencia: 0.1 },
    };
    const q = queryEstadoSimulador(e);
    expect(q).toBe(
      "pestana=simulador&periodo=202611&area=Medicina+general&servicio=50110&prof=-2&oferta=15&disp=5.3&inas=10"
    );
    expect(leerEstadoSimulador(qs(q))).toEqual({ ...e, palancas: { ...e.palancas, pctDisponibilidad: 0.053 } });
  });

  it("lleva el objetivo antes de las palancas; las citas solo con atender", () => {
    const e: EstadoSimulador = { ...vacio, area: "Salud oral", objetivo: "atender", citas: 120, palancas: { deltaProfesionales: 1 } };
    const q = queryEstadoSimulador(e);
    expect(q).toBe("pestana=simulador&area=Salud+oral&objetivo=atender&citas=120&prof=1");
    expect(leerEstadoSimulador(qs(q))).toEqual(e);
    expect(queryEstadoSimulador({ ...vacio, objetivo: "inasistencia", citas: 120 })).toBe("pestana=simulador&objetivo=inasistencia");
  });
});
