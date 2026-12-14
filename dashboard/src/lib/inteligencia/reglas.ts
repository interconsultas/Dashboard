/**
 * Reglas de alerta de Inteligencia (tabla reglas_alerta, etl/sql/020 y 024).
 * Módulo puro: catálogo, conversión de filas y validación de PUT y POST
 * /api/inteligencia/reglas. La evaluación vive en ./alertas.
 *
 * Dos tipos de regla:
 *   - sistema: las cuatro de CLAVES_REGLAS, con su evaluador propio. No se
 *     crean ni se eliminan; solo se activan y se ajustan sus parámetros.
 *   - personalizada: creada desde el panel de reglas con una condición
 *     genérica (indicador × nivel × área, mayor o menor que un umbral,
 *     durante N meses seguidos con un volumen mínimo). Clave generada
 *     (PREFIJO_PERSONALIZADA). No entra en las prioridades.
 */

export const CLAVES_REGLAS = [
  "inasistencia_servicio",
  "disponibilidad_servicio",
  "inasistencia_profesional",
  "proyeccion_sobre_meta",
] as const;

export type ClaveRegla = (typeof CLAVES_REGLAS)[number];

export type Gravedad = "alta" | "media";

export const INDICADORES = ["inasistencia", "disponibilidad", "asignacion"] as const;
/** inasistidas/asignadas, disponibles/ofertadas, asignadas/ofertadas. */
export type Indicador = (typeof INDICADORES)[number];

export const NIVELES = ["area", "servicio", "profesional"] as const;
export type NivelRegla = (typeof NIVELES)[number];

export const OPERADORES = ["mayor", "menor"] as const;
export type Operador = (typeof OPERADORES)[number];

export const ETIQUETA_INDICADOR: Record<Indicador, string> = {
  inasistencia: "Inasistencia",
  disponibilidad: "Disponibilidad",
  asignacion: "Asignación",
};
export const ETIQUETA_NIVEL: Record<NivelRegla, string> = { area: "Área", servicio: "Servicio", profesional: "Profesional" };
export const ETIQUETA_OPERADOR: Record<Operador, string> = { mayor: "Mayor que", menor: "Menor que" };

/** Volumen de cada indicador: el mínimo y el denominador del %. */
export const VOLUMEN_INDICADOR: Record<Indicador, "asignadas" | "ofertadas"> = {
  inasistencia: "asignadas",
  disponibilidad: "ofertadas",
  asignacion: "ofertadas",
};

/** Clave de las personalizadas: prefijo + 32 hexadecimales (cabe en VARCHAR(40)). */
export const PREFIJO_PERSONALIZADA = "usr_";
/** reglas_alerta.nombre es VARCHAR(120). */
export const MAX_NOMBRE_REGLA = 120;

interface BaseRegla {
  nombre: string;
  descripcion: string;
  activa: boolean;
  gravedad: Gravedad;
  actualizado_en: string | null;
  actualizado_por: string | null;
}

export interface ReglaSistema extends BaseRegla {
  tipo: "sistema";
  clave: ClaveRegla;
  /** Fracción (0,2 = 20 %). null solo en la proyección: usa la meta institucional. */
  umbral: number | null;
  /** Periodos consecutivos que debe cumplirse; null si la regla no lo usa. */
  periodos: number | null;
  /** Volumen mínimo (asignadas u ofertadas); null si la regla no lo usa. */
  minimo: number | null;
}

/** Condición de una regla personalizada (lo que se evalúa). */
export interface CondicionRegla {
  indicador: Indicador;
  nivel: NivelRegla;
  /** null = todas las áreas. Por profesional, su área principal. */
  area: string | null;
  operador: Operador;
  umbral: number;
  /** Meses seguidos; por profesional siempre 1 (solo hay datos del último mes). */
  periodos: number;
  minimo: number;
}

export interface ReglaPersonalizada extends BaseRegla, CondicionRegla {
  tipo: "personalizada";
  clave: string;
  creado_en: string | null;
  creado_por: string | null;
}

export type ReglaAlerta = ReglaSistema | ReglaPersonalizada;

export const esPersonalizada = (r: ReglaAlerta): r is ReglaPersonalizada => r.tipo === "personalizada";

export interface ParametrosRegla {
  umbralOpcional: boolean;
  periodos: boolean;
  minimo: boolean;
}

/** Qué parámetros usa cada regla (lo demás debe ir vacío). */
export const PARAMETROS_REGLA: Record<ClaveRegla, ParametrosRegla> = {
  inasistencia_servicio: { umbralOpcional: false, periodos: true, minimo: true },
  disponibilidad_servicio: { umbralOpcional: false, periodos: false, minimo: true },
  inasistencia_profesional: { umbralOpcional: false, periodos: false, minimo: true },
  proyeccion_sobre_meta: { umbralOpcional: true, periodos: false, minimo: false },
};

/** Parámetros editables de una regla: los del sistema por clave; las personalizadas por nivel. */
export function parametrosDe(r: ReglaAlerta): ParametrosRegla {
  if (!esPersonalizada(r)) return PARAMETROS_REGLA[r.clave];
  // Por profesional los periodos quedan fijos en 1
  return { umbralOpcional: false, periodos: r.nivel !== "profesional", minimo: true };
}

export const MAX_PERIODOS_REGLA = 6;
const MAX_MINIMO = 1_000_000;

type Semilla = Pick<ReglaSistema, "tipo" | "nombre" | "descripcion" | "activa" | "umbral" | "periodos" | "minimo" | "gravedad">;

/** Semilla de 020_reglas_alerta.sql (la prueba de la migración verifica que coincidan). */
export const REGLAS_POR_DEFECTO: Record<ClaveRegla, Semilla> = {
  inasistencia_servicio: {
    tipo: "sistema",
    nombre: "Inasistencia alta sostenida por servicio",
    descripcion:
      "Servicio con % de inasistencia sobre el umbral en los últimos periodos consecutivos, con un mínimo de citas asignadas en cada uno.",
    activa: true,
    umbral: 0.2,
    periodos: 2,
    minimo: 30,
    gravedad: "alta",
  },
  disponibilidad_servicio: {
    tipo: "sistema",
    nombre: "Citas sin asignar por servicio",
    descripcion: "Servicio con % de disponibilidad (ofertadas sin asignar) sobre el umbral en el último periodo, con un mínimo de citas ofertadas.",
    activa: true,
    umbral: 0.15,
    periodos: null,
    minimo: 30,
    gravedad: "media",
  },
  inasistencia_profesional: {
    tipo: "sistema",
    nombre: "Inasistencia alta por profesional",
    descripcion: "Profesional con % de inasistencia sobre el umbral en el último periodo, con un mínimo de citas asignadas.",
    activa: true,
    umbral: 0.3,
    periodos: null,
    minimo: 50,
    gravedad: "media",
  },
  proyeccion_sobre_meta: {
    tipo: "sistema",
    nombre: "Proyección por encima de la meta",
    descripcion:
      "Área cuya inasistencia proyectada para el siguiente periodo supera el umbral (vacío = la meta institucional) y viene en alza.",
    activa: true,
    umbral: null,
    periodos: null,
    minimo: null,
    gravedad: "alta",
  },
};

export function esClaveRegla(v: unknown): v is ClaveRegla {
  return typeof v === "string" && (CLAVES_REGLAS as readonly string[]).includes(v);
}

const numONulo = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const fechaONula = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const textoONulo = (v: unknown): string | null => (v == null ? null : String(v));

const de = <T extends string>(lista: readonly T[], v: unknown): v is T => typeof v === "string" && (lista as readonly string[]).includes(v);

/** "20 %", "12,5 %": sin decimales innecesarios. */
export function fmtUmbral(v: number): string {
  return `${(v * 100).toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`;
}

/**
 * Condición legible de una personalizada: "Disponibilidad mayor que 20 % por
 * servicio en Salud oral, 2 meses seguidos, con un mínimo de 30 citas
 * ofertadas en cada mes."
 */
export function describirCondicion(c: CondicionRegla): string {
  const ambito = c.area ? `en ${c.area}` : "en todas las áreas";
  const meses = c.periodos === 1 ? "en el último mes" : `${c.periodos} meses seguidos`;
  const cada = c.periodos === 1 ? "" : " en cada mes";
  return (
    `${ETIQUETA_INDICADOR[c.indicador]} ${ETIQUETA_OPERADOR[c.operador].toLowerCase()} ${fmtUmbral(c.umbral)} ` +
    `por ${ETIQUETA_NIVEL[c.nivel].toLowerCase()} ${ambito}, ${meses}, ` +
    `con un mínimo de ${c.minimo.toLocaleString("es-CO")} citas ${VOLUMEN_INDICADOR[c.indicador]}${cada}.`
  );
}

/** Fila de reglas_alerta (del sistema) → regla (pg entrega NUMERIC como texto). */
export function filaARegla(f: Record<string, unknown>): ReglaSistema {
  return {
    tipo: "sistema",
    clave: f.clave as ClaveRegla,
    nombre: String(f.nombre),
    descripcion: String(f.descripcion),
    activa: Boolean(f.activa),
    umbral: numONulo(f.umbral),
    periodos: numONulo(f.periodos),
    minimo: numONulo(f.minimo),
    gravedad: f.gravedad === "alta" ? "alta" : "media",
    actualizado_en: fechaONula(f.actualizado_en),
    actualizado_por: textoONulo(f.actualizado_por),
  };
}

/**
 * Fila personalizada de reglas_alerta → regla; null si la fila no es
 * coherente (la BD lo impide con CHECK, pero una fila mala no debe tumbar
 * la evaluación). La descripción se deriva siempre de la condición.
 */
export function filaAPersonalizada(f: Record<string, unknown>): ReglaPersonalizada | null {
  const umbral = numONulo(f.umbral);
  const periodos = numONulo(f.periodos);
  const minimo = numONulo(f.minimo);
  if (!de(INDICADORES, f.indicador) || !de(NIVELES, f.nivel) || !de(OPERADORES, f.operador)) return null;
  if (umbral === null || periodos === null || minimo === null || ![umbral, periodos, minimo].every(Number.isFinite)) return null;
  if (f.nivel === "profesional" && (f.indicador !== "inasistencia" || periodos !== 1)) return null;
  const condicion: CondicionRegla = {
    indicador: f.indicador,
    nivel: f.nivel,
    area: textoONulo(f.area),
    operador: f.operador,
    umbral,
    periodos,
    minimo,
  };
  return {
    tipo: "personalizada",
    clave: String(f.clave),
    nombre: String(f.nombre),
    descripcion: describirCondicion(condicion),
    activa: Boolean(f.activa),
    ...condicion,
    gravedad: f.gravedad === "alta" ? "alta" : "media",
    creado_en: fechaONula(f.creado_en),
    creado_por: textoONulo(f.creado_por),
    actualizado_en: fechaONula(f.actualizado_en),
    actualizado_por: textoONulo(f.actualizado_por),
  };
}

export interface CambioRegla {
  /** ClaveRegla o la clave generada de una personalizada. */
  clave: string;
  activa: boolean;
  umbral: number | null;
  periodos: number | null;
  minimo: number | null;
}

const esEntero = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const vacio = (v: unknown) => v === null || v === undefined;

const esUmbral = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;

/**
 * Valida el cuerpo de PUT /api/inteligencia/reglas: { reglas: [{ clave, activa, umbral, periodos, minimo }] }.
 * `existentes` son las reglas guardadas: las personalizadas solo se aceptan
 * si están ahí (sus parámetros dependen del nivel).
 */
export function validarCambiosReglas(
  cuerpo: unknown,
  existentes: readonly ReglaAlerta[] = []
): { cambios: CambioRegla[] } | { error: string } {
  const lista = (cuerpo as { reglas?: unknown } | null)?.reglas;
  if (!Array.isArray(lista) || lista.length === 0) return { error: "Debe enviar al menos una regla" };

  const cambios: CambioRegla[] = [];
  const vistas = new Set<string>();
  for (let i = 0; i < lista.length; i++) {
    const n = `Fila ${i + 1}`;
    const fila = lista[i] as Record<string, unknown> | null;
    if (!fila || typeof fila !== "object") return { error: `${n}: formato no válido` };
    const { clave, activa, umbral, periodos, minimo } = fila;
    const propia = existentes.find((r): r is ReglaPersonalizada => esPersonalizada(r) && r.clave === clave);
    if (!esClaveRegla(clave) && !propia) return { error: `${n}: la regla no existe` };
    const id = clave as string;
    if (vistas.has(id)) return { error: `${n}: la regla está repetida` };
    vistas.add(id);
    if (typeof activa !== "boolean") return { error: `${n}: indique si la regla está activa` };

    const usa = propia ? parametrosDe(propia) : PARAMETROS_REGLA[clave as ClaveRegla];
    const umbralVacio = usa.umbralOpcional && vacio(umbral);
    if (!umbralVacio && !esUmbral(umbral)) {
      return { error: `${n}: el umbral debe estar entre 0 % y 100 %` };
    }

    if (usa.periodos) {
      if (!esEntero(periodos) || periodos < 1 || periodos > MAX_PERIODOS_REGLA) {
        return { error: `${n}: los periodos deben ser un entero entre 1 y ${MAX_PERIODOS_REGLA}` };
      }
    } else if (propia) {
      // Personalizada por profesional: periodos fijos en 1
      if (periodos !== 1) return { error: `${n}: por profesional solo se evalúa el último mes` };
    } else if (!vacio(periodos)) {
      return { error: `${n}: esta regla no usa periodos` };
    }

    if (usa.minimo) {
      if (!esEntero(minimo) || minimo < 0 || minimo > MAX_MINIMO) {
        return { error: `${n}: el mínimo debe ser un entero mayor o igual que 0` };
      }
    } else if (!vacio(minimo)) {
      return { error: `${n}: esta regla no usa mínimo` };
    }

    cambios.push({
      clave: id,
      activa,
      umbral: umbralVacio ? null : (umbral as number),
      periodos: usa.periodos || propia ? (periodos as number) : null,
      minimo: usa.minimo ? (minimo as number) : null,
    });
  }
  return { cambios };
}

/* ── Reglas personalizadas: alta ─────────────── */

export interface NuevaRegla extends CondicionRegla {
  nombre: string;
  gravedad: Gravedad;
  activa: boolean;
}

/**
 * Valida el cuerpo de POST /api/inteligencia/reglas (una personalizada).
 * `areas` = nombres de areas_servicio. Los nombres repetidos los resuelve la
 * API contra la tabla.
 */
export function validarNuevaRegla(cuerpo: unknown, areas: readonly string[]): { regla: NuevaRegla } | { error: string } {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return { error: "Formato no válido" };
  const { nombre, indicador, nivel, area, operador, umbral, periodos, minimo, gravedad, activa } = cuerpo as Record<string, unknown>;

  const limpio = typeof nombre === "string" ? nombre.trim() : "";
  if (!limpio || /[\r\n]/.test(limpio)) return { error: "Indique el nombre de la regla (una línea)" };
  if (limpio.length > MAX_NOMBRE_REGLA) return { error: `El nombre admite hasta ${MAX_NOMBRE_REGLA} caracteres` };
  if (!de(INDICADORES, indicador)) return { error: "Indicador no válido" };
  if (!de(NIVELES, nivel)) return { error: "Nivel no válido" };
  if (nivel === "profesional" && indicador !== "inasistencia") return { error: "Por profesional solo se evalúa la inasistencia" };

  const todas = area === null || area === undefined || area === "";
  if (!todas && !(typeof area === "string" && areas.includes(area))) return { error: "El área no existe" };
  if (!de(OPERADORES, operador)) return { error: "Indique si la condición es mayor que o menor que el umbral" };
  if (!esUmbral(umbral)) return { error: "El umbral debe estar entre 0 % y 100 %" };
  if (!esEntero(periodos) || periodos < 1 || periodos > MAX_PERIODOS_REGLA) {
    return { error: `Los meses seguidos deben ser un entero entre 1 y ${MAX_PERIODOS_REGLA}` };
  }
  if (nivel === "profesional" && periodos !== 1) return { error: "Por profesional solo se evalúa el último mes" };
  if (!esEntero(minimo) || minimo < 0 || minimo > MAX_MINIMO) return { error: "El mínimo debe ser un entero mayor o igual que 0" };
  if (gravedad !== "alta" && gravedad !== "media") return { error: "Indique la gravedad (alta o media)" };
  if (activa !== undefined && typeof activa !== "boolean") return { error: "Indique si la regla está activa" };

  return {
    regla: {
      nombre: limpio,
      indicador,
      nivel,
      area: todas ? null : (area as string),
      operador,
      umbral,
      periodos,
      minimo,
      gravedad,
      activa: activa ?? true,
    },
  };
}
