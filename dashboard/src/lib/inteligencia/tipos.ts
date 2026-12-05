/** Respuestas de GET /api/inteligencia/grafo. */
import type { Atribucion } from "@/lib/cumplimiento/config";
import type { PeriodoCarga } from "@/lib/productividad/tipos";
import type { Esquema, ResultadoBusqueda, Vecindario } from "./grafo";
import type { ResultadoAlertas } from "./alertas";
import type { Prioridad } from "./prioridades";
import type { ReglaAlerta } from "./reglas";

export interface ContextoGrafo {
  /** Carga (mes) consultada; null si no hay cargas de citas. */
  periodo: PeriodoCarga | null;
  /** Meses con carga de citas, para el selector. */
  periodos: PeriodoCarga[];
  /** Mes (YYYYMM) de las autorizaciones: el de la carga. */
  periodo_autorizaciones: number | null;
  atribucion: Atribucion;
}

export interface RespuestaEsquema extends ContextoGrafo {
  modo: "esquema";
  esquema: Esquema;
}

export interface RespuestaVecindario extends ContextoGrafo {
  modo: "vecindario";
  vecindario: Vecindario;
}

export interface RespuestaBusqueda extends ContextoGrafo {
  modo: "buscar";
  resultados: ResultadoBusqueda[];
}

export type RespuestaGrafo = RespuestaEsquema | RespuestaVecindario | RespuestaBusqueda;

/** Respuesta de GET /api/inteligencia/alertas. */
export interface RespuestaAlertas extends ResultadoAlertas {
  meta: number;
  periodos_cargados: number;
  min_periodos_proyeccion: number;
  reglas: ReglaAlerta[];
  /** Vista ejecutiva: máximo 5, ordenadas (ver ./prioridades). */
  prioridades: Prioridad[];
  /** Periodo con el que se comparan las prioridades; null si no hay. */
  periodo_anterior: string | null;
  /** Citas por encima del umbral para que una prioridad cuente. */
  impacto_minimo: number;
}
