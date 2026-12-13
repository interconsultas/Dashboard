/**
 * Parámetros del informe "Comparación de servicios": un rango de meses
 * cargados y de 2 a 4 grupos de servicios. Los comparten la API (validación
 * estricta, 400 con el mensaje) y el formulario de la página de informes.
 * Módulo puro.
 *
 * En la URL cada grupo es un parámetro `grupo` repetido, con el nombre y los
 * códigos separados por los últimos dos puntos:
 *   ?desde=202606&hasta=202611&grupo=Programadas:50110,7000026&grupo=No programadas:50114
 * Los códigos de servicio no llevan dos puntos ni comas, así que el nombre
 * puede llevar cualquier carácter.
 */
import { esClavePeriodo } from "@/lib/productividad/periodos";

export interface GrupoComparacion {
  nombre: string;
  /** codigo_servicio del grupo, sin repetir. */
  servicios: string[];
}

export interface ParametrosComparacion {
  /** Mes inicial (YYYYMM), incluido. */
  desde: string;
  /** Mes final (YYYYMM), incluido. */
  hasta: string;
  grupos: GrupoComparacion[];
}

export const MIN_GRUPOS = 2;
export const MAX_GRUPOS = 4;
export const MAX_NOMBRE_GRUPO = 40;
export const MAX_MESES_COMPARACION = 24;
/** Tope de servicios por grupo (la consulta los pasa como un arreglo). */
export const MAX_SERVICIOS_GRUPO = 100;

export interface PresetComparacion {
  id: string;
  nombre: string;
  grupos: GrupoComparacion[];
}

/** Comparaciones predefinidas del formulario; la primera es la de por defecto. */
export const PRESETS_COMPARACION: readonly PresetComparacion[] = [
  {
    id: "programadas",
    nombre: "Programadas vs no programadas",
    grupos: [
      { nombre: "Programadas", servicios: ["50110", "7000026"] },
      { nombre: "No programadas", servicios: ["50114"] },
    ],
  },
];

const RE_SERVICIO = /^[A-Za-z0-9._-]{1,20}$/;

/** Meses del calendario entre dos claves YYYYMM, ambos incluidos. */
export function mesesEntre(desde: string, hasta: string): number {
  const n = (c: string) => Math.floor(Number(c) / 100) * 12 + (Number(c) % 100);
  return n(hasta) - n(desde) + 1;
}

/** "Programadas:50110,7000026" */
export function codificarGrupo(g: GrupoComparacion): string {
  return `${g.nombre}:${g.servicios.join(",")}`;
}

function decodificarGrupo(valor: string): GrupoComparacion | null {
  const i = valor.lastIndexOf(":");
  if (i < 0) return null;
  const servicios = valor
    .slice(i + 1)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return { nombre: valor.slice(0, i).trim(), servicios: Array.from(new Set(servicios)) };
}

/**
 * Reglas de la comparación que no dependen de la BD; null si es válida.
 * El formulario la usa para avisar antes de descargar.
 */
export function validarComparacion(p: { desde: string | null; hasta: string | null; grupos: GrupoComparacion[] }): string | null {
  if (!p.desde || !esClavePeriodo(p.desde)) return "Elija el mes inicial (desde) con el formato AAAAMM";
  if (!p.hasta || !esClavePeriodo(p.hasta)) return "Elija el mes final (hasta) con el formato AAAAMM";
  if (p.desde > p.hasta) return "El mes inicial no puede ser posterior al mes final";
  if (mesesEntre(p.desde, p.hasta) > MAX_MESES_COMPARACION) {
    return `El rango admite como máximo ${MAX_MESES_COMPARACION} meses`;
  }

  if (p.grupos.length < MIN_GRUPOS || p.grupos.length > MAX_GRUPOS) {
    return `Compare entre ${MIN_GRUPOS} y ${MAX_GRUPOS} grupos de servicios`;
  }
  const nombres = new Set<string>();
  const grupoDe = new Map<string, string>();
  for (const g of p.grupos) {
    const nombre = g.nombre.trim();
    if (nombre === "") return "Cada grupo necesita un nombre";
    if (nombre.length > MAX_NOMBRE_GRUPO) return `El nombre del grupo admite como máximo ${MAX_NOMBRE_GRUPO} caracteres`;
    if (nombres.has(nombre.toLowerCase())) return "Los nombres de los grupos no se pueden repetir";
    nombres.add(nombre.toLowerCase());

    if (g.servicios.length === 0) return `El grupo «${nombre}» necesita al menos un servicio`;
    if (g.servicios.length > MAX_SERVICIOS_GRUPO) return `Cada grupo admite como máximo ${MAX_SERVICIOS_GRUPO} servicios`;
    for (const s of g.servicios) {
      if (!RE_SERVICIO.test(s)) return "El código de servicio no es válido";
      if (grupoDe.has(s) && grupoDe.get(s) !== nombre) return `El servicio ${s} está en más de un grupo`;
      grupoDe.set(s, nombre);
    }
  }
  return null;
}

/** El rango debe empezar y terminar en meses cargados; null si es así. */
export function validarMesesCargados(p: ParametrosComparacion, cargados: readonly string[]): string | null {
  if (!cargados.includes(p.desde)) return "El mes inicial (desde) no está entre los periodos cargados";
  if (!cargados.includes(p.hasta)) return "El mes final (hasta) no está entre los periodos cargados";
  return null;
}

/** Validación estricta de la URL (?desde, ?hasta, ?grupo repetido). */
export function leerComparacion(params: URLSearchParams): { parametros: ParametrosComparacion } | { error: string } {
  for (const p of ["desde", "hasta"]) {
    if (params.getAll(p).length > 1) return { error: `El parámetro ${p} está repetido` };
  }
  const desde = params.get("desde")?.trim() ?? null;
  const hasta = params.get("hasta")?.trim() ?? null;

  const valores = params.getAll("grupo");
  // Con más grupos de los admitidos no se decodifican: el error es el de la cuenta (o el del rango)
  if (valores.length > MAX_GRUPOS) return { error: validarComparacion({ desde, hasta, grupos: [] })! };
  const grupos = valores.map(decodificarGrupo);
  if (grupos.some((g) => g === null)) return { error: "Cada grupo debe tener la forma nombre:código1,código2" };

  const parametros = { desde, hasta, grupos: (grupos as GrupoComparacion[]).map((g) => ({ ...g, nombre: g.nombre.trim() })) };
  const error = validarComparacion(parametros);
  return error ? { error } : { parametros: parametros as ParametrosComparacion };
}

/** Parámetros de la URL del informe (sin el tipo). */
export function paramsComparacion(p: ParametrosComparacion): URLSearchParams {
  const params = new URLSearchParams({ desde: p.desde, hasta: p.hasta });
  for (const g of p.grupos) params.append("grupo", codificarGrupo({ nombre: g.nombre.trim(), servicios: g.servicios }));
  return params;
}

/**
 * Rango por defecto del formulario: termina en el último mes completo (o en
 * el último cargado si ninguno lo está) y abarca hasta 6 meses cargados.
 */
export function rangoPorDefecto(periodos: readonly { clave: string; parcial: boolean }[]): { desde: string; hasta: string } | null {
  if (periodos.length === 0) return null;
  let fin = periodos.length - 1;
  while (fin > 0 && periodos[fin].parcial) fin--;
  const inicio = Math.max(0, fin - 5);
  return { desde: periodos[inicio].clave, hasta: periodos[fin].clave };
}
