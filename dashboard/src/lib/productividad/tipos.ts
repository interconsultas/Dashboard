/** Contrato de GET /api/productividad. */
import type { OpcionServicio } from "./filtros";
import type { Indicadores, Metricas } from "./metricas";

/** Un mes cargado: acumulado desde el día 1 hasta fecha_final (la fecha de corte). */
export interface PeriodoCarga {
  /** YYYYMM; es el valor del filtro `periodo`. */
  clave: string;
  /** "Oct 2026" */
  etiqueta: string;
  /** "Octubre 2026" */
  etiqueta_larga: string;
  fecha_inicial: string;
  fecha_final: string;
  /** La carga no llega al último día del mes (mes en curso). */
  parcial: boolean;
  /** "acumulado al 12 dic" si es parcial; null con el mes completo. */
  corte: string | null;
}

export interface PuntoSerie extends Indicadores {
  clave: string;
  etiqueta: string;
  /** Mes en curso (carga que no llega al último día del mes). */
  parcial?: boolean;
}

export interface NodoServicio extends Indicadores {
  codigo: string;
  nombre: string;
}

export interface NodoArea extends Indicadores {
  area: string;
  servicios: NodoServicio[];
}

export interface CeldaCalor {
  area: string;
  clave: string;
  pct_inasistencia: number;
  inasistidas: number;
  asignadas: number;
}

export interface ResumenProfesional extends Indicadores {
  documento: string;
  nombre: string;
  area_principal: string | null;
}

export interface Embudo {
  ofertadas: number;
  asignadas: number;
  atendidas: number;
  disponibles: number;
  inasistidas: number;
}

export interface RespuestaProductividad {
  /** Meta de inasistencia del año del periodo seleccionado (fracción; lib/metas). */
  meta_inasistencia: number;
  /** Meses cargados en orden cronológico. */
  periodos: PeriodoCarga[];
  /** Clave del periodo seleccionado; null si no hay cargas. */
  periodo: string | null;
  opciones: {
    areas: string[];
    /** Color guardado de cada área (solo las que tienen; las demás van en gris). */
    colores_area: Record<string, string>;
    servicios: OpcionServicio[];
    /** Profesionales con filas en la carga seleccionada (para el buscador). */
    profesionales: { documento: string; nombre: string }[];
  };
  kpis: {
    actual: Indicadores | null;
    anterior: Indicadores | null;
    periodo_anterior: string | null;
    /**
     * El periodo seleccionado es un mes en curso: sus conteos no se comparan
     * con el mes anterior (solo los porcentajes).
     */
    parcial: boolean;
    /** Hasta 12 periodos que terminan en el seleccionado (sparklines). */
    serie: PuntoSerie[];
  };
  /** Hasta 12 periodos que terminan en el seleccionado. */
  tendencia: PuntoSerie[];
  embudo: Embudo | null;
  mapa_calor: { areas: string[]; periodos: { clave: string; etiqueta: string }[]; celdas: CeldaCalor[] };
  /** Citas perdidas área → servicio (solo nodos con citas perdidas). */
  arbol: NodoArea[];
  matriz: { areas: NodoArea[]; total: Indicadores | null };
  profesionales: {
    con_agenda: number;
    /** Con ≥ 50 asignadas y % de inasistencia bajo la meta. */
    destacados: number;
    /** Totales por profesional (base del dispersograma, el Pareto y la ficha). */
    lista: ResumenProfesional[];
  };
}

/** Un compañero del grupo de pares (≥ 50 asignadas). */
export interface CompaneroPar {
  documento: string;
  nombre: string;
  pct_inasistencia: number;
  asignadas: number;
}

/**
 * % de inasistencia del profesional frente a su grupo de pares. Solo cuentan
 * quienes tienen ≥ 50 asignadas.
 */
export interface ComparacionPares {
  /** Los demás miembros del grupo, de menor a mayor inasistencia (a igualdad, por nombre). */
  companeros: CompaneroPar[];
  /** Su % de inasistencia; null con menos de 50 asignadas. */
  propio: number | null;
  /** Puesto por inasistencia ascendente, él incluido (1 = menor; empates comparten el mejor); null sin valor propio. */
  puesto: number | null;
  /** Profesionales comparados, él incluido si tiene ≥ 50 asignadas. */
  total: number;
  /** Mediana del grupo, él incluido; null sin profesionales comparados. */
  mediana: number | null;
}

/** Contrato de GET /api/productividad/profesional (ficha individual). */
export interface RespuestaFichaProfesional {
  documento: string;
  /** Meta de inasistencia del año del periodo seleccionado (fracción). */
  meta_inasistencia: number;
  nombre: string;
  /** Área principal en el periodo seleccionado; null si no tuvo agenda. */
  area_principal: string | null;
  /** Clave del periodo seleccionado; null si no hay cargas. */
  periodo: string | null;
  /** "Diciembre 2026" */
  etiqueta_periodo: string | null;
  /** "acumulado al 12 dic" si el mes seleccionado está en curso; null si está completo. */
  corte: string | null;
  /** Totales del profesional en el periodo (con los filtros de área y servicio). */
  actual: Indicadores | null;
  /** Todos los profesionales del periodo con los mismos filtros. */
  institucion: { pct_inasistencia: number | null };
  /** % de pares con mayor inasistencia; null con menos de 50 asignadas. */
  percentil: number | null;
  /** Profesionales con ≥ 50 asignadas contra los que se calcula el percentil. */
  pares: number;
  /**
   * Grupo de comparación: quienes comparten su servicio principal o, si son
   * menos de 5, su área. null sin totales en el periodo.
   */
  grupo_pares: { tipo: "servicio" | "area"; nombre: string } | null;
  /** Comparación con su grupo de pares; null sin totales en el periodo. */
  comparacion: ComparacionPares | null;
  /** Servicios del periodo, de más a menos asignadas. */
  servicios: NodoServicio[];
  /** Hasta 12 periodos cargados que terminan en el seleccionado. */
  tendencia: PuntoSerie[];
}

/** Sumas de un servicio para un profesional en un mes (informe de comparación de servicios). */
export interface FilaComparacion extends Metricas {
  /** YYYYMM */
  periodo: string;
  codigo_servicio: string;
  documento: string;
  nombre: string;
}

/** Datos del informe de comparación de servicios (lib/productividad/consultas consultarComparacion). */
export interface DatosComparacion {
  /** Meta de inasistencia del año del mes final (fracción). */
  meta_inasistencia: number;
  /** Meses cargados dentro del rango, en orden cronológico. */
  periodos: PeriodoCarga[];
  /** Catálogo de los servicios pedidos. */
  servicios: OpcionServicio[];
  filas: FilaComparacion[];
}
