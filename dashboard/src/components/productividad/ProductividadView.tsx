"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import useSWR from "swr";
import { fetcher, FetchError } from "@/lib/fetcher";
import {
  FILTROS_VACIOS,
  aQueryString,
  aplicarAreas,
  aplicarServicios,
  leerFicha,
  leerFiltros,
  queryConFicha,
  soloArea,
  soloServicio,
  type FiltrosProductividad,
} from "@/lib/productividad/filtros";
import { etiquetaConCorte } from "@/lib/productividad/periodos";
import { sinAnio } from "@/lib/productividad/presentacion";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { Spinner } from "@/components/ui/Spinner";
import { EncabezadoPagina } from "@/components/layout/EncabezadoPagina";
import { clasesBoton } from "@/components/ui/Boton";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { usePuedeVer } from "@/components/layout/RolContext";
import { SkeletonChart, SkeletonTable } from "@/components/ui/SkeletonCard";
import { ArbolPerdidas } from "./ArbolPerdidas";
import { DispersionProfesionales } from "./DispersionProfesionales";
import { FichaProfesional } from "./FichaProfesional";
import { GraficaEmbudo } from "./GraficaEmbudo";
import { GraficaTendencia } from "./GraficaTendencia";
import { MapaCalor } from "./MapaCalor";
import { MatrizDetalle } from "./MatrizDetalle";
import { ParetoPerdidas } from "./ParetoPerdidas";
import { Segmentadores } from "./Segmentadores";
import { TarjetasKpi } from "./TarjetasKpi";

const RUTA_CITAS = "/admin/citas";
const RUTA_INFORMES = "/dashboard/productividad/informes";

/** Página de informes con los filtros de la vista: la tarjeta de Productividad arranca con ellos. */
function urlInformes(f: FiltrosProductividad): string {
  const q = aQueryString(f);
  return q ? `${RUTA_INFORMES}?${q}` : RUTA_INFORMES;
}

const MIGAS = [{ etiqueta: "Análisis" }, { etiqueta: "Productividad" }] as const;

/* ── Subcomponents ───────────────────────────────── */

function Esqueleto() {
  return (
    <div data-testid="productividad-cargando" className="space-y-3">
      <div className="skeleton h-14 rounded-tarjeta" />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-[140px] rounded-tarjeta" />
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className="xl:col-span-8"><SkeletonChart /></div>
        <div className="xl:col-span-4"><SkeletonChart /></div>
      </div>
      <SkeletonTable rows={6} />
    </div>
  );
}

/* ── Component ──────────────────────────────────── */

/**
 * Contenedor del tablero de productividad: los filtros viven en la URL
 * (compartible, botón Atrás) y cada cambio vuelve a consultar la API.
 */
export default function ProductividadView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const veCitas = usePuedeVer(RUTA_CITAS);

  const filtros = useMemo(() => leerFiltros(new URLSearchParams(searchParams.toString())), [searchParams]);
  const qs = aQueryString(filtros);
  // La ficha abierta vive en la URL pero no es un filtro: no cambia la consulta del tablero
  const ficha = leerFicha(new URLSearchParams(searchParams.toString()));

  const { data, error, isLoading, isValidating } = useSWR<RespuestaProductividad>(
    qs ? `/api/productividad?${qs}` : "/api/productividad",
    fetcher,
    {
      keepPreviousData: true,
      revalidateOnFocus: false,
      onErrorRetry(err, _key, _config, revalidate, { retryCount }) {
        if (err instanceof FetchError && err.status === 503 && retryCount < 5) {
          setTimeout(() => revalidate({ retryCount }), 3000 * (retryCount + 1));
        }
      },
    }
  );

  /* ── Navegación ── */

  function navegar(f: FiltrosProductividad) {
    const q = aQueryString(f);
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  const servicios = data?.opciones.servicios ?? [];
  const onPeriodo = (periodo: string) => navegar({ ...filtros, periodo });
  // Casillas: combinan valores
  const onAreas = (areas: string[]) => navegar(aplicarAreas(filtros, areas, servicios));
  const onServicios = (codigos: string[]) => navegar(aplicarServicios(filtros, codigos));
  const onProfesionales = (profesionales: string[]) => navegar({ ...filtros, profesionales });
  // Clic en un gráfico: reemplaza la selección por ese valor
  const onArea = (area: string | null) => navegar(soloArea(filtros, area, servicios));
  const onServicio = (codigo: string | null) => navegar(soloServicio(filtros, codigo, servicios));
  const onLimpiar = () => navegar(FILTROS_VACIOS);
  const onCelda = (area: string, periodo: string) => navegar({ ...soloArea(filtros, area, servicios), periodo });
  const abrirFicha = (documento: string) => router.push(`${pathname}?${queryConFicha(filtros, documento)}`, { scroll: false });
  const cerrarFicha = () => navegar(filtros);

  /* ── Render ── */

  const encabezado = (
    <EncabezadoPagina
      migas={MIGAS}
      titulo="Productividad"
      subtitulo="Oferta, asignación, inasistencia y citas perdidas por área, servicio y profesional"
      acciones={
        <>
          {isValidating && !isLoading && <Spinner className="h-4 w-4 text-white/70" />}
          <Link href={urlInformes(filtros)} className={clasesBoton({ variante: "secundario", tamano: "sm" })}>
            Informes
          </Link>
        </>
      }
    />
  );

  if (error && !data) {
    return (
      <div className="space-y-4">
        {encabezado}
        <div role="alert" className="bg-critico-suave rounded-tarjeta border border-critico/20 p-6 text-sm text-critico">
          {error instanceof Error ? error.message : "Error al consultar los datos"}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        {encabezado}
        <Esqueleto />
      </div>
    );
  }

  const listaPeriodos = data.periodos;
  const periodoSel = listaPeriodos.find((p) => p.clave === data.periodo) ?? null;
  const anteriorSel = listaPeriodos.find((p) => p.clave === data.kpis.periodo_anterior);
  const etiquetaAnterior = anteriorSel ? sinAnio(anteriorSel.etiqueta) : null;
  const sinCargas = data.periodo === null;

  return (
    <div className="space-y-3">
      {encabezado}

      <Segmentadores
        filtros={filtros}
        periodo={data.periodo}
        periodos={data.periodos}
        opciones={data.opciones}
        onPeriodo={onPeriodo}
        onAreas={onAreas}
        onServicios={onServicios}
        onProfesionales={onProfesionales}
        onLimpiar={onLimpiar}
        onVerFicha={abrirFicha}
      />

      {sinCargas ? (
        <EstadoVacio
          titulo="Aún no hay informes de citas cargados"
          descripcion="El tablero se alimenta del informe detallado por profesional de Agenda Web."
          accion={
            veCitas && (
              <Link href={RUTA_CITAS} className={clasesBoton({ variante: "secundario" })}>
                Ir a Citas
              </Link>
            )
          }
        />
      ) : (
        <>
          <TarjetasKpi
            kpis={data.kpis}
            profesionales={data.profesionales}
            etiquetaAnterior={etiquetaAnterior}
            meta={data.meta_inasistencia}
            onFiltrarProfesionales={onProfesionales}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            <div className="xl:col-span-6 min-w-0">
              <GraficaTendencia serie={data.tendencia} seleccionado={data.periodo} meta={data.meta_inasistencia} onPeriodo={onPeriodo} />
            </div>
            {/* El sankey se lee en horizontal: con menos ancho las etiquetas invaden la columna siguiente */}
            <div className="xl:col-span-6 min-w-0">
              <GraficaEmbudo embudo={data.embudo} meta={data.meta_inasistencia} periodo={periodoSel?.etiqueta} />
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            <div className="xl:col-span-7 min-w-0">
              <MapaCalor mapa={data.mapa_calor} areasSel={filtros.areas} onCelda={onCelda} />
            </div>
            <div className="xl:col-span-5 min-w-0">
              <ArbolPerdidas
                arbol={data.arbol}
                colores={data.opciones.colores_area}
                areasSel={filtros.areas}
                serviciosSel={filtros.servicios}
                periodo={periodoSel?.etiqueta}
                onArea={onArea}
                onServicio={onServicio}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            <div className="xl:col-span-7 min-w-0">
              <DispersionProfesionales lista={data.profesionales.lista} periodo={periodoSel?.etiqueta} onFicha={abrirFicha} />
            </div>
            <div className="xl:col-span-5 min-w-0">
              <ParetoPerdidas lista={data.profesionales.lista} periodo={periodoSel?.etiqueta} onFicha={abrirFicha} />
            </div>
          </div>

          <MatrizDetalle
            matriz={data.matriz}
            colores={data.opciones.colores_area}
            areasSel={filtros.areas}
            etiquetaPeriodo={periodoSel ? etiquetaConCorte(periodoSel) : ""}
            periodo={periodoSel?.etiqueta}
            onServicio={onServicio}
          />
        </>
      )}

      {ficha && <FichaProfesional documento={ficha} filtros={filtros} onCerrar={cerrarFicha} onVerFicha={abrirFicha} />}
    </div>
  );
}
