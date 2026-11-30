/**
 * Filtros del tablero de productividad. Viven en la query string de la URL
 * para que una vista filtrada se pueda compartir y el botón Atrás funcione.
 */
import { esClavePeriodo, GRANULARIDADES, type Granularidad } from "./periodos";

export interface FiltrosProductividad {
  granularidad: Granularidad;
  /** Clave del periodo (YYYYMM o fecha inicial ISO); null = la carga más reciente. */
  periodo: string | null;
  /** Áreas elegidas; vacía = todas. */
  areas: string[];
  /** codigo_servicio elegidos; vacía = todos. */
  servicios: string[];
  /** Documentos (cédulas) de los profesionales elegidos; vacía = todos. */
  profesionales: string[];
}

export const FILTROS_VACIOS: FiltrosProductividad = {
  granularidad: "mensual",
  periodo: null,
  areas: [],
  servicios: [],
  profesionales: [],
};

export interface OpcionServicio {
  codigo: string;
  nombre: string;
  area: string;
}

/** Parámetros de un solo valor; área, servicio y profesional se repiten (`area=A&area=B`). */
const PARAMETROS_UNICOS = ["granularidad", "periodo"] as const;
/** Tope de valores por filtro múltiple en la API. */
export const MAX_VALORES_FILTRO = 500;

const RE_SERVICIO = /^[A-Za-z0-9._-]{1,20}$/;
const RE_DOCUMENTO = /^\d{1,15}$/;

function texto(params: URLSearchParams, clave: string): string | null {
  const v = params.get(clave)?.trim();
  return v ? v : null;
}

/** Valores no vacíos de un parámetro repetible, recortados y sin duplicados. */
function lista(params: URLSearchParams, clave: string): string[] {
  const valores = params.getAll(clave).map((v) => v.trim()).filter((v) => v !== "");
  return Array.from(new Set(valores));
}

/** Lectura tolerante para el cliente: lo desconocido vuelve al valor por defecto. */
export function leerFiltros(params: URLSearchParams): FiltrosProductividad {
  return {
    granularidad: params.get("granularidad") === "semanal" ? "semanal" : "mensual",
    periodo: texto(params, "periodo"),
    areas: lista(params, "area"),
    servicios: lista(params, "servicio"),
    profesionales: lista(params, "profesional"),
  };
}

/** Query string con solo los filtros activos (sin "?"). */
export function aQueryString(f: FiltrosProductividad): string {
  const params = new URLSearchParams();
  if (f.granularidad !== FILTROS_VACIOS.granularidad) params.set("granularidad", f.granularidad);
  if (f.periodo) params.set("periodo", f.periodo);
  for (const a of f.areas) params.append("area", a);
  for (const s of f.servicios) params.append("servicio", s);
  for (const p of f.profesionales) params.append("profesional", p);
  return params.toString();
}

/** ¿El texto es un documento (cédula) válido? */
export function esDocumento(valor: string): boolean {
  return RE_DOCUMENTO.test(valor);
}

/** Valida el parámetro `documento` de la ficha (obligatorio, una sola vez, solo dígitos). */
export function leerDocumento(params: URLSearchParams): { documento: string } | { error: string } {
  const documentos = params.getAll("documento");
  if (documentos.length > 1) return { error: "El parámetro documento está repetido" };
  const documento = documentos[0]?.trim() ?? "";
  if (!esDocumento(documento)) return { error: "El documento del profesional debe contener solo dígitos" };
  return { documento };
}

/**
 * Documento del profesional cuya ficha está abierta (`ficha` en la URL).
 * No es un filtro: abrirla no vuelve a consultar el tablero.
 */
export function leerFicha(params: URLSearchParams): string | null {
  const v = texto(params, "ficha");
  return v !== null && esDocumento(v) ? v : null;
}

/** Query string de los filtros activos con la ficha abierta (o cerrada con null). */
export function queryConFicha(f: FiltrosProductividad, documento: string | null): string {
  const params = new URLSearchParams(aQueryString(f));
  if (documento) params.set("ficha", documento);
  return params.toString();
}

/** Cambia las áreas (casillas); los servicios de áreas que salen dejan de aplicar. */
export function aplicarAreas(
  f: FiltrosProductividad,
  areas: string[],
  servicios: readonly OpcionServicio[]
): FiltrosProductividad {
  if (areas.length === 0) return { ...f, areas };
  const areaDe = new Map(servicios.map((s) => [s.codigo, s.area]));
  return { ...f, areas, servicios: f.servicios.filter((c) => areas.includes(areaDe.get(c) ?? "")) };
}

/** Cambia los servicios (casillas); las áreas no cambian. */
export function aplicarServicios(f: FiltrosProductividad, servicios: string[]): FiltrosProductividad {
  return { ...f, servicios };
}

/** Clic en un gráfico sobre un área: la selección pasa a ser solo esa (null = todas). */
export function soloArea(
  f: FiltrosProductividad,
  area: string | null,
  servicios: readonly OpcionServicio[]
): FiltrosProductividad {
  if (area === null) return { ...f, areas: [], servicios: [] };
  return aplicarAreas(f, [area], servicios);
}

/** Clic en un gráfico sobre un servicio: solo ese servicio, con su área (null = quitar servicios). */
export function soloServicio(
  f: FiltrosProductividad,
  codigo: string | null,
  servicios: readonly OpcionServicio[]
): FiltrosProductividad {
  if (codigo === null) return { ...f, servicios: [] };
  const area = servicios.find((s) => s.codigo === codigo)?.area;
  return { ...f, servicios: [codigo], areas: area ? [area] : f.areas };
}

/** Validación estricta para la API: cualquier valor no válido es un 400. */
export function validarParametros(
  params: URLSearchParams,
  areasValidas: readonly string[]
): { filtros: FiltrosProductividad } | { error: string } {
  for (const p of PARAMETROS_UNICOS) {
    if (params.getAll(p).length > 1) return { error: `El parámetro ${p} está repetido` };
  }
  for (const p of ["area", "servicio", "profesional"]) {
    if (params.getAll(p).length > MAX_VALORES_FILTRO) {
      return { error: `El filtro ${p} admite como máximo ${MAX_VALORES_FILTRO} valores` };
    }
  }

  const gran = texto(params, "granularidad") ?? "mensual";
  if (!(GRANULARIDADES as readonly string[]).includes(gran)) {
    return { error: "La granularidad debe ser mensual o semanal" };
  }
  const granularidad = gran as Granularidad;

  const periodo = texto(params, "periodo");
  if (periodo !== null && !esClavePeriodo(granularidad, periodo)) {
    return {
      error:
        granularidad === "mensual"
          ? "El periodo debe tener el formato AAAAMM"
          : "La semana debe ser una fecha AAAA-MM-DD",
    };
  }

  const areas = lista(params, "area");
  if (areas.some((a) => !areasValidas.includes(a))) return { error: "El área no es válida" };

  const servicios = lista(params, "servicio");
  if (servicios.some((s) => !RE_SERVICIO.test(s))) return { error: "El código de servicio no es válido" };

  const profesionales = lista(params, "profesional");
  if (profesionales.some((p) => !esDocumento(p))) {
    return { error: "El documento del profesional debe contener solo dígitos" };
  }

  return { filtros: { granularidad, periodo, areas, servicios, profesionales } };
}
