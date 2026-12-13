/**
 * Registro de los tipos de informe: qué contiene cada uno, qué parámetros
 * pide antes de descargarlo, qué tablas lleva su PDF y qué gráficas dibuja.
 * La página de informes arma su catálogo desde aquí y el PDF (./documentosPdf
 * y graficasPdf) despacha por tipo con este registro. Módulo puro.
 *
 * Lo que no puede vivir en un módulo puro también se registra por tipo, como
 * Record<TipoInforme, …>, así que TypeScript exige completarlo al agregar uno:
 *  - ./armar ARMADORES: validación de la URL, consulta a la BD y modelo.
 *  - components/informes/pdf/Documentos DOCUMENTOS: la maqueta del PDF.
 */
import {
  graficasComparacion,
  graficasFicha,
  graficasMensual,
  graficasVista,
  type DatosGraficas,
  type DatosGraficasDe,
  type GraficaPdf,
} from "./graficas";
import { textosGraficasComparacion, type TextoGrafica } from "./graficasComparacion";
import { TIPOS_INFORME, type ModeloInforme, type TipoInforme } from "./modelo";

/** Profesionales que se listan en el PDF; el Excel lleva el listado completo. */
export const LIMITE_PROFESIONALES = 25;

/** Título y nota de cada gráfica del documento, por sección. */
export type TextosGraficas = Partial<Record<GraficaPdf["id"], TextoGrafica>>;

/** Parámetros que se eligen en la página de informes. */
export type ParametroInforme = "mes" | "area" | "servicio" | "profesional" | "rango" | "grupos";

/** Una tabla del modelo en el PDF: en orden, con título propio y, si es larga, recortada. */
export interface TablaDocumento {
  id: string;
  titulo?: string;
  limite?: number;
  /** Nota cuando se recorta (mostradas, total); por defecto la genérica de presentacionPdf. */
  recorte?: (mostradas: number, total: number) => string;
}

export interface DefInforme {
  tipo: TipoInforme;
  /** Título de la tarjeta en el catálogo. */
  titulo: string;
  /** Qué contiene el informe. */
  descripcion: string;
  parametros: readonly ParametroInforme[];
  /** Aclaración visible antes de descargar. */
  aviso?: string;
  /** Qué recorta el PDF frente al Excel. */
  notaPdf?: string;
  tablasPdf: readonly TablaDocumento[];
  /** Títulos y notas de las gráficas que dependen del modelo (conteos, nombres); los demás tipos los fijan en su documento. */
  textosGraficas?(m: ModeloInforme): TextosGraficas;
  // Método (no propiedad): así la definición de un tipo, que solo recibe sus datos, cabe como DefInforme
  graficas(d: DatosGraficas): GraficaPdf[];
}

/** La definición de un tipo: sus gráficas reciben solo los datos de ese tipo. */
export type DefTipo<T extends TipoInforme> = Omit<DefInforme, "tipo" | "graficas"> & {
  tipo: T;
  graficas(d: DatosGraficasDe<T>): GraficaPdf[];
};

const topePdf = (criterio: string) =>
  `El PDF muestra los ${LIMITE_PROFESIONALES} profesionales con más ${criterio}; el Excel incluye el listado completo.`;

export const INFORMES: { readonly [T in TipoInforme]: DefTipo<T> } = {
  vista: {
    tipo: "vista",
    titulo: "Productividad",
    descripcion:
      "Indicadores del mes, tendencia, reparto de la agenda y detalle por área, servicio y profesional, con los filtros que elija.",
    parametros: ["mes", "area", "servicio", "profesional"],
    notaPdf: topePdf("citas"),
    tablasPdf: [
      { id: "areas" },
      { id: "servicios" },
      { id: "profesionales", titulo: "Profesionales con más citas asignadas", limite: LIMITE_PROFESIONALES },
    ],
    graficas: graficasVista,
  },
  mensual: {
    tipo: "mensual",
    titulo: "Informe mensual",
    descripcion:
      "Para gerencia y líderes: indicadores del mes frente al anterior, tendencia de 12 meses, áreas, servicios, ranking de profesionales y, con acceso a Inteligencia, prioridades y proyección.",
    parametros: ["mes"],
    aviso: "Incluye todas las áreas; no aplica filtros de área, servicio ni profesional.",
    notaPdf: topePdf("inasistencias"),
    tablasPdf: [
      { id: "prioridades" },
      { id: "proyeccion" },
      { id: "areas" },
      { id: "servicios" },
      { id: "profesionales", titulo: "Ranking de profesionales por citas inasistidas", limite: LIMITE_PROFESIONALES },
    ],
    graficas: graficasMensual,
  },
  ficha: {
    tipo: "ficha",
    titulo: "Ficha de profesional",
    descripcion:
      "Indicadores de un profesional en el mes, su puesto entre pares, la inasistencia de la institución, sus servicios y su tendencia.",
    parametros: ["mes", "profesional"],
    tablasPdf: [{ id: "servicios" }, { id: "tendencia" }],
    graficas: graficasFicha,
  },
  comparacion: {
    tipo: "comparacion",
    titulo: "Comparación de servicios",
    descripcion:
      "Compara de 2 a 4 grupos de servicios en un rango de meses: indicadores y participación de cada grupo, mes a mes, por servicio y por profesional.",
    parametros: ["rango", "grupos"],
    notaPdf: "El PDF resume en gráficas; el Excel incluye todas las tablas.",
    // Solo gráficas: el detalle (resumen, mes a mes, servicios, profesionales) va en el Excel
    tablasPdf: [],
    textosGraficas: textosGraficasComparacion,
    graficas: graficasComparacion,
  },
};

/** Las tarjetas de la página de informes, en orden. */
export const CATALOGO_INFORMES: readonly DefInforme[] = TIPOS_INFORME.map((t): DefInforme => INFORMES[t]);

export function esTipoInforme(valor: string): valor is TipoInforme {
  return (TIPOS_INFORME as readonly string[]).includes(valor);
}

export const MENSAJE_TIPO_INFORME = `El tipo de informe debe ser ${TIPOS_INFORME.slice(0, -1).join(", ")} o ${TIPOS_INFORME[TIPOS_INFORME.length - 1]}`;

/** Gráficas del PDF de un informe, en el orden en que aparecen. */
export function graficasPdf(d: DatosGraficas): GraficaPdf[] {
  const def: DefInforme = INFORMES[d.tipo];
  return def.graficas(d);
}
