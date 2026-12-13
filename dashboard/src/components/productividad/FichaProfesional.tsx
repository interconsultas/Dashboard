"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { aQueryString, type FiltrosProductividad } from "@/lib/productividad/filtros";
import { opcionesComparacionPares, opcionesServiciosFicha, opcionesTendenciaFicha } from "@/lib/productividad/graficas";
import { etiquetaConCorte } from "@/lib/productividad/periodos";
import { filasVisiblesPares, fmtNumero, fmtPct, puestoEnGrupo, rankingPares } from "@/lib/productividad/presentacion";
import type { RespuestaFichaProfesional } from "@/lib/productividad/tipos";
import { urlInforme } from "@/lib/informes/descarga";
import { Boton } from "@/components/ui/Boton";
import { Spinner } from "@/components/ui/Spinner";
import { useDescarga } from "@/components/informes/useDescarga";
import { Grafico } from "./Grafico";

const BOTONES_DESCARGA = [
  { formato: "excel", etiqueta: "Descargar Excel" },
  { formato: "pdf", etiqueta: "Descargar PDF" },
] as const;

interface Props {
  documento: string;
  /** Filtros activos del tablero: la ficha se calcula con los mismos. */
  filtros: FiltrosProductividad;
  onCerrar: () => void;
  /** Abre la ficha de otro profesional (un compañero de la comparación). */
  onVerFicha: (documento: string) => void;
}

/** Filas del ranking de pares visibles antes de desplegarlo. */
const FILAS_RANKING = 10;

/** Ranking del grupo de menor a mayor inasistencia; plegado a 10 filas más la del profesional. */
function RankingPares({
  data,
  onVerFicha,
}: {
  data: RespuestaFichaProfesional;
  onVerFicha: (documento: string) => void;
}) {
  const [expandido, setExpandido] = useState(false);
  const c = data.comparacion;
  const filas = useMemo(
    () => (c ? rankingPares(c, { documento: data.documento, nombre: data.nombre, asignadas: data.actual?.asignadas ?? 0 }) : []),
    [c, data.documento, data.nombre, data.actual]
  );
  if (!c) return null;
  const visibles = filasVisiblesPares(filas, expandido, FILAS_RANKING);
  return (
    <div className="mt-3">
      <div className="overflow-x-auto">
        <table className="tabla tabla-compacta" aria-label="Ranking de inasistencia del grupo">
          <thead>
            <tr>
              <th scope="col">Puesto</th>
              <th scope="col" className="text-left">
                Profesional
              </th>
              <th scope="col">% inasistencia</th>
              <th scope="col">Asignadas</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.documento} className={f.propio ? "bg-primario-suave font-semibold" : undefined}>
                <td>{fmtNumero(f.puesto)}</td>
                <td className="text-left">
                  {f.propio ? (
                    <>
                      {f.nombre} <span className="font-normal text-tinta-3">(este profesional)</span>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onVerFicha(f.documento)}
                      className="text-left text-primario hover:underline focus-visible:underline"
                    >
                      {f.nombre}
                    </button>
                  )}
                </td>
                <td>{fmtPct(f.pct_inasistencia)}</td>
                <td>{fmtNumero(f.asignadas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > FILAS_RANKING && (
        <button
          type="button"
          aria-expanded={expandido}
          onClick={() => setExpandido((v) => !v)}
          className="mt-2 text-xs font-semibold text-primario hover:underline"
        >
          {expandido ? "Ver menos" : `Ver los ${fmtNumero(c.companeros.length)} compañeros`}
        </button>
      )}
    </div>
  );
}

/** Puesto entre sus pares (lo dice sin la gráfica), la franja de puntos y el ranking; avisos cuando no hay comparación. */
function ComparacionPares({
  data,
  onVerFicha,
}: {
  data: RespuestaFichaProfesional;
  onVerFicha: (documento: string) => void;
}) {
  const c = data.comparacion;
  const opcion = useMemo(() => (c ? opcionesComparacionPares(c, data.meta_inasistencia) : null), [c, data.meta_inasistencia]);
  // Clic en el punto de un compañero: abre su ficha (el punto del profesional no lleva documento)
  const verFicha = useRef(onVerFicha);
  verFicha.current = onVerFicha;
  const eventos = useMemo(
    () => ({
      click: (p: { data?: { documento?: string } }) => {
        if (p.data?.documento) verFicha.current(p.data.documento);
      },
    }),
    []
  );
  if (!c) return null;
  const sinComparacion =
    c.propio === null || c.puesto === null
      ? "Sin comparación: el profesional tiene menos de 50 citas asignadas en el periodo."
      : c.companeros.length === 0
        ? "No hay otros profesionales con al menos 50 citas asignadas en su grupo."
        : null;
  return (
    <section className="mt-4 rounded-tarjeta border border-borde bg-superficie p-4">
      <h3 className="font-titulo text-[15px] font-bold text-tinta">Comparación con sus pares</h3>
      {sinComparacion || c.puesto === null || !opcion ? (
        <p className="text-sm text-tinta-3 mt-1">{sinComparacion}</p>
      ) : (
        <>
          <p className="text-xs text-tinta-3 mb-2">
            {`${puestoEnGrupo(c.puesto, c.total, data.grupo_pares)} (1 = menor inasistencia) · mediana del grupo ${fmtPct(c.mediana)}`}
          </p>
          <Grafico
            opcion={opcion}
            etiqueta="Comparación con sus pares: % de inasistencia"
            eventos={eventos}
            className="h-[130px]"
          />
          <p className="text-xs text-tinta-3 mt-1">
            Cada punto gris es un compañero con al menos 50 citas asignadas. Pase el cursor para ver quién es; haga clic para
            abrir su ficha.
          </p>
          <RankingPares data={data} onVerFicha={onVerFicha} />
        </>
      )}
    </section>
  );
}

function Indicador({ titulo, valor, detalle, className = "" }: { titulo: string; valor: string; detalle: string; className?: string }) {
  return (
    <div className={`rounded-control border border-borde bg-superficie px-3 py-2.5 ${className}`}>
      <p className="text-[11px] uppercase tracking-wide text-tinta-3">{titulo}</p>
      <p className="text-xl font-bold text-primario tabular-nums mt-0.5">{valor}</p>
      <p className="text-xs text-tinta-3 mt-0.5">{detalle}</p>
    </div>
  );
}

/**
 * Ficha individual de un profesional en un panel lateral modal: indicadores
 * del periodo, comparación con sus pares, servicios y tendencia.
 */
export function FichaProfesional({ documento, filtros, onCerrar, onVerFicha }: Props) {
  const tituloId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  const params = new URLSearchParams(aQueryString(filtros));
  params.set("documento", documento);
  const { data, error, isLoading } = useSWR<RespuestaFichaProfesional>(
    `/api/productividad/profesional?${params.toString()}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  // Foco al panel al abrir y de vuelta a quien lo abrió al cerrar; Escape cierra
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar.current();
    };
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      previo?.focus?.();
    };
  }, []);

  // Al pasar a la ficha de un compañero, el panel vuelve arriba
  useEffect(() => {
    panel.current?.scrollTo?.({ top: 0 });
  }, [documento]);

  const opcionServicios = useMemo(() => (data ? opcionesServiciosFicha(data.servicios) : null), [data]);
  const opcionTendencia = useMemo(() => (data ? opcionesTendenciaFicha(data.tendencia, data.periodo, data.meta_inasistencia) : null), [data]);

  const a = data?.actual;
  const { descargando, error: errorDescarga, descargar } = useDescarga();

  // Portal a <body>: dentro del layout, un contenedor con scroll desplazaba el panel
  // y dejaba una franja sin cubrir arriba.
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div data-testid="ficha-fondo" className="absolute inset-0 bg-primario/30" onClick={onCerrar} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
        className="absolute right-0 top-0 h-full w-full max-w-[680px] overflow-y-auto bg-fondo shadow-2xl p-5 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={tituloId} className="font-titulo text-xl font-bold text-tinta">
              {data?.nombre ?? "Ficha del profesional"}
            </h2>
            <p className="text-sm text-tinta-3 mt-0.5">
              CC {documento}
              {data?.area_principal ? ` · ${data.area_principal}` : ""}
              {data?.etiqueta_periodo
                ? ` · ${etiquetaConCorte({ etiqueta_larga: data.etiqueta_periodo, corte: data.corte })}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="shrink-0 rounded-control bg-primario-suave text-primario px-3 py-1.5 text-sm font-semibold hover:bg-primario-suave"
          >
            Cerrar ✕
          </button>
        </div>

        {error ? (
          <div role="alert" className="mt-4 rounded-control border border-critico/20 bg-critico-suave p-4 text-sm text-critico">
            {error instanceof Error ? error.message : "Error al consultar la ficha"}
          </div>
        ) : isLoading || !data ? (
          <p className="mt-6 text-sm text-tinta-3">Cargando ficha…</p>
        ) : !a ? (
          <p className="mt-6 text-sm text-tinta-3">El profesional no tiene agenda en el periodo con los filtros activos.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {BOTONES_DESCARGA.map((b) => (
                <Boton
                  key={b.formato}
                  variante="secundario"
                  tamano="sm"
                  aria-busy={descargando === b.formato}
                  disabled={descargando !== null}
                  onClick={() => void descargar(b.formato, urlInforme(b.formato, "ficha", filtros, documento), b.formato)}
                >
                  {descargando === b.formato ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" /> Generando…
                    </>
                  ) : (
                    b.etiqueta
                  )}
                </Boton>
              ))}
              {errorDescarga && (
                <p role="alert" className="text-xs text-critico">
                  {errorDescarga}
                </p>
              )}
            </div>

            {/* Cinco tarjetas: asignadas e inasistencia arriba (dos anchas), las otras tres debajo */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 mt-4">
              <Indicador
                titulo="Asignadas"
                valor={fmtNumero(a.asignadas)}
                detalle={`${fmtNumero(a.ofertadas)} ofertadas`}
                className="sm:col-span-3"
              />
              <Indicador
                className="sm:col-span-3"
                titulo="% Inasistencia"
                valor={fmtPct(a.pct_inasistencia)}
                detalle={`Institución ${fmtPct(data.institucion.pct_inasistencia)}`}
              />
              <Indicador
                className="sm:col-span-2"
                titulo="Confirmadas"
                valor={fmtNumero(a.confirmadas)}
                detalle={`${fmtNumero(a.confirmadas_sin_atencion)} sin atención`}
              />
              <Indicador
                className="sm:col-span-2"
                titulo="% Disponibilidad"
                valor={fmtPct(a.pct_disponibilidad)}
                detalle={`${fmtNumero(a.disponibles)} sin asignar`}
              />
              <Indicador
                className="col-span-2 sm:col-span-2"
                titulo="Citas perdidas"
                valor={fmtNumero(a.perdidas)}
                detalle="Inasistidas + disponibles"
              />
            </div>

            <ComparacionPares key={documento} data={data} onVerFicha={onVerFicha} />

            <section className="mt-3 rounded-tarjeta border border-borde bg-superficie p-4">
              <h3 className="font-titulo text-[15px] font-bold text-tinta">Servicios que atiende</h3>
              <p className="text-xs text-tinta-3 mb-2">Confirmadas e inasistidas por servicio</p>
              {opcionServicios && (
                <div style={{ height: Math.max(160, data.servicios.length * 38 + 50) }}>
                  <Grafico opcion={opcionServicios} etiqueta="Servicios del profesional" className="h-full" />
                </div>
              )}
            </section>

            <section className="mt-3 rounded-tarjeta border border-borde bg-superficie p-4">
              <h3 className="font-titulo text-[15px] font-bold text-tinta">Inasistencia en el tiempo</h3>
              <p className="text-xs text-tinta-3 mb-2">% de inasistencia del profesional en cada periodo cargado, contra la meta</p>
              {opcionTendencia && (
                <Grafico opcion={opcionTendencia} etiqueta="Tendencia de inasistencia del profesional" className="h-[220px]" />
              )}
            </section>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
