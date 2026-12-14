"use client";

import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import type { TipoInforme } from "@/lib/informes/modelo";
import { CATALOGO_INFORMES } from "@/lib/informes/registro";
import { leerFiltros } from "@/lib/productividad/filtros";
import { esClavePeriodo } from "@/lib/productividad/periodos";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { EncabezadoPagina } from "@/components/layout/EncabezadoPagina";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { TarjetaComparacion } from "./TarjetaComparacion";
import { TarjetaFicha, TarjetaMensual, TarjetaVista, type PropsTarjeta } from "./TarjetasInforme";

const MIGAS = [
  { etiqueta: "Análisis" },
  { etiqueta: "Productividad", href: "/dashboard/productividad" },
  { etiqueta: "Informes" },
] as const;

/** La tarjeta (con sus parámetros) de cada tipo del registro. */
const TARJETAS: Record<TipoInforme, (props: PropsTarjeta) => React.ReactNode> = {
  vista: TarjetaVista,
  mensual: TarjetaMensual,
  ficha: TarjetaFicha,
  comparacion: TarjetaComparacion,
};

/**
 * Página de informes de Productividad: una tarjeta por informe del registro,
 * con sus parámetros elegidos antes de descargar. El mes inicial es el de la
 * vista de la que se viene (?periodo=) o el último cargado, y la tarjeta de
 * Productividad arranca con sus filtros; los meses y las
 * opciones salen de /api/productividad.
 */
export default function InformesView() {
  const searchParams = useSearchParams();
  const periodo = searchParams.get("periodo");
  const clave = periodo && esClavePeriodo(periodo) ? periodo : null;

  const { data, error } = useSWR<RespuestaProductividad>(
    clave ? `/api/productividad?periodo=${clave}` : "/api/productividad",
    fetcher,
    { keepPreviousData: true, revalidateOnFocus: false }
  );

  const encabezado = (
    <EncabezadoPagina
      migas={MIGAS}
      titulo="Informes"
      subtitulo="Elija el informe y sus parámetros, y descárguelo en Excel o PDF"
    />
  );

  let contenido: React.ReactNode;
  if (error && !data) {
    contenido = (
      <div role="alert" className="bg-critico-suave rounded-tarjeta border border-critico/20 p-6 text-sm text-critico">
        {error instanceof Error ? error.message : "Error al consultar los datos"}
      </div>
    );
  } else if (!data) {
    contenido = (
      <div data-testid="informes-cargando" className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {CATALOGO_INFORMES.map((d) => (
          <div key={d.tipo} className="skeleton h-[260px] rounded-tarjeta" />
        ))}
      </div>
    );
  } else if (data.periodo === null || data.periodos.length === 0) {
    contenido = (
      <EstadoVacio
        titulo="Aún no hay informes de citas cargados"
        descripcion="Los informes se generan a partir del informe detallado por profesional de Agenda Web."
      />
    );
  } else {
    const mes = data.periodos.some((p) => p.clave === clave) ? clave! : data.periodo;
    const props: PropsTarjeta = { periodos: data.periodos, mes, opciones: data.opciones, filtros: leerFiltros(searchParams) };
    contenido = (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-stretch">
        {CATALOGO_INFORMES.map((d) => {
          const Tarjeta = TARJETAS[d.tipo];
          return <Tarjeta key={d.tipo} {...props} />;
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {encabezado}
      {contenido}
    </div>
  );
}
