"use client";

import { useMemo } from "react";
import { opcionesSparkline } from "@/lib/productividad/graficas";
import { variacion, type Indicadores } from "@/lib/productividad/metricas";
import { pctMeta } from "@/lib/metas/indicadores";
import { MIN_ASIGNADAS_DESTACADO, documentosDestacados } from "@/lib/productividad/profesionales";
import { fmtNumero, fmtPct, fmtVariacion } from "@/lib/productividad/presentacion";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { TarjetaKpi } from "@/components/ui/TarjetaKpi";
import { Estado, type TonoEstado } from "@/components/ui/Estado";
import { Grafico } from "./Grafico";

interface Props {
  kpis: RespuestaProductividad["kpis"];
  profesionales: RespuestaProductividad["profesionales"];
  /** Etiqueta del periodo anterior ("Sep"), para "vs …". */
  etiquetaAnterior: string | null;
  /** Meta de inasistencia del año del periodo (fracción). */
  meta: number;
  /** Filtra el tablero por esos profesionales (top positivo: los destacados). */
  onFiltrarProfesionales?: (documentos: string[]) => void;
}

type Sentido = "neutral" | "subir_es_malo";

interface Delta {
  valor: number;
  tipo: "relativa" | "puntos";
  sentido: Sentido;
}

/** Variación de un conteo en un mes en curso: no se compara con un mes completo. */
const MES_EN_CURSO = "mes en curso" as const;

interface Tile {
  titulo: string;
  valor: string;
  icono: React.ReactNode;
  /** Cómo se calcula: tooltip del ícono. */
  ayuda: string;
  detalle?: React.ReactNode;
  delta?: Delta | typeof MES_EN_CURSO | null;
  serie?: { valores: (number | null)[]; fmt: (v: number) => string };
}

/* ── Subcomponents ───────────────────────────────── */

function TextoDelta({ delta, etiquetaAnterior }: { delta: Delta; etiquetaAnterior: string | null }) {
  const color =
    delta.sentido === "neutral" || delta.valor === 0
      ? "text-tinta-2"
      : delta.valor > 0
        ? "text-critico"
        : "text-bien";
  return (
    <>
      <span className={`font-semibold ${color}`}>{fmtVariacion(delta.valor, delta.tipo)}</span>
      {etiquetaAnterior && <span> vs {etiquetaAnterior}</span>}
    </>
  );
}

/**
 * % de inasistencia como insignia de meta: ícono y color según la meta, con el
 * estado en texto para lectores de pantalla y al pasar el mouse. Va en la fila
 * de detalle para no competir por ancho con el número de la tarjeta.
 */
function PctInasistencia({ pct, meta }: { pct: number | null; meta: number }) {
  if (pct === null) return <>— inasistencia</>;
  const cumple = pct < meta;
  const tono: TonoEstado = cumple ? "bien" : "atencion";
  const texto = cumple ? `En meta (menos del ${pctMeta(meta)} %)` : `Sobre la meta del ${pctMeta(meta)} %`;
  return (
    <span title={texto}>
      <Estado tono={tono}>
        <span className="sr-only">{texto}: </span>
        {fmtPct(pct)}
      </Estado>{" "}
      inasistencia
    </span>
  );
}

/**
 * Profesionales en meta. Con destacados, es un botón que filtra el tablero por
 * ellos (top positivo); el criterio es el mismo del conteo (documentosDestacados).
 */
function EnMeta({
  profesionales,
  meta,
  onFiltrar,
}: {
  profesionales: RespuestaProductividad["profesionales"];
  meta: number;
  onFiltrar?: (documentos: string[]) => void;
}) {
  const titulo = `Con ${MIN_ASIGNADAS_DESTACADO} o más citas asignadas e inasistencia menor al ${pctMeta(meta)} %`;
  const texto = (
    <>
      {fmtNumero(profesionales.destacados)} en meta (&lt;&nbsp;{pctMeta(meta)}&nbsp;%)
    </>
  );
  if (!onFiltrar || profesionales.destacados === 0) return <span title={titulo}>{texto}</span>;
  return (
    <button
      type="button"
      title={`${titulo}. Clic para filtrar el tablero por ellos`}
      onClick={() => onFiltrar(documentosDestacados(profesionales.lista, meta))}
      className="font-semibold text-primario underline decoration-primario/40 underline-offset-2 hover:decoration-primario"
    >
      {texto}
    </button>
  );
}

/* Íconos de los indicadores (trazo, 24×24) */
const trazo = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ICONOS = {
  calendario: <svg {...trazo}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  check: <svg {...trazo}><path d="M20 6L9 17l-5-5" /></svg>,
  // Persona con una marca: paciente que no asistió (un círculo tachado se leía como control deshabilitado)
  ausente: <svg {...trazo}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 8l4 4M21 8l-4 4" /></svg>,
  libre: <svg {...trazo}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M9 15h6" /></svg>,
  perdidas: <svg {...trazo}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  personas: <svg {...trazo}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" /></svg>,
};

function Sparkline({ titulo, valores, etiquetas, fmt }: { titulo: string; valores: (number | null)[]; etiquetas: string[]; fmt: (v: number) => string }) {
  const opcion = useMemo(() => opcionesSparkline(valores, etiquetas, fmt), [valores, etiquetas, fmt]);
  return <Grafico opcion={opcion} etiqueta={`Evolución de ${titulo}`} className="h-[38px] -mx-1.5" />;
}

/* ── Component ──────────────────────────────────── */

export function TarjetasKpi({ kpis, profesionales, etiquetaAnterior, meta, onFiltrarProfesionales }: Props) {
  const actual = kpis.actual;
  const anterior = kpis.anterior;
  const etiquetas = kpis.serie.map((p) => p.etiqueta);

  if (!actual) return null;

  // Con el mes en curso, los conteos (variación relativa) no se comparan con el
  // mes anterior completo; los porcentajes (puntos) sí.
  const delta = (
    sel: (i: Indicadores) => number | null,
    tipo: Delta["tipo"],
    sentido: Sentido
  ): Delta | typeof MES_EN_CURSO | null => {
    if (kpis.parcial && tipo === "relativa") return MES_EN_CURSO;
    if (!anterior) return null;
    const valor = variacion(sel(actual), sel(anterior), tipo);
    return valor === null ? null : { valor, tipo, sentido };
  };
  const serie = (sel: (i: Indicadores) => number | null, fmt: (v: number) => string) => ({
    valores: kpis.serie.map(sel),
    fmt,
  });
  const fmtPctSerie = (v: number) => fmtPct(v);

  const tiles: Tile[] = [
    {
      titulo: "Citas ofertadas",
      icono: ICONOS.calendario,
      ayuda: "Total de citas ofertadas en el informe de Agenda Web: la capacidad de la agenda.",
      valor: fmtNumero(actual.ofertadas),
      detalle: "Capacidad de la agenda",
      delta: delta((i) => i.ofertadas, "relativa", "neutral"),
      serie: serie((i) => i.ofertadas, fmtNumero),
    },
    {
      titulo: "Citas asignadas",
      icono: ICONOS.check,
      ayuda: "Citas ofertadas que se asignaron a un paciente. % de lo ofertado = asignadas ÷ ofertadas.",
      valor: fmtNumero(actual.asignadas),
      detalle: `${fmtPct(actual.ofertadas > 0 ? actual.asignadas / actual.ofertadas : null)} de lo ofertado`,
      serie: serie((i) => i.asignadas, fmtNumero),
    },
    {
      titulo: "Citas inasistidas",
      valor: fmtNumero(actual.inasistidas),
      icono: ICONOS.ausente,
      ayuda: `Citas asignadas a las que el paciente no asistió. % inasistencia = inasistidas ÷ asignadas; la meta es menos del ${pctMeta(meta)} %.`,
      detalle: <PctInasistencia pct={actual.pct_inasistencia} meta={meta} />,
      delta: delta((i) => i.pct_inasistencia, "puntos", "subir_es_malo"),
      serie: serie((i) => i.pct_inasistencia, fmtPctSerie),
    },
    {
      titulo: "Citas disponibles",
      icono: ICONOS.libre,
      ayuda: "Citas ofertadas que no se asignaron. % de lo ofertado = disponibles ÷ ofertadas.",
      valor: fmtNumero(actual.disponibles),
      detalle: `${fmtPct(actual.pct_disponibilidad)} de lo ofertado`,
      delta: delta((i) => i.pct_disponibilidad, "puntos", "subir_es_malo"),
      serie: serie((i) => i.pct_disponibilidad, fmtPctSerie),
    },
    {
      titulo: "Citas perdidas",
      icono: ICONOS.perdidas,
      ayuda: "Citas perdidas = inasistidas + disponibles.",
      valor: fmtNumero(actual.perdidas),
      detalle: "Inasistidas + disponibles",
      delta: delta((i) => i.perdidas, "relativa", "subir_es_malo"),
      serie: serie((i) => i.perdidas, fmtNumero),
    },
    {
      titulo: "Profesionales con agenda",
      icono: ICONOS.personas,
      ayuda: `Profesionales con citas en el periodo. En meta: ${MIN_ASIGNADAS_DESTACADO} o más citas asignadas e inasistencia menor al ${pctMeta(meta)} %.`,
      valor: fmtNumero(profesionales.con_agenda),
      detalle: <EnMeta profesionales={profesionales} meta={meta} onFiltrar={onFiltrarProfesionales} />,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {tiles.map((t) => (
        <TarjetaKpi
          key={t.titulo}
          etiqueta={t.titulo}
          valor={t.valor}
          icono={t.icono}
          ayuda={t.ayuda}
          detalle={t.detalle ?? null}
          variacion={
            t.delta === MES_EN_CURSO ? (
              <span title="El mes aún no está completo: su conteo no se compara con el mes anterior">
                Sin comparar: mes en curso
              </span>
            ) : t.delta ? (
              <TextoDelta delta={t.delta} etiquetaAnterior={etiquetaAnterior} />
            ) : null
          }
        >
          {t.serie ? (
            <Sparkline titulo={t.titulo} valores={t.serie.valores} etiquetas={etiquetas} fmt={t.serie.fmt} />
          ) : (
            <div className="h-[38px]" />
          )}
        </TarjetaKpi>
      ))}
    </div>
  );
}
