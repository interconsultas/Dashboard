/**
 * Lectura de reglas y evaluación de alertas contra la BD, con caché de 5
 * minutos. Lo usan GET /api/inteligencia/alertas y
 * /alertas/conteo; PUT, POST y DELETE /api/inteligencia/reglas invalidan el caché.
 */
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getCached, setCache } from "@/lib/cache";
import { SQL_CARGAS } from "@/lib/productividad/sql";
import { cargasOrdenadas, type CargaBD } from "@/lib/productividad/construir";
import { metaInasistenciaDe } from "@/lib/metas/consultas";
import { claveCarga, type RangoCarga } from "@/lib/productividad/periodos";
import {
  evaluarAlertas,
  type EntradaAlertas,
  type FilaProfesionalPeriodo,
  type FilaServicioPeriodo,
  type ResultadoAlertas,
} from "./alertas";
import { IMPACTO_MINIMO, candidatosPrioridad, ofertaPromedioPorProfesional, priorizar, type Candidato } from "./prioridades";
import { MIN_PERIODOS_PROYECCION } from "./proyeccion";
import { CLAVES_REGLAS, filaAPersonalizada, filaARegla, type ReglaAlerta, type ReglaPersonalizada } from "./reglas";
import type { RespuestaAlertas } from "./tipos";

export type { RespuestaAlertas };
import { SQL_AREAS, SQL_PROFESIONALES_ALERTA, SQL_REGLAS, SQL_SERIE_SERVICIOS } from "./sql";

export const PREFIJO_CACHE_ALERTAS = "inteligencia:alertas:";
const CACHE_TTL_MS = 300_000;

const num = (v: unknown) => Number(v ?? 0);

/**
 * Reglas del sistema en el orden del catálogo y luego las personalizadas por
 * fecha de creación. Se ignoran las filas del sistema con claves desconocidas
 * y las personalizadas incoherentes.
 */
export async function leerReglas(ejecutar: typeof query = query): Promise<ReglaAlerta[]> {
  const filas = await ejecutar<Record<string, unknown>>(SQL_REGLAS);
  const sistema = new Map(filas.filter((f) => f.tipo !== "personalizada").map((f) => [String(f.clave), f]));
  const personalizadas = filas
    .filter((f) => f.tipo === "personalizada")
    .map(filaAPersonalizada)
    .filter((r): r is ReglaPersonalizada => r !== null)
    .sort((a, b) => (a.creado_en ?? "").localeCompare(b.creado_en ?? "") || a.nombre.localeCompare(b.nombre, "es"));
  return [...CLAVES_REGLAS.filter((c) => sistema.has(c)).map((c) => filaARegla(sistema.get(c)!)), ...personalizadas];
}

/** Candidatos a prioridad de una evaluación (la oferta promedio es la del periodo evaluado). */
function candidatosDe(e: EntradaAlertas, r: ResultadoAlertas, ultima: RangoCarga): Candidato[] {
  const ofertadas = e.servicios.filter((f) => f.fecha_inicial === ultima.fecha_inicial).reduce((s, f) => s + f.ofertadas, 0);
  return candidatosPrioridad({
    periodo: claveCarga(ultima),
    alertas: r.alertas,
    proyeccionAreas: r.proyeccion.areas,
    siguiente: r.siguiente,
    ofertaPorProfesional: ofertaPromedioPorProfesional(ofertadas, e.profesionales.length),
    meta: e.meta,
  });
}

const aServicio = (f: FilaServicioPeriodo): FilaServicioPeriodo => ({
  ...f,
  codigo_servicio: String(f.codigo_servicio),
  asignadas: num(f.asignadas),
  inasistidas: num(f.inasistidas),
  ofertadas: num(f.ofertadas),
  disponibles: num(f.disponibles),
});

const aProfesional = (p: FilaProfesionalPeriodo): FilaProfesionalPeriodo => ({
  ...p,
  documento: String(p.documento),
  asignadas: num(p.asignadas),
  inasistidas: num(p.inasistidas),
});

/** Alertas del último mes cargado y proyección del mes siguiente. */
export async function obtenerAlertas(): Promise<RespuestaAlertas> {
  const clave = `${PREFIJO_CACHE_ALERTAS}ultimo`;
  const cached = getCached<RespuestaAlertas>(clave);
  if (cached) return cached;

  const todas = (await query<CargaBD>(SQL_CARGAS)).map((c) => ({ ...c, periodo: Number(c.periodo) }));
  const cargas = cargasOrdenadas(todas);
  const ultima = cargas[cargas.length - 1];
  const anterior = cargas.length > 1 ? cargas[cargas.length - 2] : null;
  const profesionalesDe = (c: RangoCarga | null | undefined) =>
    c ? query<FilaProfesionalPeriodo>(SQL_PROFESIONALES_ALERTA, [c.periodo]) : Promise.resolve([]);

  const [areasR, reglas, serviciosR, profesionalesR, profesionalesAnteriorR, metaVigente] = await Promise.all([
    query<{ nombre: string }>(SQL_AREAS),
    leerReglas(),
    ultima ? query<FilaServicioPeriodo>(SQL_SERIE_SERVICIOS) : Promise.resolve([]),
    profesionalesDe(ultima),
    profesionalesDe(anterior),
    // Meta del año del último periodo cargado (lib/metas)
    metaInasistenciaDe(ultima?.periodo ?? null),
  ]);

  const entrada: EntradaAlertas = {
    cargas,
    areas: areasR.map((r) => r.nombre),
    servicios: serviciosR.map(aServicio),
    profesionales: profesionalesR.map(aProfesional),
    reglas,
    meta: metaVigente.valor,
  };
  const resultado = evaluarAlertas(entrada);

  // Misma evaluación sobre el periodo anterior, para marcar Nuevo / Empeora / Persiste.
  let candidatosAnteriores: Candidato[] | null = null;
  if (anterior) {
    const entradaAnterior: EntradaAlertas = {
      ...entrada,
      cargas: cargas.slice(0, -1),
      servicios: entrada.servicios.filter((f) => f.fecha_inicial !== ultima.fecha_inicial),
      profesionales: profesionalesAnteriorR.map(aProfesional),
    };
    candidatosAnteriores = candidatosDe(entradaAnterior, evaluarAlertas(entradaAnterior), anterior);
  }
  const prioridades = ultima ? priorizar(candidatosDe(entrada, resultado, ultima), candidatosAnteriores) : [];

  const respuesta: RespuestaAlertas = {
    ...resultado,
    meta: metaVigente.valor,
    periodos_cargados: cargas.length,
    min_periodos_proyeccion: MIN_PERIODOS_PROYECCION,
    reglas,
    prioridades,
    periodo_anterior: anterior ? claveCarga(anterior) : null,
    impacto_minimo: IMPACTO_MINIMO,
  };
  setCache(clave, respuesta, CACHE_TTL_MS);
  return respuesta;
}

/** Respuesta de error de consulta (503 reintentable si las vistas se están actualizando). */
export function errorConsulta(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error("[inteligencia/alertas] Query failed:", msg);
  if (/timeout|lock|concurrent|materialized/i.test(msg)) {
    return NextResponse.json(
      { error: "Los datos se están actualizando, reintente en unos segundos", retryable: true },
      { status: 503, headers: { "Retry-After": "5" } }
    );
  }
  return NextResponse.json({ error: "Error al consultar los datos" }, { status: 500 });
}
