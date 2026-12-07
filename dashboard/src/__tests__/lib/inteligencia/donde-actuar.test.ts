import { dondeActuar } from "@/lib/inteligencia/dondeActuar";
import { indicadores, metricasVacias } from "@/lib/productividad/metricas";
import type { NodoArea, RespuestaProductividad, ResumenProfesional } from "@/lib/productividad/tipos";

const ind = (ofertadas: number, disponibles: number, asignadas: number, inasistidas: number) =>
  indicadores({ ...metricasVacias(), ofertadas, disponibles, asignadas, inasistidas });

const servicio = (codigo: string, nombre: string, o: number, d: number, a: number, i: number) => ({ codigo, nombre, ...ind(o, d, a, i) });

const AREAS: NodoArea[] = [
  {
    area: "Medicina general",
    ...ind(1100, 200, 900, 140),
    servicios: [servicio("50110", "CONSULTA", 700, 100, 600, 120), servicio("50120", "CONTROL", 400, 100, 300, 20)],
  },
  { area: "Salud oral", ...ind(300, 100, 200, 60), servicios: [servicio("20", "HIGIENE", 300, 100, 200, 60)] },
  { area: "Vacunación", ...ind(100, 0, 100, 5), servicios: [servicio("30", "VACUNA", 100, 0, 100, 5)] },
];

const prof = (documento: string, nombre: string, o: number, d: number, a: number, i: number): ResumenProfesional => ({
  documento,
  nombre,
  area_principal: "Medicina general",
  ...ind(o, d, a, i),
});

const LISTA = [
  prof("1001", "ANA", 120, 20, 100, 30),
  prof("1002", "BETO", 60, 20, 40, 20),
  prof("1003", "CARLA", 220, 20, 200, 45),
  prof("1004", "DIEGO", 200, 100, 100, 5),
];

const DATA = {
  meta_inasistencia: 0.1,
  periodo: "202610",
  kpis: { actual: ind(1000, 200, 800, 100) },
  matriz: { areas: AREAS, total: null },
  profesionales: { con_agenda: 4, destacados: 0, lista: LISTA },
} as unknown as RespuestaProductividad;

const SIN_FILTRO = { area: null, servicio: null };

describe("dondeActuar: nivel según el filtro", () => {
  it("sin filtro compara áreas", () => {
    expect(dondeActuar(DATA, "inasistencia", SIN_FILTRO).nivel).toBe("areas");
  });

  it("con un área compara sus servicios", () => {
    const r = dondeActuar(DATA, "inasistencia", { area: "Medicina general", servicio: null });
    expect(r.nivel).toBe("servicios");
    expect(r.grupos.map((g) => g.nombre)).toEqual(["CONSULTA"]);
  });

  it("con un servicio solo quedan los profesionales", () => {
    const r = dondeActuar(DATA, "inasistencia", { area: "Medicina general", servicio: "50110" });
    expect(r.nivel).toBe("profesionales");
    expect(r.grupos).toEqual([]);
    expect(r.profesionales.length).toBeGreaterThan(0);
  });
});

describe("dondeActuar: inasistencia y atender", () => {
  it("ordena por inasistidas sobre la meta, sin las que cumplen, con su aporte", () => {
    const r = dondeActuar(DATA, "inasistencia", SIN_FILTRO);
    expect(r.grupos.map((g) => [g.nombre, g.citas])).toEqual([
      ["Medicina general", 51],
      ["Salud oral", 41],
    ]);
    expect(r.grupos[0].aporta).toBeCloseTo(51 / 92);
    expect(r.grupos[0].detalle).toBe("15,6 % de inasistencia");
  });

  it("atender ordena igual que inasistencia", () => {
    expect(dondeActuar(DATA, "atender", SIN_FILTRO).grupos).toEqual(dondeActuar(DATA, "inasistencia", SIN_FILTRO).grupos);
  });

  it("profesionales con al menos 50 asignadas y sobre la meta, por exceso", () => {
    const r = dondeActuar(DATA, "inasistencia", SIN_FILTRO);
    expect(r.profesionales.map((p) => [p.nombre, p.citas])).toEqual([
      ["CARLA", 26],
      ["ANA", 21],
    ]);
    expect(r.profesionales[0].aporta).toBeCloseTo(26 / 47);
  });

  it("respeta el máximo de filas", () => {
    const r = dondeActuar(DATA, "inasistencia", SIN_FILTRO, 1);
    expect(r.grupos).toHaveLength(1);
    expect(r.profesionales).toHaveLength(1);
  });
});

describe("dondeActuar: disponibilidad", () => {
  it("ordena por citas sin asignar (empate por nombre)", () => {
    expect(dondeActuar(DATA, "disponibilidad", SIN_FILTRO).grupos.map((g) => [g.nombre, g.citas])).toEqual([
      ["Medicina general", 200],
      ["Salud oral", 100],
    ]);
    const servicios = dondeActuar(DATA, "disponibilidad", { area: "Medicina general", servicio: null }).grupos;
    expect(servicios.map((g) => g.nombre)).toEqual(["CONSULTA", "CONTROL"]);
    expect(servicios[0].detalle).toBe("14,3 % sin asignar");
  });

  it("profesionales: sin asignar por encima del promedio del filtro", () => {
    const r = dondeActuar(DATA, "disponibilidad", SIN_FILTRO);
    expect(r.profesionales.map((p) => [p.nombre, p.citas])).toEqual([["DIEGO", 60]]);
  });
});

describe("dondeActuar: enlaces a Productividad", () => {
  it("áreas y servicios abren Productividad filtrada en el periodo", () => {
    expect(dondeActuar(DATA, "inasistencia", SIN_FILTRO).grupos[0].enlace).toBe(
      "/dashboard/productividad?periodo=202610&area=Medicina+general"
    );
    expect(dondeActuar(DATA, "inasistencia", { area: "Medicina general", servicio: null }).grupos[0].enlace).toBe(
      "/dashboard/productividad?periodo=202610&area=Medicina+general&servicio=50110"
    );
  });

  it("los profesionales abren su ficha con el filtro vigente", () => {
    expect(dondeActuar(DATA, "inasistencia", { area: "Medicina general", servicio: null }).profesionales[0].enlace).toBe(
      "/dashboard/productividad?periodo=202610&area=Medicina+general&ficha=1003"
    );
  });
});

describe("dondeActuar: sin datos", () => {
  it("sin matriz ni lista devuelve listas vacías", () => {
    const vacio = { ...DATA, matriz: { areas: [], total: null }, profesionales: { con_agenda: 0, destacados: 0, lista: [] } };
    expect(dondeActuar(vacio, "inasistencia", SIN_FILTRO)).toEqual({ nivel: "areas", grupos: [], profesionales: [] });
  });
});
