/**
 * Descarga de informes desde el navegador: arma la URL de la ruta con los
 * filtros activos y guarda la respuesta con el nombre que da el servidor.
 */
import { aQueryString, type FiltrosProductividad } from "@/lib/productividad/filtros";
import { paramsComparacion, type ParametrosComparacion } from "./comparacion";
import type { TipoInforme } from "./modelo";

export type FormatoInforme = "excel" | "pdf";

/** El Excel lo arma el servidor; el PDF, el navegador a partir del modelo en JSON. */
const RUTAS: Record<FormatoInforme, string> = { excel: "/api/informes/excel", pdf: "/api/informes/datos" };

/**
 * URL del informe. El mensual no lleva filtros de área, servicio ni
 * profesional: solo el periodo elegido (sin periodo: el último mes cargado).
 */
export function urlInforme(
  formato: FormatoInforme,
  tipo: Exclude<TipoInforme, "comparacion">,
  filtros: FiltrosProductividad,
  documento?: string
): string {
  const params = new URLSearchParams({ tipo });
  if (tipo === "mensual") {
    if (filtros.periodo) params.set("periodo", filtros.periodo);
  } else {
    new URLSearchParams(aQueryString(filtros)).forEach((v, k) => params.set(k, v));
    if (tipo === "ficha" && documento) params.set("documento", documento);
  }
  return `${RUTAS[formato]}?${params.toString()}`;
}

/** URL de la comparación de servicios: rango y un parámetro `grupo` por grupo (ver ./comparacion). */
export function urlComparacion(formato: FormatoInforme, p: ParametrosComparacion): string {
  const params = new URLSearchParams({ tipo: "comparacion" });
  paramsComparacion(p).forEach((v, k) => params.append(k, v));
  return `${RUTAS[formato]}?${params.toString()}`;
}

/** Nombre del archivo en Content-Disposition (filename="…"), o el de reserva. */
export function nombreDeDisposicion(disposicion: string | null, reserva: string): string {
  const m = disposicion?.match(/filename="([^"]+)"/);
  return m ? m[1] : reserva;
}

export type Fetch = (url: string) => Promise<Pick<Response, "ok" | "status" | "headers" | "json" | "blob">>;

/** Pide la URL; si el servidor responde con error, lanza su mensaje. */
export async function pedir(url: string, ejecutar: Fetch = fetch) {
  const res = await ejecutar(url);
  if (!res.ok) {
    const cuerpo = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof cuerpo?.error === "string" ? cuerpo.error : "No se pudo generar el informe");
  }
  return res;
}

/** Guarda el blob como archivo descargado. */
export function guardarBlob(blob: Blob, nombre: string): void {
  const enlace = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = enlace;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Margen para que el navegador empiece la descarga antes de liberar el blob
  setTimeout(() => URL.revokeObjectURL(enlace), 1000);
}

/** Descarga la URL como archivo; devuelve el nombre guardado o lanza el error del servidor. */
export async function descargarArchivo(url: string, ejecutar: Fetch = fetch): Promise<string> {
  const res = await pedir(url, ejecutar);
  const nombre = nombreDeDisposicion(res.headers.get("Content-Disposition"), "informe.xlsx");
  guardarBlob(await res.blob(), nombre);
  return nombre;
}
