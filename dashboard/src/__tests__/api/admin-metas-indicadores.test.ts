jest.mock("@/lib/db", () => ({ query: jest.fn() }));
jest.mock("@/lib/middleware-roles", () => ({ requirePermiso: jest.fn() }));

import { NextResponse } from "next/server";
import { GET, PUT } from "@/app/api/admin/metas/indicadores/route";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockRequirePermiso = requirePermiso as jest.MockedFunction<typeof requirePermiso>;
const ADMIN = { id: "1", email: "admin@ips.local", rol: "admin" as const, regional: null };
const plano = (sql: string) => sql.replace(/\s+/g, " ").trim();
const req = (body: unknown) => ({ json: async () => body }) as unknown as Request;

beforeEach(() => {
  jest.clearAllMocks();
  mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN });
  mockQuery.mockResolvedValue([]);
});

describe("/api/admin/metas/indicadores", () => {
  it("GET pide ver Metas y devuelve las metas de inasistencia por año", async () => {
    mockQuery.mockResolvedValue([{ anio: 2026, valor: "0.1000" }] as never);
    const res = await GET();
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["metas"], nivel: "ver" });
    expect(await res.json()).toEqual({ inasistencia: [{ anio: 2026, valor: 0.1 }] });
    expect(plano(mockQuery.mock.calls[0][0] as string)).toContain("WHERE indicador = 'inasistencia' ORDER BY anio");
  });

  it("PUT pide editar Metas y guarda la meta del año con quién la cambió", async () => {
    const res = await PUT(req({ anio: 2027, valor: 0.09 }));
    expect(res.status).toBe(200);
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["metas"], nivel: "editar" });
    const [sql, params] = mockQuery.mock.calls[0];
    expect(plano(sql as string)).toContain("INSERT INTO metas_indicadores (anio, indicador, valor, actualizado_por)");
    expect(plano(sql as string)).toContain("ON CONFLICT (anio, indicador) DO UPDATE SET valor = EXCLUDED.valor");
    expect(params).toEqual([2027, 0.09, "admin@ips.local"]);
  });

  it.each([
    ["año inválido", { anio: 1999, valor: 0.1 }],
    ["año no entero", { anio: 2026.5, valor: 0.1 }],
    ["meta inválida", { anio: 2026, valor: 1 }],
    ["sin cuerpo", null],
  ])("PUT rechaza %s sin escribir", async (_caso, body) => {
    expect((await PUT(req(body))).status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("sin permiso no consulta", async () => {
    const authError = NextResponse.json({ error: "Sin permisos suficientes" }, { status: 403 });
    mockRequirePermiso.mockResolvedValue({ error: authError, user: null });
    expect(await PUT(req({ anio: 2026, valor: 0.1 }))).toBe(authError);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
