jest.mock("@/lib/db", () => ({
  __esModule: true,
  default: { connect: jest.fn() },
  query: jest.fn(),
}));
jest.mock("@/lib/middleware-roles", () => ({ requirePermiso: jest.fn() }));
jest.mock("@/lib/cache", () => ({ clearCachePrefix: jest.fn(), getCached: jest.fn(), setCache: jest.fn() }));

import { NextResponse } from "next/server";
import { DELETE, GET, POST, PUT } from "@/app/api/inteligencia/reglas/route";
import pool, { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { clearCachePrefix } from "@/lib/cache";
import { describirCondicion } from "@/lib/inteligencia/reglas";

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockConnect = pool.connect as unknown as jest.Mock;
const mockRequirePermiso = requirePermiso as jest.MockedFunction<typeof requirePermiso>;
const mockClearPrefix = clearCachePrefix as jest.MockedFunction<typeof clearCachePrefix>;

const ADMIN_USER = { id: "1", email: "admin@ips.local", rol: "admin" as const, regional: null };
const client = { query: jest.fn(), release: jest.fn() };

const FILAS = [
  { clave: "proyeccion_sobre_meta", nombre: "D", descripcion: "d", activa: true, umbral: null, periodos: null, minimo: null, gravedad: "alta", actualizado_en: "2026-11-18", actualizado_por: null },
  { clave: "inasistencia_servicio", nombre: "A", descripcion: "a", activa: true, umbral: "0.2000", periodos: 2, minimo: 30, gravedad: "alta", actualizado_en: "2026-11-18", actualizado_por: "admin@ips.local" },
  { clave: "obsoleta", nombre: "X", descripcion: "x", activa: true, umbral: "0.5", periodos: null, minimo: null, gravedad: "media", actualizado_en: "2026-11-18", actualizado_por: null },
  { clave: "usr_b", tipo: "personalizada", nombre: "Personal B", descripcion: "b", activa: true, indicador: "asignacion", nivel: "area", area: null, operador: "menor", umbral: "0.8000", periodos: 1, minimo: 0, gravedad: "media", creado_en: "2026-12-02", creado_por: "admin@ips.local", actualizado_en: "2026-12-02", actualizado_por: null },
  { clave: "usr_a", tipo: "personalizada", nombre: "Personal A", descripcion: "a", activa: true, indicador: "disponibilidad", nivel: "servicio", area: "Salud oral", operador: "mayor", umbral: "0.2000", periodos: 2, minimo: 30, gravedad: "alta", creado_en: "2026-12-01", creado_por: "admin@ips.local", actualizado_en: "2026-12-01", actualizado_por: null },
  // Incoherente (indicador desconocido): se ignora
  { clave: "usr_mala", tipo: "personalizada", nombre: "Mala", descripcion: "m", activa: true, indicador: "otro", nivel: "area", area: null, operador: "mayor", umbral: "0.2", periodos: 1, minimo: 0, gravedad: "alta", creado_en: "2026-12-01", creado_por: null, actualizado_en: "2026-12-01", actualizado_por: null },
];

const reqPut = (body: unknown) => ({ json: async () => body }) as unknown as Request;
const CAMBIO = { clave: "inasistencia_servicio", activa: false, umbral: 0.25, periodos: 3, minimo: 40 };

const sentencias = () => client.query.mock.calls.map(([sql]) => String(sql).trim().split(/\s+/)[0]);

beforeEach(() => {
  jest.clearAllMocks();
  mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN_USER });
  mockQuery.mockResolvedValue(FILAS as never);
  mockConnect.mockResolvedValue(client);
  client.query.mockResolvedValue({ rowCount: 1 });
});

describe("GET /api/inteligencia/reglas", () => {
  it("pide ver Inteligencia y devuelve las del sistema en el orden del catálogo y luego las personalizadas por creación", async () => {
    const res = await GET();
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "ver" });
    const body = await res.json();
    expect(body.reglas.map((r: { clave: string }) => r.clave)).toEqual(["inasistencia_servicio", "proyeccion_sobre_meta", "usr_a", "usr_b"]);
    expect(body.reglas[0]).toMatchObject({ tipo: "sistema", umbral: 0.2 });
    expect(body.reglas[2]).toMatchObject({ tipo: "personalizada", indicador: "disponibilidad", area: "Salud oral", umbral: 0.2 });
  });

  it("sin permiso → error", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({}, { status: 403 }), user: null });
    expect((await GET()).status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("PUT /api/inteligencia/reglas", () => {
  it("pide editar Inteligencia", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({}, { status: 403 }), user: null });
    const res = await PUT(reqPut({ reglas: [CAMBIO] }));
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "editar" });
    expect(res.status).toBe(403);
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it("valida antes de escribir → 400", async () => {
    const res = await PUT(reqPut({ reglas: [{ ...CAMBIO, umbral: 2 }] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Fila 1: el umbral debe estar entre 0 % y 100 %");
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it("cuerpo no JSON → 400", async () => {
    const res = await PUT({ json: async () => { throw new Error("x"); } } as unknown as Request);
    expect(res.status).toBe(400);
  });

  it("actualiza en una transacción, registra quién y limpia el caché de alertas", async () => {
    const res = await PUT(reqPut({ reglas: [CAMBIO, { clave: "proyeccion_sobre_meta", activa: true, umbral: null }] }));
    expect(res.status).toBe(200);
    expect(sentencias()).toEqual(["BEGIN", "UPDATE", "UPDATE", "COMMIT"]);
    const [sql, params] = client.query.mock.calls[1];
    expect(String(sql)).toContain("actualizado_en = NOW()");
    expect(params).toEqual(["inasistencia_servicio", false, 0.25, 3, 40, "admin@ips.local"]);
    expect(client.query.mock.calls[2][1]).toEqual(["proyeccion_sobre_meta", true, null, null, null, "admin@ips.local"]);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(mockClearPrefix).toHaveBeenCalledWith("inteligencia:alertas:");
    const body = await res.json();
    expect(body.actualizadas).toBe(2);
    expect(body.reglas).toHaveLength(4);
  });

  it("una regla que no existe en la tabla revierte todo → 409", async () => {
    client.query.mockImplementation(async (sql: string, params?: unknown[]) =>
      String(sql).startsWith("UPDATE") && params?.[0] === "proyeccion_sobre_meta" ? { rowCount: 0 } : { rowCount: 1 }
    );
    const res = await PUT(reqPut({ reglas: [CAMBIO, { clave: "proyeccion_sobre_meta", activa: true, umbral: null }] }));
    expect(res.status).toBe(409);
    expect(sentencias()).toEqual(["BEGIN", "UPDATE", "UPDATE", "ROLLBACK"]);
    expect(mockClearPrefix).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("error de BD → ROLLBACK, libera la conexión y 500", async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (String(sql).startsWith("UPDATE")) throw new Error("fallo");
      return { rowCount: 1 };
    });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await PUT(reqPut({ reglas: [CAMBIO] }));
    expect(res.status).toBe(500);
    expect(sentencias()).toEqual(["BEGIN", "UPDATE", "ROLLBACK"]);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(mockClearPrefix).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("PUT de una regla personalizada", () => {
  it("actualiza solo la personalizada conocida y regenera su descripción", async () => {
    const res = await PUT(reqPut({ reglas: [{ clave: "usr_a", activa: false, umbral: 0.3, periodos: 3, minimo: 10 }] }));
    expect(res.status).toBe(200);
    const [sql, params] = client.query.mock.calls[1];
    expect(plano(String(sql))).toContain("WHERE clave = $1 AND tipo = 'personalizada'");
    expect(plano(String(sql))).toContain("descripcion = $7");
    expect(params.slice(0, 6)).toEqual(["usr_a", false, 0.3, 3, 10, "admin@ips.local"]);
    expect(params[6]).toBe(
      "Disponibilidad mayor que 30 % por servicio en Salud oral, 3 meses seguidos, con un mínimo de 10 citas ofertadas en cada mes."
    );
  });

  it("una personalizada que no está en la tabla → 400", async () => {
    const res = await PUT(reqPut({ reglas: [{ clave: "usr_zzz", activa: true, umbral: 0.3, periodos: 1, minimo: 1 }] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Fila 1: la regla no existe");
    expect(mockConnect).not.toHaveBeenCalled();
  });
});

const plano = (sql: string) => sql.replace(/\s+/g, " ").trim();
const AREAS = [{ nombre: "Medicina general" }, { nombre: "Salud oral" }];

/** Áreas y reglas para las lecturas; la escritura devuelve `escritas` o lanza `fallo`. */
function responder(escritas: unknown[] = [{ clave: "ok" }], fallo?: Error) {
  mockQuery.mockImplementation((async (sql: string) => {
    const s = plano(sql);
    if (s.includes("FROM areas_servicio")) return AREAS;
    if (s.startsWith("SELECT") && s.includes("FROM reglas_alerta")) return FILAS;
    if (fallo) throw fallo;
    return escritas;
  }) as never);
}
const escritura = () => mockQuery.mock.calls.map(([sql, params]) => [plano(sql as string), params] as const).find(([s]) => !s.startsWith("SELECT"));

const NUEVA = {
  nombre: " Higiene ociosa ",
  indicador: "disponibilidad",
  nivel: "servicio",
  area: "Salud oral",
  operador: "mayor",
  umbral: 0.2,
  periodos: 2,
  minimo: 30,
  gravedad: "media",
};

const errorPg = (code: string) => Object.assign(new Error(code), { code });

describe("POST /api/inteligencia/reglas", () => {
  beforeEach(() => responder());

  it("pide editar Inteligencia y sin permiso no consulta", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({}, { status: 403 }), user: null });
    const res = await POST(reqPut(NUEVA));
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "editar" });
    expect(res.status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("crea la personalizada con clave generada, quién la creó y limpia el caché", async () => {
    const res = await POST(reqPut(NUEVA));
    expect(res.status).toBe(201);
    const [sql, params] = escritura()!;
    expect(sql).toMatch(/^INSERT INTO reglas_alerta/);
    expect(sql).toContain("'personalizada'");
    const [clave, ...resto] = params as unknown[];
    expect(clave).toMatch(/^usr_[0-9a-f]{32}$/);
    expect(String(clave).length).toBeLessThanOrEqual(40);
    expect(resto).toEqual([
      "Higiene ociosa",
      describirCondicion({ indicador: "disponibilidad", nivel: "servicio", area: "Salud oral", operador: "mayor", umbral: 0.2, periodos: 2, minimo: 30 }),
      true,
      "disponibilidad",
      "servicio",
      "Salud oral",
      "mayor",
      0.2,
      2,
      30,
      "media",
      "admin@ips.local",
    ]);
    expect(mockClearPrefix).toHaveBeenCalledWith("inteligencia:alertas:");
    const body = await res.json();
    expect(body.clave).toBe(clave);
    expect(body.reglas.length).toBeGreaterThan(0);
  });

  it("valida antes de escribir → 400", async () => {
    const res = await POST(reqPut({ ...NUEVA, nivel: "profesional", periodos: 1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Por profesional solo se evalúa la inasistencia");
    expect(escritura()).toBeUndefined();
    expect(mockClearPrefix).not.toHaveBeenCalled();
  });

  it("el área debe existir en areas_servicio → 400", async () => {
    const res = await POST(reqPut({ ...NUEVA, area: "Cardiología" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("El área no existe");
    expect(escritura()).toBeUndefined();
  });

  it("cuerpo no JSON → 400", async () => {
    const res = await POST({ json: async () => { throw new Error("x"); } } as unknown as Request);
    expect(res.status).toBe(400);
  });

  it("nombre repetido (sin distinguir mayúsculas) → 409", async () => {
    const res = await POST(reqPut({ ...NUEVA, nombre: "personal A" }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Ya existe una regla llamada «personal A»");
    expect(escritura()).toBeUndefined();
  });

  it("carrera con otro alta del mismo nombre (índice único) → 409", async () => {
    responder([], errorPg("23505"));
    const res = await POST(reqPut(NUEVA));
    expect(res.status).toBe(409);
    expect(mockClearPrefix).not.toHaveBeenCalled();
  });

  it("el área se eliminó mientras tanto (llave foránea) → 409", async () => {
    responder([], errorPg("23503"));
    const res = await POST(reqPut(NUEVA));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("El área cambió mientras tanto; recargue e intente de nuevo");
  });

  it("error de BD → 500", async () => {
    responder([], new Error("fallo"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    expect((await POST(reqPut(NUEVA))).status).toBe(500);
    spy.mockRestore();
  });
});

describe("DELETE /api/inteligencia/reglas", () => {
  const reqDelete = (clave?: string) =>
    ({ url: `http://x/api/inteligencia/reglas${clave === undefined ? "" : `?clave=${encodeURIComponent(clave)}`}` }) as unknown as Request;

  beforeEach(() => responder([{ clave: "usr_a" }]));

  it("pide editar Inteligencia y sin permiso no consulta", async () => {
    mockRequirePermiso.mockResolvedValue({ error: NextResponse.json({}, { status: 403 }), user: null });
    const res = await DELETE(reqDelete("usr_a"));
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["inteligencia"], nivel: "editar" });
    expect(res.status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("elimina solo personalizadas y limpia el caché", async () => {
    const res = await DELETE(reqDelete("usr_a"));
    expect(res.status).toBe(200);
    const [sql, params] = escritura()!;
    expect(sql).toContain("DELETE FROM reglas_alerta WHERE clave = $1 AND tipo = 'personalizada'");
    expect(params).toEqual(["usr_a"]);
    expect(mockClearPrefix).toHaveBeenCalledWith("inteligencia:alertas:");
    expect((await res.json()).reglas).toBeDefined();
  });

  it("una regla del sistema no se elimina → 400", async () => {
    const res = await DELETE(reqDelete("inasistencia_servicio"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Las reglas del sistema no se pueden eliminar; puede desactivarlas");
    expect(escritura()).toBeUndefined();
    expect(mockClearPrefix).not.toHaveBeenCalled();
  });

  it("sin clave → 400", async () => {
    expect((await DELETE(reqDelete())).status).toBe(400);
    expect(escritura()).toBeUndefined();
  });

  it("una regla que no existe → 404", async () => {
    responder([]);
    const res = await DELETE(reqDelete("usr_x"));
    expect(res.status).toBe(404);
    expect(mockClearPrefix).not.toHaveBeenCalled();
  });
});
