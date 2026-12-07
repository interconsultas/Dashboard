/**
 * Parámetros de GET /api/inteligencia/grafo y estado de la página en la URL
 * (`?nodo=tipo:clave&periodo=...`). Módulo puro: lo usan la API y el cliente.
 */
import { esClavePeriodo } from "@/lib/productividad/periodos";
import { esClaveValida, esTipoObjeto, parseIdNodo, type TipoObjeto } from "./ontologia";
import { esObjetivo, type Objetivo } from "./objetivos";
import type { Palancas } from "./simulador";

export type Modo = "esquema" | "vecindario" | "buscar";

export const MODOS: readonly Modo[] = ["esquema", "vecindario", "buscar"];

/** Vecinos por tipo de relación en un vecindario. */
export const LIMITE_VECINOS = 25;
/** Resultados de una búsqueda. */
export const LIMITE_BUSQUEDA = 20;
export const MAX_LIMITE = 100;
const MIN_BUSQUEDA = 2;
const MAX_BUSQUEDA = 80;

export interface ParametrosGrafo {
  modo: Modo;
  /** Clave del periodo (YYYYMM); null = la carga más reciente. */
  periodo: string | null;
  tipo: TipoObjeto | null;
  id: string | null;
  q: string;
  limite: number;
}

/** Parámetros de un solo valor; cualquier otro (p. ej. `granularidad` de enlaces anteriores al #59) se ignora. */
const PARAMETROS = ["modo", "periodo", "tipo", "id", "q", "limite"] as const;

function texto(params: URLSearchParams, clave: string): string | null {
  const v = params.get(clave)?.trim();
  return v ? v : null;
}

/** Validación estricta para la API: cualquier valor no válido es un 400. */
export function validarParametrosGrafo(
  params: URLSearchParams
): { parametros: ParametrosGrafo } | { error: string } {
  for (const p of PARAMETROS) {
    if (params.getAll(p).length > 1) return { error: `El parámetro ${p} está repetido` };
  }

  const modo = texto(params, "modo") ?? "esquema";
  if (!(MODOS as readonly string[]).includes(modo)) {
    return { error: "El modo debe ser esquema, vecindario o buscar" };
  }

  const periodo = texto(params, "periodo");
  if (periodo !== null && !esClavePeriodo(periodo)) {
    return { error: "El periodo debe tener el formato AAAAMM" };
  }

  const base: ParametrosGrafo = {
    modo: modo as Modo,
    periodo,
    tipo: null,
    id: null,
    q: "",
    limite: modo === "buscar" ? LIMITE_BUSQUEDA : LIMITE_VECINOS,
  };
  if (modo === "esquema") return { parametros: base };

  const limiteTexto = texto(params, "limite");
  if (limiteTexto !== null) {
    const limite = Number(limiteTexto);
    if (!/^\d+$/.test(limiteTexto) || limite < 1 || limite > MAX_LIMITE) {
      return { error: `El límite debe ser un entero entre 1 y ${MAX_LIMITE}` };
    }
    base.limite = limite;
  }

  const tipo = texto(params, "tipo");
  if (tipo !== null && !esTipoObjeto(tipo)) return { error: "El tipo de elemento no es válido" };

  if (modo === "vecindario") {
    if (tipo === null) return { error: "El tipo de elemento no es válido" };
    // El id no se recorta: puede ser un nombre con espacios (solo se exige que no sea vacío)
    const id = params.get("id");
    if (id === null || !esClaveValida(tipo, id)) return { error: "El identificador no es válido para el tipo" };
    return { parametros: { ...base, tipo, id } };
  }

  const q = texto(params, "q") ?? "";
  if (q.length > MAX_BUSQUEDA) return { error: `La búsqueda no puede superar los ${MAX_BUSQUEDA} caracteres` };
  if (q.length < MIN_BUSQUEDA && tipo === null) return { error: "Escriba al menos 2 caracteres o elija un tipo" };
  return { parametros: { ...base, tipo, q } };
}

/* ── Estado de la página ────────────────────── */

export interface EstadoInteligencia {
  periodo: string | null;
  /** Nodo seleccionado "tipo:clave"; null = vista del modelo (esquema). */
  nodo: string | null;
}

/** Lectura tolerante para el cliente: lo no válido vuelve al valor por defecto. */
export function leerEstado(params: URLSearchParams): EstadoInteligencia {
  const periodo = texto(params, "periodo");
  const nodo = params.get("nodo");
  return {
    periodo: periodo !== null && esClavePeriodo(periodo) ? periodo : null,
    nodo: nodo !== null && parseIdNodo(nodo) !== null ? nodo : null,
  };
}

/** Query string con solo lo que no es por defecto (sin "?"). */
export function queryEstado(e: EstadoInteligencia): string {
  const params = new URLSearchParams();
  if (e.periodo) params.set("periodo", e.periodo);
  if (e.nodo) params.set("nodo", e.nodo);
  return params.toString();
}

/* ── Pestañas y simulador ───────────────────── */

export type Pestana = "mapa" | "simulador" | "alertas";

/**
 * El simulador es la pestaña por defecto. Los enlaces anteriores al mapa no
 * llevaban pestaña: si traen un nodo, siguen abriendo el mapa.
 */
export function leerPestana(params: URLSearchParams): Pestana {
  const p = params.get("pestana");
  if (p === "mapa" || p === "simulador" || p === "alertas") return p;
  return params.get("nodo") !== null ? "mapa" : "simulador";
}

/** URL del mapa: la pestaña explícita (no es la de por defecto) y su estado. */
export function queryEstadoMapa(e: EstadoInteligencia): string {
  const estado = queryEstado(e);
  return `pestana=mapa${estado ? `&${estado}` : ""}`;
}

/** Alertas: solo la pestaña; siempre se evalúa el último mes cargado. */
export function queryEstadoAlertas(): string {
  return new URLSearchParams({ pestana: "alertas" }).toString();
}

/** Query string (sin "?") para abrir otra pestaña conservando el periodo. */
export function queryPestana(p: Pestana, ctx: { periodo: string | null }): string {
  if (p === "alertas") return queryEstadoAlertas();
  if (p === "simulador") {
    return queryEstadoSimulador({ periodo: ctx.periodo, area: null, servicio: null, objetivo: null, citas: null, palancas: {} });
  }
  return queryEstadoMapa({ periodo: ctx.periodo, nodo: null });
}

/**
 * Estado del simulador en la URL. `objetivo` elige el plan sugerido
 * (lib/inteligencia/objetivos); `citas` es la N de "atender N citas más"
 * (sin ella, la sugerida). Las palancas son ajustes del usuario sobre el plan
 * (o sobre la realidad sin objetivo, como en los enlaces anteriores): las
 * ausentes siguen al plan o al valor real del periodo y filtro elegidos.
 * Δ profesionales y Δ oferta son relativos a la base, así que se conservan al
 * cambiar de periodo o área (recortados a los nuevos límites); los % objetivo
 * se conservan como metas absolutas.
 */
export interface EstadoSimulador {
  periodo: string | null;
  area: string | null;
  /** codigo_servicio */
  servicio: string | null;
  /** null = sin objetivo (las palancas parten de la realidad). */
  objetivo: Objetivo | null;
  /** Solo con objetivo "atender"; null = las citas sugeridas. */
  citas: number | null;
  palancas: Partial<Palancas>;
}

const RE_CITAS = /^\d{1,6}$/;

const RE_SERVICIO = /^[A-Za-z0-9._-]{1,20}$/;
const MAX_AREA = 80;
const RE_ENTERO = /^-?\d{1,4}$/;
const RE_PORCENTAJE = /^-?\d{1,3}(\.\d{1,2})?$/;

/** Palancas en la URL: Δ profesionales entero; el resto en % (10 = 0,1). */
const PALANCAS_URL: { clave: keyof Palancas; param: string; porcentaje: boolean; min: number }[] = [
  { clave: "deltaProfesionales", param: "prof", porcentaje: false, min: -Infinity },
  { clave: "deltaOferta", param: "oferta", porcentaje: true, min: -100 },
  { clave: "pctDisponibilidad", param: "disp", porcentaje: true, min: 0 },
  { clave: "pctInasistencia", param: "inas", porcentaje: true, min: 0 },
];

export function leerEstadoSimulador(params: URLSearchParams): EstadoSimulador {
  const periodo = texto(params, "periodo");
  const area = texto(params, "area");
  const servicio = texto(params, "servicio");
  const textoObjetivo = texto(params, "objetivo");
  const objetivo = textoObjetivo !== null && esObjetivo(textoObjetivo) ? textoObjetivo : null;
  const textoCitas = texto(params, "citas");
  const citas = objetivo === "atender" && textoCitas !== null && RE_CITAS.test(textoCitas) && Number(textoCitas) > 0 ? Number(textoCitas) : null;
  const palancas: Partial<Palancas> = {};
  for (const { clave, param, porcentaje, min } of PALANCAS_URL) {
    const v = texto(params, param);
    if (v === null || !(porcentaje ? RE_PORCENTAJE : RE_ENTERO).test(v)) continue;
    const n = Number(v);
    if (n < min || (porcentaje && n > 100)) continue;
    palancas[clave] = porcentaje ? n / 100 : n;
  }
  return {
    periodo: periodo !== null && esClavePeriodo(periodo) ? periodo : null,
    area: area !== null && area.length <= MAX_AREA ? area : null,
    servicio: servicio !== null && RE_SERVICIO.test(servicio) ? servicio : null,
    objetivo,
    citas,
    palancas,
  };
}

/** Query string del simulador (sin "?"), con la pestaña y lo que no es por defecto. */
export function queryEstadoSimulador(e: EstadoSimulador): string {
  const params = new URLSearchParams({ pestana: "simulador" });
  if (e.periodo) params.set("periodo", e.periodo);
  if (e.area) params.set("area", e.area);
  if (e.servicio) params.set("servicio", e.servicio);
  if (e.objetivo) params.set("objetivo", e.objetivo);
  if (e.objetivo === "atender" && e.citas !== null && e.citas > 0) params.set("citas", String(Math.round(e.citas)));
  for (const { clave, param, porcentaje } of PALANCAS_URL) {
    const v = e.palancas[clave];
    if (v === undefined || !Number.isFinite(v)) continue;
    params.set(param, porcentaje ? String(Math.round(v * 1000) / 10) : String(Math.round(v)));
  }
  return params.toString();
}
