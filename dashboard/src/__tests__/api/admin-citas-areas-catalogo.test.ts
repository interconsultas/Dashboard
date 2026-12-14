jest.mock("@/lib/db", () => ({ query: jest.fn() }));
jest.mock("@/lib/middleware-roles", () => ({ requirePermiso: jest.fn() }));

import { NextResponse } from "next/server";
import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/admin/citas/areas/catalogo/route";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { validarNombreArea } from "@/lib/citas/areas";

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockRequirePermiso = requirePermiso as jest.MockedFunction<typeof requirePermiso>;

const ADMIN_USER = { id: "1", email: "admin@ips.local", rol: "admin" as const, regional: null };
const CATALOGO = [
  { nombre: "Medicina general", orden: 1, protegida: false, servicios: 36, color: "#2A5299" },
  { nombre: "Salud oral", orden: 2, protegida: false, servicios: 0, color: "#7DB33F" },
  { nombre: "Sin clasificar", orden: 999, protegida: true, servicios: 0, color: null },
];

const plano = (sql: string) => sql.replace(/\s+/g, " ").trim();
const req = (body: unknown) => ({ json: async () => body }) as unknown as Request;
const reqDelete = (nombre: string) =>
  ({ url: `http://x/api/admin/citas/areas/catalogo?nombre=${encodeURIComponent(nombre)}` }) as unknown as Request;

/** Catálogo para las lecturas; las escrituras devuelven `escritas` filas. */
function responder(escritas: unknown[] = [{ nombre: "ok" }]) {
  mockQuery.mockImplementation((async (sql: string) => {
    const s = plano(sql);
    if (s.startsWith("SELECT a.nombre, a.orden, a.protegida")) return CATALOGO;
    return escritas;
  }) as never);
}
const escritura = () => mockQuery.mock.calls.map(([sql, params]) => [plano(sql as string), params]).find(([s]) => !(s as string).startsWith("SELECT"));

beforeEach(() => {
  jest.clearAllMocks();
  mockRequirePermiso.mockResolvedValue({ error: null, user: ADMIN_USER });
  responder();
});

describe("validarNombreArea", () => {
  it("recorta espacios y acepta hasta 50 caracteres", () => {
    expect(validarNombreArea("  Salud mental ")).toEqual({ nombre: "Salud mental" });
    expect(validarNombreArea("x".repeat(50))).toEqual({ nombre: "x".repeat(50) });
  });

  it.each([
    ["vacío", "   "],
    ["demasiado largo", "x".repeat(51)],
    ["no es texto", 7],
    ["con saltos de línea", "Salud\nmental"],
  ])("rechaza un nombre %s", (_caso, valor) => {
    expect(validarNombreArea(valor)).toHaveProperty("error");
  });
});

describe("/api/admin/citas/areas/catalogo", () => {
  it("GET pide ver Citas; escribir pide editar Citas", async () => {
    await GET();
    expect(mockRequirePermiso).toHaveBeenLastCalledWith({ secciones: ["citas"], nivel: "ver" });
    await POST(req({ nombre: "Salud mental" }));
    expect(mockRequirePermiso).toHaveBeenLastCalledWith({ secciones: ["citas"], nivel: "editar" });
  });

  it("sin permiso no consulta la base de datos", async () => {
    const authError = NextResponse.json({ error: "Sin permisos suficientes" }, { status: 403 });
    mockRequirePermiso.mockResolvedValue({ error: authError, user: null });
    expect(await DELETE(reqDelete("Salud oral"))).toBe(authError);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("GET devuelve las áreas en orden con su cantidad de servicios", async () => {
    const body = await (await GET()).json();
    expect(body).toEqual({ areas: CATALOGO });
    expect(plano(mockQuery.mock.calls[0][0] as string)).toContain("ORDER BY a.orden, a.nombre");
  });

  describe("POST (crear)", () => {
    it("crea el área al final de las no protegidas", async () => {
      const res = await POST(req({ nombre: " Salud mental " }));
      expect(res.status).toBe(201);
      const [sql, params] = escritura()!;
      expect(sql).toContain("INSERT INTO areas_servicio (nombre, orden, color)");
      expect(sql).toContain("MAX(orden) FILTER (WHERE NOT protegida)");
      // Postgres deduce varchar en la columna y text en lower(): sin el tipo
      // explícito rechaza la sentencia ("inconsistent types deduced for parameter $1")
      expect(sql).toContain("SELECT $1::varchar,");
      expect(sql).toContain("lower(nombre) = lower($1::varchar)");
      // Recibe el primer color libre de la paleta
      expect(params).toEqual(["Salud mental", "#D9669B"]);
    });

    it("rechaza un nombre que ya existe sin importar mayúsculas", async () => {
      const res = await POST(req({ nombre: "salud ORAL" }));
      expect(res.status).toBe(409);
      expect(escritura()).toBeUndefined();
    });

    it("rechaza un nombre inválido", async () => {
      expect((await POST(req({ nombre: "" }))).status).toBe(400);
    });
  });

  describe("PATCH (renombrar)", () => {
    it("renombra un área; sus servicios la siguen por la llave foránea", async () => {
      const res = await PATCH(req({ nombre: "Salud oral", nuevoNombre: "Odontología" }));
      expect(res.status).toBe(200);
      const [sql, params] = escritura()!;
      expect(sql).toContain("UPDATE areas_servicio SET nombre = $2::varchar WHERE nombre = $1::varchar AND NOT protegida");
      expect(sql).toContain("lower(o.nombre) = lower($2::varchar) AND o.nombre <> $1::varchar");
      expect(params).toEqual(["Salud oral", "Odontología"]);
    });

    it("permite cambiar solo mayúsculas del mismo nombre", async () => {
      expect((await PATCH(req({ nombre: "Salud oral", nuevoNombre: "Salud Oral" }))).status).toBe(200);
    });

    it.each([
      ["un área que no existe", { nombre: "Cardiología", nuevoNombre: "X" }, 404],
      ["el área protegida", { nombre: "Sin clasificar", nuevoNombre: "X" }, 409],
      ["un nombre de otra área", { nombre: "Salud oral", nuevoNombre: "medicina general" }, 409],
      ["un nombre inválido", { nombre: "Salud oral", nuevoNombre: " " }, 400],
    ])("rechaza %s", async (_caso, body, status) => {
      expect((await PATCH(req(body))).status).toBe(status);
      expect(escritura()).toBeUndefined();
    });
  });

  describe("PATCH (color)", () => {
    it("cambia el color a uno libre de la paleta", async () => {
      const res = await PATCH(req({ nombre: "Salud oral", color: "#8090FD" }));
      expect(res.status).toBe(200);
      const [sql, params] = escritura()!;
      expect(sql).toContain("UPDATE areas_servicio SET color = $2 WHERE nombre = $1 AND NOT protegida");
      expect(params).toEqual(["Salud oral", "#8090FD"]);
    });

    it.each([
      ["un color fuera de la paleta", { nombre: "Salud oral", color: "#123456" }, 400],
      ["el color de otra área", { nombre: "Salud oral", color: "#2A5299" }, 409],
      ["cambiar el color de la protegida", { nombre: "Sin clasificar", color: "#8090FD" }, 409],
      ["un cambio sin nombre ni color", { nombre: "Salud oral" }, 400],
    ])("rechaza %s", async (_caso, body, status) => {
      expect((await PATCH(req(body))).status).toBe(status);
      expect(escritura()).toBeUndefined();
    });
  });

  describe("PUT (reordenar)", () => {
    it("guarda el orden de todas las áreas no protegidas en una sola sentencia", async () => {
      const res = await PUT(req({ orden: ["Salud oral", "Medicina general"] }));
      expect(res.status).toBe(200);
      const [sql, params] = escritura()!;
      expect(sql).toMatch(/^UPDATE areas_servicio a SET orden = v\.orden FROM \(VALUES/);
      expect(params).toEqual(["Salud oral", 1, "Medicina general", 2]);
    });

    it.each([
      ["si falta un área", ["Salud oral"]],
      ["si incluye la protegida", ["Salud oral", "Medicina general", "Sin clasificar"]],
      ["si repite un área", ["Salud oral", "Salud oral"]],
      ["si no es una lista", "Salud oral"],
    ])("rechaza el orden %s", async (_caso, orden) => {
      expect((await PUT(req({ orden }))).status).toBe(400);
      expect(escritura()).toBeUndefined();
    });
  });

  describe("DELETE (eliminar)", () => {
    it("elimina un área sin servicios", async () => {
      expect((await DELETE(reqDelete("Salud oral"))).status).toBe(200);
      const [sql, params] = escritura()!;
      expect(sql).toContain("DELETE FROM areas_servicio WHERE nombre = $1 AND NOT protegida");
      expect(sql).toContain("NOT EXISTS (SELECT 1 FROM servicios_citas s WHERE s.area = $1)");
      expect(params).toEqual(["Salud oral"]);
    });

    it("rechaza eliminar un área con servicios e indica cuántos reasignar", async () => {
      const res = await DELETE(reqDelete("Medicina general"));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toMatch(/36 servicios/);
      expect(escritura()).toBeUndefined();
    });

    it("rechaza eliminar el área protegida o una que no existe", async () => {
      expect((await DELETE(reqDelete("Sin clasificar"))).status).toBe(409);
      expect((await DELETE(reqDelete("Cardiología"))).status).toBe(404);
    });

    it("si la base no elimina (otro cambio en paralelo) responde conflicto", async () => {
      responder([]);
      expect((await DELETE(reqDelete("Salud oral"))).status).toBe(409);
    });

    it("rechaza eliminar un área que usa una regla de alerta personalizada (llave foránea)", async () => {
      mockQuery.mockImplementation((async (sql: string) => {
        if (plano(sql).startsWith("SELECT a.nombre, a.orden, a.protegida")) return CATALOGO;
        throw Object.assign(new Error("violates foreign key constraint"), { code: "23503" });
      }) as never);
      const res = await DELETE(reqDelete("Salud oral"));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(
        "«Salud oral» la usa una regla de alerta personalizada; cámbiela o elimínela en Inteligencia › Alertas antes de eliminar el área"
      );
    });
  });
});
