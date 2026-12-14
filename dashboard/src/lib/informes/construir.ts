/**
 * Constructores del modelo de informe (./modelo) a partir de las respuestas
 * de productividad, la ficha del profesional, las alertas de Inteligencia y
 * la comparación de servicios. Módulo puro: sin BD ni APIs de Node.
 */
import type { FiltrosProductividad } from "@/lib/productividad/filtros";
import { indicadores, sumarMetricas, type Indicadores } from "@/lib/productividad/metricas";
import { etiquetaConCorte, etiquetaLargaCarga } from "@/lib/productividad/periodos";
import { fmtPct, puestoEnGrupo } from "@/lib/productividad/presentacion";
import type {
  DatosComparacion,
  FilaComparacion,
  NodoServicio,
  PeriodoCarga,
  PuntoSerie,
  RespuestaFichaProfesional,
  RespuestaProductividad,
  ResumenProfesional,
} from "@/lib/productividad/tipos";
import type { RespuestaAlertas } from "@/lib/inteligencia/tipos";
import type { Novedad } from "@/lib/inteligencia/prioridades";
import type { Direccion } from "@/lib/inteligencia/proyeccion";
import type { SerieProyectada } from "@/lib/inteligencia/alertas";
import type { ParametrosComparacion } from "./comparacion";
import type { ColumnaInforme, FilaInforme, KpiInforme, ModeloInforme, SerieInforme, TablaInforme } from "./modelo";

/* ── Formatos ─────────────────────────────────── */

/** Nombre de archivo portable: partes unidas con "_", sin tildes ni símbolos. */
export function nombreArchivo(...partes: string[]): string {
  return partes
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/[^A-Za-z0-9-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const FORMATO_GENERADO = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "18/11/2026, 10:32" en hora de Colombia. */
export function fmtGenerado(fecha: Date): string {
  const p = Object.fromEntries(FORMATO_GENERADO.formatToParts(fecha).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute}`;
}

/* ── Columnas e indicadores ────────────────────── */

const INASISTENCIA = { numerador: "inasistidas", denominador: "asignadas" };
const DISPONIBILIDAD = { numerador: "disponibles", denominador: "ofertadas" };

/** Columnas de conteos y razones de cada fila (las razones se escriben como fórmula). */
const COLUMNAS_INDICADORES: ColumnaInforme[] = [
  { clave: "ofertadas", etiqueta: "Ofertadas", tipo: "entero" },
  { clave: "asignadas", etiqueta: "Asignadas", tipo: "entero" },
  { clave: "atendidas", etiqueta: "Confirmadas", tipo: "entero" },
  { clave: "inasistidas", etiqueta: "Inasistidas", tipo: "entero" },
  { clave: "pct_inasistencia", etiqueta: "% inasistencia", tipo: "porcentaje", formula: INASISTENCIA, semaforo: true },
  { clave: "disponibles", etiqueta: "Sin asignar", tipo: "entero" },
  { clave: "pct_disponibilidad", etiqueta: "% disponibilidad", tipo: "porcentaje", formula: DISPONIBILIDAD },
  { clave: "perdidas", etiqueta: "Citas perdidas", tipo: "entero" },
];

function valoresIndicadores(i: Indicadores): FilaInforme {
  return Object.fromEntries(COLUMNAS_INDICADORES.map((c) => [c.clave, i[c.clave as keyof Indicadores]]));
}

const KPIS_INDICADORES: Omit<KpiInforme, "valor" | "anterior">[] = [
  { clave: "ofertadas", etiqueta: "Citas ofertadas", tipo: "entero", variacion: "relativa" },
  { clave: "asignadas", etiqueta: "Citas asignadas", tipo: "entero", variacion: "relativa" },
  { clave: "atendidas", etiqueta: "Citas confirmadas", tipo: "entero", variacion: "relativa" },
  { clave: "inasistidas", etiqueta: "Citas inasistidas", tipo: "entero", variacion: "relativa" },
  { clave: "pct_inasistencia", etiqueta: "% inasistencia", tipo: "porcentaje", variacion: "puntos", formula: INASISTENCIA, semaforo: true },
  { clave: "disponibles", etiqueta: "Citas sin asignar", tipo: "entero", variacion: "relativa" },
  { clave: "pct_disponibilidad", etiqueta: "% disponibilidad", tipo: "porcentaje", variacion: "puntos", formula: DISPONIBILIDAD },
  { clave: "perdidas", etiqueta: "Citas perdidas (inasistidas + sin asignar)", tipo: "entero", variacion: "relativa" },
];

/**
 * Indicadores del periodo contra el anterior. Con un mes en curso (`parcial`),
 * los conteos (variación relativa) no se comparan con el mes anterior
 * completo; los porcentajes (puntos) sí.
 */
function kpisIndicadores(actual: Indicadores | null, anterior: Indicadores | null, parcial = false): KpiInforme[] {
  const de = (i: Indicadores | null, clave: string) => (i ? (i[clave as keyof Indicadores] as number | null) : null);
  return KPIS_INDICADORES.map((k) =>
    parcial && k.variacion === "relativa"
      ? { ...k, valor: de(actual, k.clave), anterior: null, variacion: null }
      : { ...k, valor: de(actual, k.clave), anterior: de(anterior, k.clave) }
  );
}

const kpiSimple = (clave: string, etiqueta: string, tipo: KpiInforme["tipo"], valor: number | null): KpiInforme => ({
  clave,
  etiqueta,
  tipo,
  valor,
  anterior: null,
  variacion: null,
});

/* ── Tablas comunes ───────────────────────────── */

function tablaAreas(datos: RespuestaProductividad): TablaInforme {
  return {
    id: "areas",
    titulo: "Por área",
    columnas: [{ clave: "area", etiqueta: "Área", tipo: "texto" }, ...COLUMNAS_INDICADORES],
    filas: datos.matriz.areas.map((a) => ({ area: a.area, ...valoresIndicadores(a) })),
    totales: true,
  };
}

const COLUMNAS_SERVICIO: ColumnaInforme[] = [
  { clave: "codigo", etiqueta: "Código", tipo: "texto" },
  { clave: "servicio", etiqueta: "Servicio", tipo: "texto" },
];

const filaServicio = (s: NodoServicio): FilaInforme => ({ codigo: s.codigo, servicio: s.nombre, ...valoresIndicadores(s) });

function tablaServicios(datos: RespuestaProductividad): TablaInforme {
  return {
    id: "servicios",
    titulo: "Por servicio",
    columnas: [{ clave: "area", etiqueta: "Área", tipo: "texto" }, ...COLUMNAS_SERVICIO, ...COLUMNAS_INDICADORES],
    filas: datos.matriz.areas.flatMap((a) => a.servicios.map((s) => ({ area: a.area, ...filaServicio(s) }))),
    totales: true,
  };
}

const COLUMNAS_PROFESIONAL: ColumnaInforme[] = [
  { clave: "documento", etiqueta: "Documento", tipo: "texto" },
  { clave: "nombre", etiqueta: "Profesional", tipo: "texto" },
  { clave: "area_principal", etiqueta: "Área principal", tipo: "texto" },
];

const filaProfesional = (p: ResumenProfesional): FilaInforme => ({
  documento: p.documento,
  nombre: p.nombre,
  area_principal: p.area_principal ?? "",
  ...valoresIndicadores(p),
});

function tablaTendencia(puntos: readonly PuntoSerie[], nota?: string): TablaInforme {
  return {
    id: "tendencia",
    titulo: "Tendencia",
    columnas: [{ clave: "periodo", etiqueta: "Periodo", tipo: "texto" }, ...COLUMNAS_INDICADORES],
    filas: puntos.map((p) => ({ periodo: p.etiqueta, ...valoresIndicadores(p) })),
    totales: false,
    nota,
  };
}

function serieTendencia(puntos: readonly PuntoSerie[]): SerieInforme {
  return {
    id: "tendencia",
    titulo: "Asignadas e inasistencia por periodo",
    etiquetas: puntos.map((p) => p.etiqueta),
    series: [
      { nombre: "Asignadas", tipo: "entero", valores: puntos.map((p) => p.asignadas) },
      { nombre: "% inasistencia", tipo: "porcentaje", valores: puntos.map((p) => p.pct_inasistencia) },
    ],
  };
}

/* ── Contexto de periodo ──────────────────────── */

function periodoDe(datos: RespuestaProductividad, clave: string | null): PeriodoCarga | null {
  return clave === null ? null : (datos.periodos.find((p) => p.clave === clave) ?? null);
}

function kpisTablero(datos: RespuestaProductividad): KpiInforme[] {
  const hay = datos.kpis.actual !== null;
  return [
    ...kpisIndicadores(datos.kpis.actual, datos.kpis.anterior, datos.kpis.parcial),
    kpiSimple("con_agenda", "Profesionales con agenda", "entero", hay ? datos.profesionales.con_agenda : null),
    kpiSimple("destacados", "Profesionales bajo la meta (≥ 50 asignadas)", "entero", hay ? datos.profesionales.destacados : null),
  ];
}

const porAsignadas = (a: ResumenProfesional, b: ResumenProfesional) => b.asignadas - a.asignadas;

/* ── Informe: lo que se ve ─────────────────────── */

/** "Exportar lo que ves": el tablero de productividad con los filtros activos. */
/** Valores de un filtro múltiple para el encabezado del informe: los primeros y "y N más". */
export const MAX_VALORES_INFORME = 5;
export function listaFiltro(valores: readonly string[], todos: string): string {
  if (valores.length === 0) return todos;
  if (valores.length <= MAX_VALORES_INFORME) return valores.join(", ");
  return `${valores.slice(0, MAX_VALORES_INFORME).join(", ")} y ${valores.length - MAX_VALORES_INFORME} más`;
}

export function informeVista(
  datos: RespuestaProductividad,
  filtros: FiltrosProductividad,
  generado: Date
): ModeloInforme {
  const periodo = periodoDe(datos, datos.periodo);
  const anterior = periodoDe(datos, datos.kpis.periodo_anterior);
  const servicios = filtros.servicios.map((c) => {
    const s = datos.opciones.servicios.find((x) => x.codigo === c);
    return `${s?.nombre ?? "Servicio"} (${c})`;
  });
  const profesionales = filtros.profesionales.map((d) => {
    const p = datos.opciones.profesionales.find((x) => x.documento === d);
    return `${p?.nombre ?? "Profesional"} (CC ${d})`;
  });

  return {
    tipo: "vista",
    meta_inasistencia: datos.meta_inasistencia,
    titulo: "Productividad de la agenda",
    subtitulo: "Oferta, asignación, inasistencia y citas perdidas por área, servicio y profesional",
    periodo: periodo ? etiquetaConCorte(periodo) : null,
    periodo_anterior: anterior?.etiqueta_larga ?? null,
    filtros: [
      { etiqueta: "Periodo", valor: periodo ? etiquetaConCorte(periodo) : "Sin cargas" },
      { etiqueta: "Área", valor: listaFiltro(filtros.areas, "Todas") },
      { etiqueta: "Servicio", valor: listaFiltro(servicios, "Todos") },
      { etiqueta: "Profesional", valor: listaFiltro(profesionales, "Todos") },
    ],
    generado: fmtGenerado(generado),
    archivo: periodo ? nombreArchivo("Productividad", periodo.etiqueta_larga) : "Productividad",
    hoja_resumen: "Resumen",
    kpis: kpisTablero(datos),
    tablas: [
      tablaAreas(datos),
      tablaServicios(datos),
      {
        id: "profesionales",
        titulo: "Por profesional",
        columnas: [...COLUMNAS_PROFESIONAL, ...COLUMNAS_INDICADORES],
        filas: [...datos.profesionales.lista].sort(porAsignadas).map(filaProfesional),
        totales: true,
      },
      tablaTendencia(datos.tendencia),
    ],
    series: [serieTendencia(datos.tendencia)],
    notas: [],
  };
}

/* ── Informe mensual ──────────────────────────── */

const NOVEDAD: Record<Novedad, string> = { nuevo: "Nuevo", empeora: "Empeora", persiste: "Persiste" };
const DIRECCION: Record<Direccion, string> = { sube: "Sube", baja: "Baja", estable: "Estable" };

function tablaPrioridades(alertas: RespuestaAlertas, periodoInforme: string | null): TablaInforme {
  const evaluado = alertas.periodo;
  const nota =
    evaluado && evaluado.clave !== periodoInforme
      ? `Prioridades evaluadas sobre ${evaluado.etiqueta_larga}, el último periodo cargado.`
      : "Cada prioridad cuenta las citas por encima de su referencia; Nuevo / Empeora / Persiste frente al periodo anterior.";
  return {
    id: "prioridades",
    titulo: "Prioridades",
    columnas: [
      { clave: "posicion", etiqueta: "N.º", tipo: "entero" },
      { clave: "prioridad", etiqueta: "Prioridad", tipo: "texto" },
      { clave: "area", etiqueta: "Área", tipo: "texto" },
      { clave: "citas", etiqueta: "Citas", tipo: "entero" },
      { clave: "referencia", etiqueta: "Referencia", tipo: "texto" },
      { clave: "profesionales", etiqueta: "Profesionales equivalentes", tipo: "decimal" },
      { clave: "novedad", etiqueta: "Novedad", tipo: "texto" },
      { clave: "citas_anterior", etiqueta: "Citas periodo anterior", tipo: "entero" },
      { clave: "revisar", etiqueta: "Qué revisar", tipo: "texto" },
      { clave: "detalle", etiqueta: "Detalle", tipo: "texto" },
    ],
    filas: alertas.prioridades.map((p, i) => ({
      posicion: i + 1,
      prioridad: p.titular,
      area: p.area ?? "",
      citas: p.citas,
      referencia: p.referencia,
      profesionales: p.profesionales,
      novedad: NOVEDAD[p.novedad],
      citas_anterior: p.citas_anterior,
      revisar: p.revisar,
      detalle: p.detalle.map((d) => d.texto).join("; "),
    })),
    totales: false,
    nota,
  };
}

function filaProyeccion(s: SerieProyectada, ambito: string): FilaInforme {
  const ultimo = s.historia.length > 0 ? s.historia[s.historia.length - 1].valor : null;
  return {
    ambito,
    area: s.area ?? s.nombre,
    nombre: s.nombre,
    pct_ultimo: ultimo,
    pct_proyectado: s.inasistencia?.valor ?? null,
    pct_min: s.inasistencia?.min ?? null,
    pct_max: s.inasistencia?.max ?? null,
    direccion: s.inasistencia ? DIRECCION[s.inasistencia.direccion] : "Sin datos suficientes",
    asignadas_ultimo: s.asignadas_ultimo,
    asignadas_proyectadas: s.asignadas ? Math.round(s.asignadas.valor) : null,
  };
}

function tablaProyeccion(alertas: RespuestaAlertas): TablaInforme {
  return {
    id: "proyeccion",
    titulo: "Proyección",
    columnas: [
      { clave: "ambito", etiqueta: "Ámbito", tipo: "texto" },
      { clave: "area", etiqueta: "Área", tipo: "texto" },
      { clave: "nombre", etiqueta: "Nombre", tipo: "texto" },
      { clave: "pct_ultimo", etiqueta: "% inasistencia último periodo", tipo: "porcentaje", semaforo: true },
      { clave: "pct_proyectado", etiqueta: "% inasistencia proyectado", tipo: "porcentaje", semaforo: true },
      { clave: "pct_min", etiqueta: "Rango mínimo", tipo: "porcentaje" },
      { clave: "pct_max", etiqueta: "Rango máximo", tipo: "porcentaje" },
      { clave: "direccion", etiqueta: "Tendencia", tipo: "texto" },
      { clave: "asignadas_ultimo", etiqueta: "Asignadas último periodo", tipo: "entero" },
      { clave: "asignadas_proyectadas", etiqueta: "Asignadas proyectadas", tipo: "entero" },
    ],
    filas: [
      ...alertas.proyeccion.areas.map((s) => filaProyeccion(s, "Área")),
      ...alertas.proyeccion.servicios.map((s) => filaProyeccion(s, "Servicio")),
    ],
    totales: false,
    nota: alertas.siguiente
      ? `Proyección de ${alertas.siguiente.etiqueta_larga} con la tendencia de los últimos periodos (rango = error medio del método).`
      : "Sin periodos suficientes para proyectar.",
  };
}

/**
 * Informe mensual de citas para gerencia y líderes: indicadores del periodo
 * contra el anterior, tendencia de 12 periodos, detalle por área y servicio,
 * ranking de profesionales y, si hay acceso a Inteligencia, prioridades y
 * proyección. `alertas` null = sin acceso: esas hojas se omiten.
 */
export function informeMensual(
  datos: RespuestaProductividad,
  alertas: RespuestaAlertas | null,
  generado: Date
): ModeloInforme {
  const periodo = periodoDe(datos, datos.periodo);
  const anterior = periodoDe(datos, datos.kpis.periodo_anterior);
  const ranking = [...datos.profesionales.lista].sort((a, b) => b.inasistidas - a.inasistidas || porAsignadas(a, b));

  const tablas: TablaInforme[] = [
    tablaAreas(datos),
    tablaServicios(datos),
    {
      id: "profesionales",
      titulo: "Por profesional",
      columnas: [{ clave: "posicion", etiqueta: "Posición", tipo: "entero" }, ...COLUMNAS_PROFESIONAL, ...COLUMNAS_INDICADORES],
      filas: ranking.map((p, i) => ({ posicion: i + 1, ...filaProfesional(p) })),
      totales: true,
      nota: "Ordenado de más a menos citas inasistidas.",
    },
    tablaTendencia(datos.kpis.serie, "Hasta 12 periodos que terminan en el del informe."),
  ];
  if (alertas) tablas.push(tablaPrioridades(alertas, datos.periodo), tablaProyeccion(alertas));

  return {
    tipo: "mensual",
    meta_inasistencia: datos.meta_inasistencia,
    titulo: "Informe mensual de citas",
    subtitulo: "Indicadores de la agenda, prioridades y proyección para gerencia y líderes",
    periodo: periodo ? etiquetaConCorte(periodo) : null,
    periodo_anterior: anterior?.etiqueta_larga ?? null,
    filtros: [
      { etiqueta: "Periodo", valor: periodo ? etiquetaConCorte(periodo) : "Sin cargas" },
      { etiqueta: "Comparado con", valor: anterior?.etiqueta_larga ?? "Sin periodo anterior" },
    ],
    generado: fmtGenerado(generado),
    archivo: periodo ? nombreArchivo("Informe mensual", periodo.etiqueta_larga) : "Informe_mensual",
    hoja_resumen: "Resumen",
    kpis: kpisTablero(datos),
    tablas,
    series: [serieTendencia(datos.kpis.serie)],
    notas: alertas ? [] : ["Prioridades y proyección omitidas: requieren acceso a Inteligencia."],
  };
}

/* ── Ficha del profesional ────────────────────── */

/** "Puesto 9 de 9 en LABORATORIO TOMA DE MUESTRA; mediana del grupo 12,0 %." o por qué no hay puesto. */
function notaComparacion(ficha: RespuestaFichaProfesional): string[] {
  const c = ficha.comparacion;
  if (!c) return [];
  if (c.puesto === null) return ["Sin comparación: el profesional tiene menos de 50 citas asignadas."];
  return [`${puestoEnGrupo(c.puesto, c.total, ficha.grupo_pares)}; mediana del grupo ${fmtPct(c.mediana)}.`];
}

/** Ficha individual: indicadores del periodo, institución, puesto entre pares, servicios y tendencia. */
export function informeFicha(ficha: RespuestaFichaProfesional, generado: Date): ModeloInforme {
  const c = ficha.comparacion;
  const i = ficha.tendencia.findIndex((p) => p.clave === ficha.periodo);
  const previo = i > 0 ? ficha.tendencia[i - 1] : null;
  const a = ficha.actual;
  const etiquetaPeriodo =
    ficha.etiqueta_periodo === null ? null : etiquetaConCorte({ etiqueta_larga: ficha.etiqueta_periodo, corte: ficha.corte });

  return {
    tipo: "ficha",
    meta_inasistencia: ficha.meta_inasistencia,
    titulo: "Ficha del profesional",
    subtitulo: [ficha.nombre, `CC ${ficha.documento}`, ficha.area_principal].filter(Boolean).join(" · "),
    periodo: etiquetaPeriodo,
    periodo_anterior: previo?.etiqueta ?? null,
    filtros: [{ etiqueta: "Periodo", valor: etiquetaPeriodo ?? "Sin cargas" }],
    generado: fmtGenerado(generado),
    archivo: nombreArchivo("Ficha", ficha.documento, ficha.etiqueta_periodo ?? ""),
    hoja_resumen: "Ficha",
    kpis: [
      ...kpisIndicadores(a, previo, ficha.corte !== null),
      kpiSimple("confirmadas", "Citas confirmadas", "entero", a?.confirmadas ?? null),
      kpiSimple("institucion", "% inasistencia de la institución", "porcentaje", ficha.institucion.pct_inasistencia),
      kpiSimple("puesto", "Puesto entre pares (1 = menor inasistencia)", "entero", c?.puesto ?? null),
      kpiSimple("pares", "Profesionales comparados (≥ 50 asignadas)", "entero", c?.total ?? null),
    ],
    tablas: [
      {
        id: "servicios",
        titulo: "Servicios",
        columnas: [...COLUMNAS_SERVICIO, ...COLUMNAS_INDICADORES],
        filas: ficha.servicios.map(filaServicio),
        totales: true,
      },
      tablaTendencia(ficha.tendencia),
    ],
    series: [serieTendencia(ficha.tendencia)],
    notas: notaComparacion(ficha),
  };
}

/* ── Comparación de servicios ─────────────────── */

export interface ResumenComparacion {
  /** Meses cargados del rango, en orden. */
  periodos: PeriodoCarga[];
  grupos: {
    nombre: string;
    servicios: string[];
    total: Indicadores;
    /** Uno por periodo, en el orden de `periodos`. */
    porMes: Indicadores[];
  }[];
  /** Servicios de cada grupo (en el orden de los grupos), de más a menos asignadas. */
  servicios: { grupo: number; codigo: string; nombre: string; total: Indicadores }[];
  /** Profesionales con asignadas en los grupos, de más a menos asignadas (a igual total, por nombre). */
  profesionales: { documento: string; nombre: string; porGrupo: Indicadores[]; asignadas: number; atendidas: number }[];
}

const sumar = (filas: readonly FilaComparacion[]) => indicadores(sumarMetricas(filas));
const participacion = (parte: number, total: number) => (total > 0 ? parte / total : null);

/** Totales de cada grupo en el rango y mes a mes, por servicio y por profesional (los comparten el modelo y las gráficas del PDF). */
export function resumirComparacion(datos: DatosComparacion, p: ParametrosComparacion): ResumenComparacion {
  const claves = new Set(datos.periodos.map((x) => x.clave));
  const filas = datos.filas.filter((f) => claves.has(f.periodo));
  const delGrupo = p.grupos.map((g) => filas.filter((f) => g.servicios.includes(f.codigo_servicio)));
  const nombreServicio = (c: string) => datos.servicios.find((s) => s.codigo === c)?.nombre ?? `Servicio ${c}`;

  const servicios = p.grupos.flatMap((g, i) =>
    g.servicios
      .map((codigo) => ({ grupo: i, codigo, nombre: nombreServicio(codigo), total: sumar(filas.filter((f) => f.codigo_servicio === codigo)) }))
      .sort((a, b) => b.total.asignadas - a.total.asignadas)
  );

  const porProfesional = new Map<string, { nombre: string; filas: FilaComparacion[] }>();
  for (const f of filas) {
    const acumulado = porProfesional.get(f.documento) ?? { nombre: f.nombre, filas: [] };
    acumulado.filas.push(f);
    porProfesional.set(f.documento, acumulado);
  }
  const profesionales = Array.from(porProfesional, ([documento, x]) => {
    const porGrupo = p.grupos.map((g) => sumar(x.filas.filter((f) => g.servicios.includes(f.codigo_servicio))));
    return {
      documento,
      nombre: x.nombre,
      porGrupo,
      asignadas: porGrupo.reduce((s, g) => s + g.asignadas, 0),
      atendidas: porGrupo.reduce((s, g) => s + g.atendidas, 0),
    };
  })
    .filter((x) => x.asignadas > 0)
    .sort((a, b) => b.asignadas - a.asignadas || a.nombre.localeCompare(b.nombre));

  return {
    periodos: datos.periodos,
    grupos: p.grupos.map((g, i) => ({
      nombre: g.nombre,
      servicios: g.servicios,
      total: sumar(delGrupo[i]),
      porMes: datos.periodos.map((m) => sumar(delGrupo[i].filter((f) => f.periodo === m.clave))),
    })),
    servicios,
    profesionales,
  };
}

const KPIS_GRUPO: { clave: string; etiqueta: string; tipo: KpiInforme["tipo"]; semaforo?: boolean }[] = [
  { clave: "ofertadas", etiqueta: "Citas ofertadas", tipo: "entero" },
  { clave: "asignadas", etiqueta: "Citas asignadas", tipo: "entero" },
  { clave: "atendidas", etiqueta: "Citas confirmadas", tipo: "entero" },
  { clave: "inasistidas", etiqueta: "Citas inasistidas", tipo: "entero" },
  { clave: "pct_inasistencia", etiqueta: "% inasistencia", tipo: "porcentaje", semaforo: true },
  { clave: "pct_disponibilidad", etiqueta: "% disponibilidad", tipo: "porcentaje" },
  { clave: "participacion", etiqueta: "Participación en asignadas", tipo: "porcentaje" },
];

/** Indicadores de cada grupo en el rango (g1_…, g2_…); el % de inasistencia, como fórmula. */
function kpisComparacion(r: ResumenComparacion): KpiInforme[] {
  const asignadas = r.grupos.reduce((s, g) => s + g.total.asignadas, 0);
  return r.grupos.flatMap((g, i) => {
    const n = `g${i + 1}_`;
    const valores: Record<string, number | null> = { ...g.total, participacion: participacion(g.total.asignadas, asignadas) };
    return KPIS_GRUPO.map(({ clave, etiqueta, tipo, semaforo }) => ({
      ...kpiSimple(`${n}${clave}`, `${g.nombre} · ${etiqueta}`, tipo, valores[clave]),
      ...(clave === "pct_inasistencia" ? { formula: { numerador: `${n}inasistidas`, denominador: `${n}asignadas` }, semaforo } : {}),
    }));
  });
}

const COLUMNA_PARTICIPACION: ColumnaInforme = { clave: "participacion", etiqueta: "Participación", tipo: "porcentaje" };

function tablasComparacion(r: ResumenComparacion): TablaInforme[] {
  const asignadas = r.grupos.reduce((s, g) => s + g.total.asignadas, 0);

  const resumen: TablaInforme = {
    id: "resumen",
    titulo: "Resumen por grupo",
    columnas: [
      { clave: "grupo", etiqueta: "Grupo", tipo: "texto" },
      { clave: "servicios", etiqueta: "Servicios", tipo: "texto" },
      ...COLUMNAS_INDICADORES,
      COLUMNA_PARTICIPACION,
    ],
    filas: r.grupos.map((g) => ({
      grupo: g.nombre,
      servicios: g.servicios.join(", "),
      ...valoresIndicadores(g.total),
      participacion: participacion(g.total.asignadas, asignadas),
    })),
    totales: true,
    nota: "Participación = asignadas del grupo ÷ asignadas de todos los grupos comparados.",
  };

  const mesAMes: TablaInforme = {
    id: "mes_a_mes",
    titulo: "Mes a mes",
    columnas: [
      { clave: "periodo", etiqueta: "Periodo", tipo: "texto" },
      { clave: "grupo", etiqueta: "Grupo", tipo: "texto" },
      ...COLUMNAS_INDICADORES,
      COLUMNA_PARTICIPACION,
    ],
    filas: r.periodos.flatMap((m, j) => {
      const delMes = r.grupos.reduce((s, g) => s + g.porMes[j].asignadas, 0);
      return r.grupos.map((g) => ({
        periodo: etiquetaConCorte(m),
        grupo: g.nombre,
        ...valoresIndicadores(g.porMes[j]),
        participacion: participacion(g.porMes[j].asignadas, delMes),
      }));
    }),
    totales: false,
    nota: "Participación = asignadas del grupo ÷ asignadas de los grupos comparados en el mes.",
  };

  const servicios: TablaInforme = {
    id: "servicios",
    titulo: "Detalle por servicio",
    columnas: [{ clave: "grupo", etiqueta: "Grupo", tipo: "texto" }, ...COLUMNAS_SERVICIO, ...COLUMNAS_INDICADORES],
    filas: r.servicios.map(({ grupo, codigo, nombre, total }) => ({
      grupo: r.grupos[grupo].nombre,
      codigo,
      servicio: nombre,
      ...valoresIndicadores(total),
    })),
    totales: true,
  };

  // Profesionales: asignadas y confirmadas de cada grupo lado a lado
  const profesionales = r.profesionales.map((x) => {
    const fila: FilaInforme = { documento: x.documento, nombre: x.nombre };
    x.porGrupo.forEach((ind, i) => {
      fila[`g${i + 1}_asignadas`] = ind.asignadas;
      fila[`g${i + 1}_atendidas`] = ind.atendidas;
    });
    fila.total_asignadas = x.asignadas;
    fila.total_atendidas = x.atendidas;
    x.porGrupo.forEach((ind, i) => (fila[`g${i + 1}_pct`] = participacion(ind.asignadas, x.asignadas)));
    return fila;
  });

  const columnasGrupo = r.grupos.flatMap((g, i): ColumnaInforme[] => [
    { clave: `g${i + 1}_asignadas`, etiqueta: `Asignadas · ${g.nombre}`, tipo: "entero" },
    { clave: `g${i + 1}_atendidas`, etiqueta: `Confirmadas · ${g.nombre}`, tipo: "entero" },
  ]);
  const columnasPct = r.grupos.map((g, i): ColumnaInforme => ({
    clave: `g${i + 1}_pct`,
    etiqueta: `% ${g.nombre}`,
    tipo: "porcentaje",
    formula: { numerador: `g${i + 1}_asignadas`, denominador: "total_asignadas" },
  }));

  return [
    resumen,
    mesAMes,
    servicios,
    {
      id: "profesionales",
      titulo: "Por profesional",
      columnas: [
        { clave: "documento", etiqueta: "Documento", tipo: "texto" },
        { clave: "nombre", etiqueta: "Profesional", tipo: "texto" },
        ...columnasGrupo,
        { clave: "total_asignadas", etiqueta: "Asignadas · total", tipo: "entero" },
        { clave: "total_atendidas", etiqueta: "Confirmadas · total", tipo: "entero" },
        ...columnasPct,
      ],
      filas: profesionales,
      totales: true,
      nota: "Profesionales con al menos una cita asignada en los grupos comparados, de más a menos asignadas.",
    },
  ];
}

/** Notas del rango: meses en curso y meses del calendario sin carga. */
function notasComparacion(datos: DatosComparacion, p: ParametrosComparacion): string[] {
  const notas = datos.periodos
    .filter((m) => m.parcial)
    .map((m) => `${m.etiqueta_larga} es un mes en curso (${m.corte}): sus conteos no se comparan con los de un mes completo.`);
  const cargados = new Set(datos.periodos.map((m) => m.clave));
  const faltantes: string[] = [];
  for (let c = Number(p.desde); c <= Number(p.hasta); c = c % 100 === 12 ? c + 89 : c + 1) {
    if (!cargados.has(String(c))) faltantes.push(etiquetaLargaCarga({ periodo: c }));
  }
  if (faltantes.length > 0) notas.push(`Meses sin carga dentro del rango: ${faltantes.join(", ")}.`);
  return notas;
}

/**
 * Comparación de servicios: de 2 a 4 grupos de servicios en un rango de
 * meses, con indicadores por grupo, mes a mes, por servicio y por profesional.
 */
export function informeComparacion(datos: DatosComparacion, p: ParametrosComparacion, generado: Date): ModeloInforme {
  const r = resumirComparacion(datos, p);
  const desde = etiquetaLargaCarga({ periodo: Number(p.desde) });
  const hasta = etiquetaLargaCarga({ periodo: Number(p.hasta) });
  const rango = p.desde === p.hasta ? desde : `${desde} – ${hasta}`;
  const corte = datos.periodos.find((m) => m.clave === p.hasta)?.corte ?? null;
  const periodo = etiquetaConCorte({ etiqueta_larga: rango, corte });
  const nombreServicio = (c: string) => `${datos.servicios.find((s) => s.codigo === c)?.nombre ?? "Servicio"} (${c})`;

  return {
    tipo: "comparacion",
    meta_inasistencia: datos.meta_inasistencia,
    titulo: "Comparación de servicios",
    subtitulo: `${p.grupos.map((g) => g.nombre).join(" vs ")} · ${rango}`,
    periodo,
    periodo_anterior: null,
    filtros: [
      { etiqueta: "Periodo", valor: periodo },
      { etiqueta: "Meses", valor: String(datos.periodos.length) },
      ...p.grupos.map((g) => ({ etiqueta: `Grupo «${g.nombre}»`, valor: listaFiltro(g.servicios.map(nombreServicio), "") })),
    ],
    generado: fmtGenerado(generado),
    archivo: nombreArchivo("Comparación servicios", desde, ...(p.desde === p.hasta ? [] : [hasta])),
    hoja_resumen: "Resumen",
    kpis: kpisComparacion(r),
    tablas: tablasComparacion(r),
    series: [
      {
        id: "mes_a_mes",
        titulo: "Asignadas por mes y grupo",
        etiquetas: r.periodos.map((m) => m.etiqueta),
        series: r.grupos.map((g) => ({ nombre: g.nombre, tipo: "entero", valores: g.porMes.map((x) => x.asignadas) })),
      },
    ],
    notas: notasComparacion(datos, p),
  };
}
