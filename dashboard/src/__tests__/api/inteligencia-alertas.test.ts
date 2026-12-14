jest.mock("@/lib/db", () => ({ query: jest.fn() }));
jest.mock("@/lib/middleware-roles", () => ({ requirePermiso: jest.fn() }));
jest.mock("@/lib/cache", () => ({ getCached: jest.fn(() => null), setCache: jest.fn() }));

import { NextResponse } from "next/server";
import { GET } from "@/app/api/inteligencia/alertas/route";
import { GET as GET_CONTEO } from "@/app/api/inteligencia/alertas/conteo/route";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { getCached, setCache } from "@/lib/cache";

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockRequirePermiso = requirePermiso as jest.MockedFunction<typeof requirePermiso>;
const mockGetCached = getCached as jest.MockedFunction<typeof getCached>;
const mockSetCache = setCache as jest.MockedFunction<typeof setCache>;

const ADMIN_USER = { id: "1", email: "admin@ips.local", rol: "admin" as const, regional: null };

const plano = (sql: string) => sql.replace(/\s+/g, " ");

function req(qs = "", ruta = "/api/inteligencia/alertas"): Request {
  return { url: `http://localhost${ruta}${qs ? `?${qs}` : ""}` } as Request;
}

const CARGAS = [
  { periodo: 202608, fecha_inicial: "2026-08-01", fecha_final: "2026-08-31" },
  { periodo: "202609", fecha_inicial: "2026-09-01", fecha_final: "2026-09-30" },
  { periodo: 202610, fecha_inicial: "2026-10-01", fecha_final: "2026-10-31" },
];

const REGLAS = [
  { clave: "inasistencia_servicio", nombre: "A", descripcion: "a", activa: true, umbral: "0.2000", periodos: 2, minimo: 30, gravedad: "alta", actualizado_en: "2026-11-18", actualizado_por: null },
  { clave: "disponibilidad_servicio", nombre: "B", descripcion: "b", activa: true, umbral: "0.1500", periodos: null, minimo: 30, gravedad: "media", actualizado_en: "2026-11-18", actualizado_por: null },
  { clave: "inasistencia_profesional", nombre: "C", descripcion: "c", activa: true, umbral: "0.3000", periodos: null, minimo: 50, gravedad: "media", actualizado_en: "2026-11-18", actualizado_por: null },
  { clave: "proyeccion_sobre_meta", nombre: "D", descripcion: "d", activa: true, umbral: null, periodos: null, minimo: null, gravedad: "alta", actualizado_en: "2026-11-18", actualizado_por: null },
];

/** pg entrega SUM::int como número, pero se normaliza igual (texto en BIGINT). */
const SERVICIOS = [
  { fecha_inicial: "2026-08-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: "100", inasistidas: "10", ofertadas: "100", disponibles: "0" },
  { fecha_inicial: "2026-09-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: 100, inasistidas: 30, ofertadas: 100, disponibles: 0 },
  { fecha_inicial: "2026-10-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: 100, inasistidas: 35, ofertadas: 120, disponibles: 20 },
];

const PROFESIONALES = [{ documento: "1053", nombre: "PROFESIONAL A", area_principal: "Psicosocial", asignadas: "60", inasistidas: "30" }];

/** Inasistencia sostenida y en alza con impacto material en octubre (30 % → 30 % → 40 %). */
const SERVICIOS_MATERIAL = [
  { fecha_inicial: "2026-08-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: 300, inasistidas: 90, ofertadas: 300, disponibles: 0 },
  { fecha_inicial: "2026-09-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: 300, inasistidas: 90, ofertadas: 300, disponibles: 0 },
  { fecha_inicial: "2026-10-01", area: "Psicosocial", codigo_servicio: "890", nombre_servicio: "PSICOLOGIA", asignadas: 400, inasistidas: 160, ofertadas: 400, disponibles: 0 },
];

function mockBD(opciones: { cargas?: unknown[]; servicios?: unknown[]; reglas?: unknown[] } = {}) {
  mockQuery.mockImplementation((async (sql: string) => {
    const s = plano(sql);
    if (s.includes("SELECT DISTINCT periodo")) return opciones.cargas ?? CARGAS;
    if (s.includes("FROM areas_servicio")) return [{ nombre: "Psicosocial" }, { nombre: "Salud oral" }];
    if (s.includes("FROM reglas_alerta")) return opciones.reglas ?? REGLAS;
    if (s.includes("v_citas_area_principal")) return PROFESIONALES;
    if (s.includes("FROM v_citas_area")) return opciones.servicios ?? SERVICIOS;
    return [];
  }) as never);
}

function llamada(fragmento: string) {
  const c = mockQuery.mock.calls.find(([sql]) => plano(sql).includes(fragmento));
  if (!c) throw new Error(`No se ejecutó ninguna consulta con: ${fragmento}`);
  return { sql: plano(c[0]), params: c[1] as unknown[] };
}

async function json(res: Response) {
  return { status: res.status, body: await res.json() };
}

describe("GET /api/inteligencia/alertas", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN_USER });
    mockGetCached.mockReturnValue(null);
    mockBD();
  });

  it("pide ver Inteligencia", async () => {
    await GET(req());
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "ver" });
  });

  it("sin permiso devuelve el error y no consulta", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({ error: "Prohibido" }, { status: 403 }), user: null });
    const res = await GET(req());
    expect(res.status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it.each([["granularidad=semanal"], ["granularidad=diaria&granularidad=semanal"]])(
    "ignora sin error la granularidad de enlaces anteriores (%s)",
    async (qs) => {
      const { status, body } = await json(await GET(req(qs)));
      expect(status).toBe(200);
      expect(body.periodo.clave).toBe("202610");
    }
  );

  it("evalúa las reglas sobre la serie de meses y el último mes cargado", async () => {
    const { status, body } = await json(await GET(req()));
    expect(status).toBe(200);
    expect(body).not.toHaveProperty("granularidad");
    expect(body.periodo.clave).toBe("202610");
    expect(body.siguiente.etiqueta_larga).toBe("Noviembre 2026");
    expect(body.periodos_cargados).toBe(3);
    expect(body.meta).toBe(0.1);
    expect(body.reglas.map((r: { clave: string }) => r.clave)).toEqual([
      "inasistencia_servicio",
      "disponibilidad_servicio",
      "inasistencia_profesional",
      "proyeccion_sobre_meta",
    ]);
    expect(body.reglas[0].umbral).toBe(0.2);
    expect(body.conteo).toEqual({ inasistencia_servicio: 1, disponibilidad_servicio: 1, inasistencia_profesional: 1, proyeccion_sobre_meta: 1 });
    expect(body.alertas[0].gravedad).toBe("alta");
    expect(body.alertas.map((a: { mensaje: string }) => a.mensaje)).toContain(
      "Psicosocial — PSICOLOGIA: inasistencia 30,0 % y 35,0 % en los dos últimos meses (umbral 20 %)"
    );
    const psico = body.proyeccion.areas.find((a: { id: string }) => a.id === "Psicosocial");
    expect(psico.inasistencia.direccion).toBe("sube");
    expect(body.proyeccion.servicios.map((s: { id: string }) => s.id)).toEqual(["890"]);
  });

  it("consulta con parámetros: la serie de meses y los profesionales del último mes", async () => {
    await GET(req());
    const serie = llamada("FROM v_citas_area v GROUP BY v.fecha_inicial");
    expect(serie.sql).not.toContain("granularidad");
    expect(llamada("v_citas_area_principal").params).toEqual([202610]);
  });

  it("prioridades: consolida, mide el impacto y compara con el periodo anterior", async () => {
    mockBD({ servicios: SERVICIOS_MATERIAL });
    const { body } = await json(await GET(req()));
    expect(body.impacto_minimo).toBe(50);
    expect(body.periodo_anterior).toBe("202609");
    expect(body.prioridades).toHaveLength(1);
    const [p] = body.prioridades;
    expect(p.id).toBe("inasistencia|Psicosocial");
    expect(p.titular).toMatch(/^Psicosocial: 1 servicio con inasistencia sostenida sobre 20 % — PSICOLOGIA \(40 %\), y se proyecta \d+ % para Noviembre 2026$/);
    // Inasistencia frente a la meta: 160 − 400 × 10 % = 120 (la proyección queda solo en el texto)
    expect(p.citas).toBe(120);
    expect(p.referencia).toBe("por encima de la meta del 10 %");
    // Oferta promedio: 400 ofertadas ÷ 1 profesional
    expect(p.profesionales).toBeCloseTo(p.citas / 400);
    // Septiembre (agosto y septiembre al 30 %): 90 − 300 × 10 % = 60 → de 60 a 120: Empeora
    expect(p.novedad).toBe("empeora");
    expect(p.citas_anterior).toBe(60);
    expect(llamada("v_citas_area_principal").params).toEqual([202610]);
    const profesionales = mockQuery.mock.calls.filter(([sql]) => plano(sql).includes("v_citas_area_principal")).map((c) => c[1]);
    expect(profesionales).toContainEqual([202609]);
  });

  it("las reglas personalizadas suman alertas y conteo, pero no cambian las prioridades", async () => {
    mockBD({ servicios: SERVICIOS_MATERIAL });
    const sinPropias = (await json(await GET(req()))).body;
    const PROPIA = {
      clave: "usr_psico", tipo: "personalizada", nombre: "Inasistencia por área", descripcion: "", activa: true,
      indicador: "inasistencia", nivel: "area", area: "Psicosocial", operador: "mayor", umbral: "0.0500", periodos: 1, minimo: 0,
      gravedad: "alta", creado_en: "2026-12-01", creado_por: "admin@ips.local", actualizado_en: "2026-12-01", actualizado_por: null,
    };
    mockBD({ servicios: SERVICIOS_MATERIAL, reglas: [...REGLAS, PROPIA] });
    const { body } = await json(await GET(req()));
    expect(body.reglas.map((r: { clave: string }) => r.clave)).toContain("usr_psico");
    expect(body.conteo.usr_psico).toBe(1);
    expect(body.alertas.find((a: { regla: string }) => a.regla === "usr_psico").mensaje).toBe(
      "Psicosocial: inasistencia 40,0 % en Octubre 2026, sobre el umbral de 5 %"
    );
    expect(body.total).toBe(sinPropias.total + 1);
    expect(body.prioridades).toEqual(sinPropias.prioridades);
  });

  it("sin impacto material no hay prioridades", async () => {
    const { body } = await json(await GET(req()));
    expect(body.total).toBe(4);
    expect(body.prioridades).toEqual([]);
  });

  it("con un solo mes cargado: sin proyección ni racha", async () => {
    mockBD({ cargas: [CARGAS[2]] });
    const { body } = await json(await GET(req()));
    expect(body.periodo.clave).toBe("202610");
    expect(body.periodos_cargados).toBe(1);
    expect(body.proyeccion.areas.every((a: { inasistencia: unknown }) => a.inasistencia === null)).toBe(true);
  });

  it("sin cargas responde vacío sin consultar la serie", async () => {
    mockBD({ cargas: [] });
    const { status, body } = await json(await GET(req()));
    expect(status).toBe(200);
    expect(body.periodo).toBeNull();
    expect(body.alertas).toEqual([]);
    expect(body.prioridades).toEqual([]);
    expect(body.periodo_anterior).toBeNull();
    expect(mockQuery.mock.calls.some(([sql]) => plano(sql).includes("FROM v_citas_area"))).toBe(false);
  });

  it("guarda el resultado 5 minutos y lo reutiliza", async () => {
    await GET(req());
    expect(mockSetCache).toHaveBeenCalledWith("inteligencia:alertas:ultimo", expect.objectContaining({ alertas: expect.any(Array) }), 300_000);
    const guardado = mockSetCache.mock.calls[0][1];
    jest.clearAllMocks();
    mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN_USER });
    mockGetCached.mockReturnValue(guardado);
    const { body } = await json(await GET(req()));
    expect(body.periodo.clave).toBe("202610");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("error de BD → 500 sin detalles", async () => {
    mockQuery.mockRejectedValue(new Error("connection refused"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await json(await GET(req()));
    expect(status).toBe(500);
    expect(body).toEqual({ error: "Error al consultar los datos" });
    spy.mockRestore();
  });
});

describe("GET /api/inteligencia/alertas/conteo", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN_USER });
    mockGetCached.mockReturnValue(null);
    mockBD();
  });

  it("pide ver Inteligencia y devuelve el número de prioridades del mes (no el de alertas)", async () => {
    mockBD({ servicios: SERVICIOS_MATERIAL });
    const { status, body } = await json(await GET_CONTEO());
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "ver" });
    expect(status).toBe(200);
    expect(body).toEqual({ total: 1, periodo: "202610" });
  });

  it("con alertas pero sin prioridades el total es 0", async () => {
    const { body } = await json(await GET_CONTEO());
    expect(body.total).toBe(0);
  });

  it("sin permiso → error de requirePermiso", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({ error: "No autenticado" }, { status: 401 }), user: null });
    expect((await GET_CONTEO()).status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
