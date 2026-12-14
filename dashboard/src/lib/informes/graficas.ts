/**
 * Gráficas de los informes en PDF.
 *
 * El servidor manda los datos crudos de cada gráfica (`DatosGraficas`, JSON)
 * junto al modelo; el navegador arma las opciones con los mismos
 * constructores del tablero (lib/productividad/graficas) y las convierte en
 * imagen: la gráfica que ya está en pantalla se captura tal cual y la que no,
 * se dibuja fuera de pantalla. Aquí van las gráficas de cada tipo; el
 * registro (./registro graficasPdf) elige la que corresponde. Módulo puro.
 */
import {
  opcionesComparacionGrupos,
  opcionesEmbudo,
  opcionesServiciosFicha,
  opcionesTendenciaFicha,
} from "@/lib/productividad/graficas";
import type { ParametrosComparacion } from "./comparacion";
import {
  etiquetasMes,
  opcionesIndicadoresGrupo,
  opcionesInasistenciaMes,
  opcionesParticipacion,
  opcionesParticipacionMes,
  opcionesProfesionalesComparacion,
  opcionesServiciosComparacion,
  altoServicios,
  ANCHO_COMPLETO,
  type GrupoGrafica,
  type IdGraficaComparacion,
  type ProfesionalGrafica,
  type ServicioGrafica,
} from "./graficasComparacion";
import { resumirComparacion } from "./construir";
import type {
  DatosComparacion,
  Embudo,
  NodoServicio,
  PuntoSerie,
  RespuestaFichaProfesional,
  RespuestaProductividad,
} from "@/lib/productividad/tipos";

export type DatosGraficas =
  | { tipo: "vista"; tendencia: PuntoSerie[]; seleccionado: string | null; meta: number; embudo: Embudo | null }
  | { tipo: "mensual"; tendencia: PuntoSerie[]; seleccionado: string | null; meta: number }
  | { tipo: "ficha"; tendencia: PuntoSerie[]; seleccionado: string | null; meta: number; servicios: NodoServicio[] }
  | {
      tipo: "comparacion";
      /** Meta de inasistencia del año del mes final (fracción). */
      meta: number;
      etiquetas: string[];
      parciales: boolean[];
      grupos: GrupoGrafica[];
      /** Todos los servicios; la gráfica dibuja los de más asignadas. */
      servicios: ServicioGrafica[];
      /** Todos los profesionales con asignadas, de más a menos. */
      profesionales: ProfesionalGrafica[];
    };

/** Los datos de la gráfica de un tipo de informe. */
export type DatosGraficasDe<T extends DatosGraficas["tipo"]> = Extract<DatosGraficas, { tipo: T }>;

export const datosGraficasVista = (d: RespuestaProductividad): DatosGraficas => ({
  tipo: "vista",
  tendencia: d.tendencia,
  seleccionado: d.periodo,
  meta: d.meta_inasistencia,
  embudo: d.embudo,
});

export const datosGraficasMensual = (d: RespuestaProductividad): DatosGraficas => ({
  tipo: "mensual",
  tendencia: d.kpis.serie,
  seleccionado: d.periodo,
  meta: d.meta_inasistencia,
});

export const datosGraficasFicha = (f: RespuestaFichaProfesional): DatosGraficas => ({
  tipo: "ficha",
  tendencia: f.tendencia,
  seleccionado: f.periodo,
  meta: f.meta_inasistencia,
  servicios: f.servicios,
});

export const datosGraficasComparacion = (d: DatosComparacion, p: ParametrosComparacion): DatosGraficas => {
  const r = resumirComparacion(d, p);
  return {
    tipo: "comparacion",
    meta: d.meta_inasistencia,
    etiquetas: r.periodos.map((m) => m.etiqueta),
    parciales: r.periodos.map((m) => m.parcial),
    grupos: r.grupos.map((g) => ({
      nombre: g.nombre,
      asignadas: g.porMes.map((x) => x.asignadas),
      inasistencia: g.porMes.map((x) => x.pct_inasistencia),
      total: {
        asignadas: g.total.asignadas,
        inasistidas: g.total.inasistidas,
        pct_inasistencia: g.total.pct_inasistencia,
        pct_disponibilidad: g.total.pct_disponibilidad,
      },
    })),
    servicios: r.servicios.map((s) => ({
      codigo: s.codigo,
      nombre: s.nombre,
      grupo: s.grupo,
      asignadas: s.total.asignadas,
      pct_inasistencia: s.total.pct_inasistencia,
    })),
    profesionales: r.profesionales.map((x) => ({ nombre: x.nombre, asignadas: x.porGrupo.map((g) => g.asignadas) })),
  };
};

export interface GraficaPdf {
  /** Sección del documento donde va. */
  id: "tendencia" | "embudo" | "servicios" | IdGraficaComparacion;
  titulo: string;
  /** Etiqueta (aria-label) de la misma gráfica en pantalla, si la hay: se captura de ahí. */
  enPantalla: string | null;
  /** Opción de ECharts para dibujarla fuera de pantalla. */
  opcion: object;
  /** Tamaño del lienzo fuera de pantalla, en px CSS. */
  ancho: number;
  alto: number;
}

const sinAnimacion = (o: object) => ({ ...o, animation: false });

/** Lienzo de la tendencia: la del mensual ocupa todo el ancho de la portada y es más apaisada. */
const LIENZO_TENDENCIA = { normal: { ancho: 900, alto: 300 }, ancha: { ancho: 1300, alto: 280 } };

function tendencia(
  serie: PuntoSerie[],
  seleccionado: string | null,
  meta: number,
  enPantalla: string | null,
  lienzo = LIENZO_TENDENCIA.normal
): GraficaPdf[] {
  if (serie.length === 0) return [];
  return [
    {
      id: "tendencia",
      titulo: "Inasistencia por periodo",
      enPantalla,
      opcion: sinAnimacion(opcionesTendenciaFicha(serie, seleccionado, meta)),
      ...lienzo,
    },
  ];
}

/* ── Gráficas de cada tipo, en el orden en que aparecen ── */

export function graficasVista(d: DatosGraficasDe<"vista">): GraficaPdf[] {
  const graficas = tendencia(d.tendencia, d.seleccionado, d.meta, "Tendencia del % de inasistencia");
  if (d.embudo && d.embudo.ofertadas > 0) {
    graficas.push({
      id: "embudo",
      titulo: "A dónde va la agenda",
      enPantalla: "A dónde va la agenda",
      opcion: sinAnimacion(opcionesEmbudo(d.embudo, d.meta)),
      ancho: 560,
      alto: 300,
    });
  }
  return graficas;
}

export function graficasMensual(d: DatosGraficasDe<"mensual">): GraficaPdf[] {
  return tendencia(d.tendencia, d.seleccionado, d.meta, null, LIENZO_TENDENCIA.ancha);
}

export function graficasFicha(d: DatosGraficasDe<"ficha">): GraficaPdf[] {
  const graficas: GraficaPdf[] = [];
  if (d.servicios.length > 0) {
    graficas.push({
      id: "servicios",
      titulo: "Servicios que atiende",
      enPantalla: "Servicios del profesional",
      opcion: sinAnimacion(opcionesServiciosFicha(d.servicios)),
      ancho: 640,
      alto: Math.max(160, d.servicios.length * 38 + 50),
    });
  }
  return [...graficas, ...tendencia(d.tendencia, d.seleccionado, d.meta, "Tendencia de inasistencia del profesional")];
}

/**
 * Lienzos de la comparación (A4 horizontal): de media página las que van lado
 * a lado y de página completa las demás, con la proporción de su caja en el
 * documento (components/informes/pdf/Documentos DocumentoComparacion).
 */
export const LIENZOS_COMPARACION = {
  resumen: { ancho: 740, alto: 320 },
  mesAMes: { ancho: 1300, alto: 230 },
  mensual: { ancho: 700, alto: 356 },
  profesionales: { ancho: ANCHO_COMPLETO.lienzo, alto: 620 },
} as const;

/** La línea de asignadas por mes del tablero, con letra y márgenes para página completa y el mes en curso marcado en el eje. */
function asignadasPorMesPdf(d: DatosGraficasDe<"comparacion">) {
  const base = opcionesComparacionGrupos(etiquetasMes(d.etiquetas, d.parciales), d.grupos, d.parciales);
  return {
    ...base,
    grid: { left: 64, right: 24, top: 40, bottom: 50 },
    legend: { ...base.legend, itemWidth: 16, itemHeight: 11, textStyle: { fontSize: 15 } },
    xAxis: { ...base.xAxis, axisLabel: { fontSize: 14.5 } },
    yAxis: { ...base.yAxis, axisLabel: { ...base.yAxis.axisLabel, fontSize: 14.5 } },
    series: base.series.map((s) => ({ ...s, symbolSize: 9, lineStyle: { ...s.lineStyle, width: 2.5 } })),
  };
}

/** Todas se dibujan fuera de pantalla: el informe no tiene gráficas en el tablero. */
export function graficasComparacion(d: DatosGraficasDe<"comparacion">): GraficaPdf[] {
  if (d.etiquetas.length === 0) return [];
  const nombres = d.grupos.map((g) => g.nombre);
  const L = LIENZOS_COMPARACION;
  const grafica = (id: GraficaPdf["id"], titulo: string, opcion: object, lienzo: { ancho: number; alto: number }): GraficaPdf => ({
    id,
    titulo,
    enPantalla: null,
    opcion: sinAnimacion(opcion),
    ...lienzo,
  });

  const graficas = [
    grafica("participacion", "Participación en citas asignadas", opcionesParticipacion(d.grupos), L.resumen),
    grafica("indicadores", "Indicadores por grupo", opcionesIndicadoresGrupo(d.grupos, d.meta), L.resumen),
    grafica("mes_a_mes", "Citas asignadas por mes", asignadasPorMesPdf(d), L.mesAMes),
    grafica("participacion_mes", "Participación por mes", opcionesParticipacionMes(d.etiquetas, d.grupos, d.parciales), L.mensual),
    grafica("inasistencia_mes", "% de inasistencia por mes", opcionesInasistenciaMes(d.etiquetas, d.grupos, d.parciales, d.meta), L.mensual),
    grafica("servicios", "Citas asignadas por servicio", opcionesServiciosComparacion(d.servicios, nombres), {
      ancho: ANCHO_COMPLETO.lienzo,
      alto: altoServicios(d.servicios.length).lienzo,
    }),
  ];
  if (d.profesionales.length > 0) {
    graficas.push(grafica("profesionales", "Profesionales", opcionesProfesionalesComparacion(d.profesionales, nombres), L.profesionales));
  }
  return graficas;
}
