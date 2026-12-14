jest.mock("@/lib/db", () => ({ query: jest.fn() }));
jest.mock("@/lib/middleware-roles", () => ({ requirePermiso: jest.fn() }));
jest.mock("@/lib/cache", () => ({ getCached: jest.fn(() => null), setCache: jest.fn() }));

import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { GET as excel } from "@/app/api/informes/excel/route";
import { GET as datos } from "@/app/api/informes/datos/route";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockRequirePermiso = requirePermiso as jest.MockedFunction<typeof requirePermiso>;

const USUARIO = { id: "3", email: "coord@ips.local", rol: "coordinador" as const, regional: "Norte" };
const plano = (sql: string) => sql.replace(/\s+/g, " ");

const CARGAS = [
  { periodo: 202609, fecha_inicial: "2026-09-01", fecha_final: "2026-09-30" },
  { periodo: 202610, fecha_inicial: "2026-10-01", fecha_final: "2026-10-31" },
  { periodo: 202611, fecha_inicial: "2026-11-01", fecha_final: "2026-11-15" },
];
const SERVICIOS = [
  { codigo: "50110", nombre: "CONSULTA PRESENCIAL", area: "Medicina general" },
  { codigo: "7000026", nombre: "CONSULTA VIRTUAL", area: "Medicina general" },
  { codigo: "50114", nombre: "CONSULTA NO PROGRAMADA", area: "Medicina general" },
];
const METRICAS = { creadas: 0, bloqueadas: 0, confirmadas: 0, confirmadas_sin_atencion: 0, canceladas: 0, pendientes_por_asistir: 0 };
/** pg puede devolver el periodo y las sumas como texto: se normalizan. */
const FILAS = [
  { periodo: "202610", codigo_servicio: "50110", documento: "1053", nombre: "PROFESIONAL A", ...METRICAS, ofertadas: "120", asignadas: "100", inasistidas: "10", disponibles: "20" },
  { periodo: 202610, codigo_servicio: "50114", documento: "1053", nombre: "PROFESIONAL A", ...METRICAS, ofertadas: 60, asignadas: 50, inasistidas: 10, disponibles: 10 },
];

function mockBD() {
  mockQuery.mockImplementation((async (sql: string) => {
    const s = plano(sql);
    if (s.includes("FROM metas_indicadores")) return [{ anio: 2026, valor: "0.0800" }];
    if (s.includes("SELECT DISTINCT periodo")) return CARGAS;
    if (s.includes("FROM servicios_citas")) return SERVICIOS;
    if (s.includes("FROM v_citas_area")) return FILAS;
    return [];
  }) as never);
}

function llamada(fragmento: string) {
  const c = mockQuery.mock.calls.find(([sql]) => plano(sql).includes(fragmento));
  if (!c) throw new Error(`No se ejecutó ninguna consulta con: ${fragmento}`);
  return { sql: plano(c[0]), params: c[1] as unknown[] };
}

const QS = "tipo=comparacion&desde=202609&hasta=202611&grupo=Programadas:50110,7000026&grupo=No+programadas:50114";
const req = (ruta: string, qs: string) => ({ url: `http://localhost/api/informes/${ruta}?${qs}` }) as Request;

describe("informe de comparación de servicios (/api/informes/excel y /datos)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequirePermiso.mockResolvedValue({ error: null, user: USUARIO });
    mockBD();
  });

  it("pide ver Productividad, como los demás informes", async () => {
    const authError = NextResponse.json({ error: "Sin permisos suficientes" }, { status: 403 });
    mockRequirePermiso.mockResolvedValue({ error: authError, user: null });
    expect(await excel(req("excel", QS))).toBe(authError);
    expect(mockRequirePermiso).toHaveBeenCalledWith({ secciones: ["productividad"], nivel: "ver" });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("consulta solo los servicios y el rango pedidos, con parámetros", async () => {
    const res = await datos(req("datos", QS));
    expect(res.status).toBe(200);
    const { sql, params } = llamada("FROM v_citas_area");
    expect(sql).toContain("v.codigo_servicio = ANY($1::text[])");
    expect(sql).toContain("v.periodo BETWEEN $2 AND $3");
    expect(sql).toContain("GROUP BY v.periodo, v.codigo_servicio, v.documento");
    expect(sql).not.toContain("50110");
    expect(params).toEqual([["50110", "7000026", "50114"], 202609, 202611]);
    expect(llamada("FROM servicios_citas").params).toEqual([["50110", "7000026", "50114"]]);
  });

  it("datos: modelo y gráfica del PDF, con las sumas normalizadas a número", async () => {
    const res = await datos(req("datos", QS));
    const { modelo, graficas } = await res.json();
    expect(modelo.tipo).toBe("comparacion");
    expect(modelo.meta_inasistencia).toBe(0.08);
    expect(modelo.kpis.find((k: { clave: string }) => k.clave === "g1_asignadas").valor).toBe(100);
    // Las gráficas del PDF llevan la meta del año (para sus líneas) y sumas numéricas
    expect(graficas).toMatchObject({
      tipo: "comparacion",
      meta: 0.08,
      etiquetas: ["Sep 2026", "Oct 2026", "Nov 2026"],
      parciales: [false, false, true],
      grupos: [
        { nombre: "Programadas", asignadas: [0, 100, 0], total: { asignadas: 100 } },
        { nombre: "No programadas", asignadas: [0, 50, 0], total: { asignadas: 50 } },
      ],
    });
    expect(graficas.servicios.map((x: { asignadas: unknown }) => typeof x.asignadas)).not.toContain("string");
    expect(graficas.profesionales.length).toBeGreaterThan(0);
  });

  it("excel: una hoja por tabla y nombre con el rango", async () => {
    const res = await excel(req("excel", QS));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="Comparacion_servicios_Septiembre_2026_Noviembre_2026.xlsx"');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Resumen", "Resumen por grupo", "Mes a mes", "Detalle por servicio", "Por profesional"]);
  });

  it.each([
    ["tipo=comparacion&hasta=202611&grupo=A:1&grupo=B:2", "Elija el mes inicial (desde) con el formato AAAAMM"],
    ["tipo=comparacion&desde=202611&hasta=202609&grupo=A:1&grupo=B:2", "El mes inicial no puede ser posterior al mes final"],
    ["tipo=comparacion&desde=202609&hasta=202611&grupo=A:1", "Compare entre 2 y 4 grupos de servicios"],
    ["tipo=comparacion&desde=202609&hasta=202611&grupo=A:1&grupo=B:1", "El servicio 1 está en más de un grupo"],
    ["tipo=comparacion&desde=202608&hasta=202611&grupo=A:50110&grupo=B:50114", "El mes inicial (desde) no está entre los periodos cargados"],
    ["tipo=comparacion&desde=202609&hasta=202611&grupo=A:50110&grupo=B:999", "El servicio 999 no está en el catálogo de servicios"],
  ])("400 con un mensaje claro (%s)", async (qs, error) => {
    const res = await excel(req("excel", qs));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(mockQuery.mock.calls.some(([sql]) => sql.includes("v_citas_area"))).toBe(false);
  });

  it("responde 500 si la consulta falla", async () => {
    mockQuery.mockRejectedValue(new Error("boom"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await datos(req("datos", QS));
    expect(res.status).toBe(500);
  });
});
