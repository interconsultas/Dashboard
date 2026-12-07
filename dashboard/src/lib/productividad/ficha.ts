/**
 * Arma la ficha individual de un profesional (GET /api/productividad/profesional).
 *
 * Totales, servicios, tendencia, institución y percentil respetan los
 * filtros de área y servicio del tablero, igual que el punto del
 * dispersograma desde el que se abre. El filtro de profesional no aplica.
 * El percentil compara contra quienes comparten su servicio principal o, si
 * son pocos, contra su área (ver grupoDePares).
 */
import {
  cargasOrdenadas,
  ventana,
  coincide,
  serie,
  type CargaBD,
  type FilaProfesionalBD,
  type FilaServicioBD,
} from "./construir";
import type { FiltrosProductividad } from "./filtros";
import { META_INASISTENCIA_POR_DEFECTO } from "@/lib/metas/indicadores";
import { indicadores, sumarMetricas, type Indicadores, type Metricas } from "./metricas";
import { claveCarga, etiquetaCorte, etiquetaLargaCarga } from "./periodos";
import { MIN_ASIGNADAS_PERCENTIL, mediana, percentilInasistencia } from "./profesionales";
import type { CompaneroPar, ComparacionPares, NodoServicio, RespuestaFichaProfesional } from "./tipos";

/** Una fila por carga (mes) × servicio del profesional. */
export interface FilaFichaBD extends FilaServicioBD {
  nombre: string;
}

export interface EntradaFicha {
  filtros: FiltrosProductividad;
  documento: string;
  /** Carga seleccionada (resolverCarga) o null si no hay cargas. */
  carga: CargaBD | null;
  cargas: CargaBD[];
  filas: FilaFichaBD[];
  /** Todos los profesionales × servicio de la carga seleccionada. */
  pares: FilaProfesionalBD[];
  /** Meta de inasistencia del año del periodo seleccionado; por defecto 10 %. */
  metaInasistencia?: number;
}

const FILTRO_AREA_SERVICIO = { area: true, servicio: true };

/** Mínimo de pares (≥ 50 asignadas) con el mismo servicio principal para compararlo contra ellos. */
export const MIN_PARES_SERVICIO = 5;

function soloMetricas(m: Metricas): Metricas {
  return sumarMetricas([m]);
}

function serviciosDe(filas: readonly FilaServicioBD[]): NodoServicio[] {
  const porCodigo = new Map<string, { nombre: string; filas: Metricas[] }>();
  for (const r of filas) {
    const s = porCodigo.get(r.codigo_servicio) ?? { nombre: r.nombre_servicio, filas: [] };
    s.filas.push(soloMetricas(r));
    porCodigo.set(r.codigo_servicio, s);
  }
  return Array.from(porCodigo, ([codigo, s]) => ({ codigo, nombre: s.nombre, ...indicadores(sumarMetricas(s.filas)) })).sort(
    (a, b) => b.asignadas - a.asignadas || a.nombre.localeCompare(b.nombre)
  );
}

/**
 * Totales de cada profesional y su servicio principal (el de más asignadas;
 * a igualdad, el de menor código) con el área de ese servicio.
 */
function totalesPorDocumento(pares: readonly FilaProfesionalBD[]) {
  const porDocumento = new Map<string, FilaProfesionalBD[]>();
  for (const r of pares) {
    const lista = porDocumento.get(r.documento) ?? [];
    lista.push(r);
    porDocumento.set(r.documento, lista);
  }
  return Array.from(porDocumento, ([documento, filas]) => {
    const principal = [...filas].sort((a, b) => b.asignadas - a.asignadas || a.codigo_servicio.localeCompare(b.codigo_servicio))[0];
    return {
      documento,
      nombre: principal.nombre,
      servicio: principal.codigo_servicio,
      area: principal.area,
      ...indicadores(sumarMetricas(filas.map(soloMetricas))),
    };
  });
}

type TotalesProfesional = ReturnType<typeof totalesPorDocumento>[number];

const conPercentil = (t: TotalesProfesional) => t.asignadas >= MIN_ASIGNADAS_PERCENTIL;

/**
 * Pares contra los que se compara: quienes comparten su servicio principal si
 * son al menos MIN_PARES_SERVICIO (con ≥ 50 asignadas, él incluido); si no,
 * quienes tienen su servicio principal en la misma área.
 */
function grupoDePares(documento: string, totales: readonly TotalesProfesional[], nombreServicio: (codigo: string) => string) {
  const propio = totales.find((t) => t.documento === documento);
  if (!propio) return null;
  const mismoServicio = totales.filter((t) => t.servicio === propio.servicio);
  if (mismoServicio.filter(conPercentil).length >= MIN_PARES_SERVICIO) {
    return { grupo: { tipo: "servicio" as const, nombre: nombreServicio(propio.servicio) }, miembros: mismoServicio };
  }
  return { grupo: { tipo: "area" as const, nombre: propio.area }, miembros: totales.filter((t) => t.area === propio.area) };
}

/**
 * Su % de inasistencia frente al de los demás miembros del grupo con ≥ 50
 * asignadas, con su nombre (los mismos roles ven los nombres en el tablero).
 */
function compararConPares(documento: string, actual: Indicadores, miembros: readonly TotalesProfesional[]): ComparacionPares {
  const companeros: CompaneroPar[] = miembros
    .filter((t) => t.documento !== documento && conPercentil(t) && t.pct_inasistencia !== null)
    .map((t) => ({ documento: t.documento, nombre: t.nombre, pct_inasistencia: t.pct_inasistencia as number, asignadas: t.asignadas }))
    .sort((x, y) => x.pct_inasistencia - y.pct_inasistencia || x.nombre.localeCompare(y.nombre, "es"));
  const valores = companeros.map((p) => p.pct_inasistencia);
  const propio = actual.asignadas >= MIN_ASIGNADAS_PERCENTIL ? actual.pct_inasistencia : null;
  const grupo = propio === null ? valores : [...valores, propio];
  return {
    companeros,
    propio,
    puesto: propio === null ? null : 1 + valores.filter((v) => v < propio).length,
    total: grupo.length,
    mediana: mediana(grupo),
  };
}

export function construirFicha(e: EntradaFicha): RespuestaFichaProfesional | null {
  if (e.filas.length === 0) return null;
  const f: FiltrosProductividad = { ...e.filtros, profesionales: [] };
  const cargas = cargasOrdenadas(e.cargas);

  const propias = e.pares.filter((r) => r.documento === e.documento);
  const masReciente = [...e.filas].sort((a, b) => b.fecha_inicial.localeCompare(a.fecha_inicial))[0];
  const identidad = {
    documento: e.documento,
    meta_inasistencia: e.metaInasistencia ?? META_INASISTENCIA_POR_DEFECTO,
    nombre: propias[0]?.nombre ?? masReciente.nombre,
    area_principal: propias[0]?.area_principal ?? null,
    // Los últimos 12 periodos hasta el seleccionado (sin carga: hasta el más reciente)
    tendencia: serie(ventana(cargas, cargas.findIndex((c) => c.fecha_inicial === e.carga?.fecha_inicial)), e.filas, f),
  };

  if (e.carga === null) {
    return {
      ...identidad,
      periodo: null,
      etiqueta_periodo: null,
      corte: null,
      actual: null,
      institucion: { pct_inasistencia: null },
      percentil: null,
      pares: 0,
      grupo_pares: null,
      comparacion: null,
      servicios: [],
    };
  }

  const carga = e.carga;
  const delPeriodo = e.filas.filter((r) => r.fecha_inicial === carga.fecha_inicial && coincide(r, f, FILTRO_AREA_SERVICIO));
  const actual = delPeriodo.length > 0 ? indicadores(sumarMetricas(delPeriodo.map(soloMetricas))) : null;

  const paresFiltrados = e.pares.filter((r) => coincide(r, f, FILTRO_AREA_SERVICIO));
  const nombres = new Map(delPeriodo.map((r) => [r.codigo_servicio, r.nombre_servicio]));
  const grupo = actual ? grupoDePares(e.documento, totalesPorDocumento(paresFiltrados), (c) => nombres.get(c) ?? c) : null;
  const miembros = grupo?.miembros ?? [];

  return {
    ...identidad,
    periodo: claveCarga(carga),
    etiqueta_periodo: etiquetaLargaCarga(carga),
    corte: etiquetaCorte(carga),
    actual,
    institucion: { pct_inasistencia: indicadores(sumarMetricas(paresFiltrados.map(soloMetricas))).pct_inasistencia },
    percentil: actual ? percentilInasistencia(actual, miembros) : null,
    pares: miembros.filter(conPercentil).length,
    grupo_pares: grupo?.grupo ?? null,
    comparacion: actual && grupo ? compararConPares(e.documento, actual, miembros) : null,
    servicios: serviciosDe(delPeriodo),
  };
}
