/** Servicio del catálogo de Agenda Web con su área de servicio (017_areas_servicio.sql). */
export interface ServicioArea {
  codigo_servicio: string;
  nombre_servicio: string;
  area: string;
  /** Área que asigna la regla por defecto, o «Sin clasificar» si ya no existe (area_para_servicio). */
  area_regla: string;
  /** true cuando un administrador eligió el área. */
  area_editada: boolean;
  ultimo_periodo: number;
  /** Citas asignadas en la carga mensual del último mes cargado. */
  asignadas: number;
}

export interface AreasServicio {
  /** Áreas en el orden de presentación. */
  areas: string[];
  /** Último mes con carga mensual, o null si no hay ninguna. */
  periodo: number | null;
  servicios: ServicioArea[];
}

/** Cambio de área de un servicio; area null = restablecer a la regla. */
export interface CambioArea {
  codigo_servicio: string;
  area: string | null;
}

/* ── Catálogo de áreas (021_catalogo_areas.sql) ──────────────── */

/** Área del catálogo con la cantidad de servicios asignados. */
export interface AreaCatalogo {
  nombre: string;
  orden: number;
  /** «Sin clasificar»: no se puede renombrar ni eliminar. */
  protegida: boolean;
  servicios: number;
  /** Color de la paleta de áreas; null = gris. */
  color: string | null;
}

export interface RespuestaCatalogoAreas {
  areas: AreaCatalogo[];
}

/** areas_servicio.nombre es VARCHAR(50). */
export const MAX_NOMBRE_AREA = 50;

/** Nombre de área recortado y válido (1 a 50 caracteres, sin saltos de línea). */
export function validarNombreArea(valor: unknown): { nombre: string } | { error: string } {
  if (typeof valor !== "string") return { error: "El nombre del área es obligatorio" };
  const nombre = valor.trim();
  if (nombre === "") return { error: "El nombre del área es obligatorio" };
  if (nombre.length > MAX_NOMBRE_AREA) return { error: `El nombre del área admite hasta ${MAX_NOMBRE_AREA} caracteres` };
  if (/[\r\n\t]/.test(nombre)) return { error: "El nombre del área no puede tener saltos de línea" };
  return { nombre };
}
