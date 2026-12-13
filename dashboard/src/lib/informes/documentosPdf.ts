/**
 * Contenido de cada documento PDF a partir del modelo de informe: qué
 * tablas van (y en qué orden), cuáles se recortan y con qué título, según
 * el registro (./registro). Los documentos (components/informes/pdf) solo
 * maquetan esto. Módulo puro.
 */
import type { ModeloInforme, TablaInforme, TipoInforme } from "./modelo";
import { prepararKpis, prepararTabla, type KpiPdf, type TablaPdf } from "./presentacionPdf";
import { INFORMES, type DefInforme, type TextosGraficas } from "./registro";

export { LIMITE_PROFESIONALES } from "./registro";

export interface EncabezadoPdf {
  titulo: string;
  subtitulo: string;
  periodo: string;
  comparado: string | null;
  filtros: { etiqueta: string; valor: string }[];
  generado: string;
  /** Nombre del archivo con extensión. */
  archivo: string;
}

export interface ContenidoPdf {
  tipo: TipoInforme;
  /** Meta de inasistencia del año (fracción), para los textos del documento. */
  meta_inasistencia: number;
  encabezado: EncabezadoPdf;
  kpis: KpiPdf[];
  tablas: TablaPdf[];
  /** Títulos y notas de las gráficas que salen del modelo (vacío si el documento los fija). */
  graficas: TextosGraficas;
  notas: string[];
}

export function contenidoPdf(m: ModeloInforme): ContenidoPdf {
  const def: DefInforme = INFORMES[m.tipo];
  const porId = new Map<string, TablaInforme>(m.tablas.map((t) => [t.id, t]));
  const tablas = def.tablasPdf.flatMap(({ id, titulo, limite, recorte }) => {
    const t = porId.get(id);
    return t ? [prepararTabla(titulo ? { ...t, titulo } : t, { limite, recorte, meta: m.meta_inasistencia })] : [];
  });

  return {
    tipo: m.tipo,
    encabezado: {
      titulo: m.titulo,
      subtitulo: m.subtitulo,
      periodo: m.periodo ?? "Sin cargas",
      comparado: m.periodo_anterior ? `Comparado con ${m.periodo_anterior}` : null,
      filtros: m.filtros,
      generado: m.generado,
      archivo: `${m.archivo}.pdf`,
    },
    kpis: prepararKpis(m.kpis, m.meta_inasistencia),
    meta_inasistencia: m.meta_inasistencia,
    tablas,
    graficas: def.textosGraficas?.(m) ?? {},
    notas: m.notas,
  };
}

/**
 * Indicadores de la comparación agrupados por grupo (claves g1_…, g2_…), con
 * el nombre del grupo fuera de la etiqueta ("Programadas · Citas ofertadas").
 */
export function kpisPorGrupo(kpis: readonly KpiPdf[]): { nombre: string; kpis: KpiPdf[] }[] {
  const grupos = new Map<string, { nombre: string; kpis: KpiPdf[] }>();
  for (const k of kpis) {
    const n = /^g(\d+)_/.exec(k.clave)?.[1];
    if (!n) continue;
    const corte = k.etiqueta.lastIndexOf(" · ");
    const nombre = corte >= 0 ? k.etiqueta.slice(0, corte) : "";
    const grupo = grupos.get(n) ?? { nombre, kpis: [] };
    grupo.kpis.push({ ...k, etiqueta: corte >= 0 ? k.etiqueta.slice(corte + 3) : k.etiqueta });
    grupos.set(n, grupo);
  }
  return Array.from(grupos.values());
}
