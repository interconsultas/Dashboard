"use client";

import { useId, useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { urlInforme, type FormatoInforme } from "@/lib/informes/descarga";
import { INFORMES } from "@/lib/informes/registro";
import { FILTROS_VACIOS, aplicarAreas, aplicarServicios, type FiltrosProductividad } from "@/lib/productividad/filtros";
import { etiquetaConCorte } from "@/lib/productividad/periodos";
import { etiquetaProfesional, etiquetaServicio } from "@/lib/productividad/presentacion";
import type { PeriodoCarga, RespuestaProductividad } from "@/lib/productividad/tipos";
import { SelectorProfesional } from "@/components/cumplimiento/SelectorProfesional";
import { FiltroCasillas } from "@/components/productividad/Segmentadores";
import { Campo, Select } from "@/components/ui/Campo";
import { CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";
import { TarjetaInforme } from "./TarjetaInforme";

/* ── Piezas comunes ──────────────────────────────── */

export interface PropsTarjeta {
  /** Meses cargados en orden cronológico. */
  periodos: PeriodoCarga[];
  /** Mes inicial de los selectores (el de la vista o el último cargado). */
  mes: string;
  /** Opciones de filtro del tablero (áreas y servicios). */
  opciones: RespuestaProductividad["opciones"];
  /** Filtros de la vista de la que se viene (?area=, ?servicio=, ?profesional=). */
  filtros: FiltrosProductividad;
}

const urls = (armar: (f: FormatoInforme) => string): Record<FormatoInforme, string> => ({ excel: armar("excel"), pdf: armar("pdf") });

/** Selector de un mes cargado, del más reciente al más antiguo; el mes en curso con su corte. */
export function SelectorMes({
  etiqueta,
  periodos,
  valor,
  onCambio,
}: {
  etiqueta: string;
  periodos: PeriodoCarga[];
  valor: string;
  onCambio: (clave: string) => void;
}) {
  return (
    <Campo etiqueta={etiqueta}>
      {(id) => (
        <Select id={id} value={valor} onChange={(e) => onCambio(e.target.value)}>
          {periodos
            .slice()
            .reverse()
            .map((p) => (
              <option key={p.clave} value={p.clave}>
                {etiquetaConCorte(p)}
              </option>
            ))}
        </Select>
      )}
    </Campo>
  );
}

/** Profesionales con agenda en el mes (cambian de un mes a otro): los da /api/productividad de ese mes. */
function useProfesionalesDelMes(mes: string) {
  const { data } = useSWR<RespuestaProductividad>(`/api/productividad?periodo=${mes}`, fetcher, {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
  return data?.opciones.profesionales ?? [];
}

/* ── Productividad (vista) ───────────────────────── */

export function TarjetaVista({ periodos, mes, opciones, filtros: iniciales }: PropsTarjeta) {
  const [filtros, setFiltros] = useState<FiltrosProductividad>({ ...iniciales, periodo: mes });
  const periodo = filtros.periodo ?? mes;
  const profesionales = useProfesionalesDelMes(periodo);

  const servicios = useMemo(
    () =>
      opciones.servicios
        .filter((s) => filtros.areas.length === 0 || filtros.areas.includes(s.area))
        .slice()
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
        .map((s) => ({ value: s.codigo, label: etiquetaServicio(s) })),
    [opciones.servicios, filtros.areas]
  );
  const opcionesProfesionales = useMemo(
    () => profesionales.map((p) => ({ value: p.documento, label: etiquetaProfesional(p) })),
    [profesionales]
  );

  return (
    <TarjetaInforme def={INFORMES.vista} urls={urls((f) => urlInforme(f, "vista", filtros))}>
      {/* Cambiar de mes descarta los profesionales elegidos: los del otro mes pueden ser otros */}
      <SelectorMes etiqueta="Mes" periodos={periodos} valor={periodo} onCambio={(p) => setFiltros({ ...filtros, periodo: p, profesionales: [] })} />
      <Casillas etiqueta="Área de servicio" opciones={opciones.areas.map((a) => ({ value: a, label: a }))} seleccion={filtros.areas} onCambio={(areas) => setFiltros(aplicarAreas(filtros, areas, opciones.servicios))} />
      <Casillas etiqueta="Servicio" opciones={servicios} seleccion={filtros.servicios} onCambio={(s) => setFiltros(aplicarServicios(filtros, s))} />
      <Casillas etiqueta="Profesional" opciones={opcionesProfesionales} seleccion={filtros.profesionales} onCambio={(p) => setFiltros({ ...filtros, profesionales: p })} />
    </TarjetaInforme>
  );
}

function Casillas({
  etiqueta,
  ...props
}: { etiqueta: string } & Omit<React.ComponentProps<typeof FiltroCasillas>, "id" | "placeholder">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={CLASES_ETIQUETA_CAMPO}>
        {etiqueta}
      </label>
      <FiltroCasillas id={id} placeholder="Todos" {...props} />
    </div>
  );
}

/* ── Informe mensual ─────────────────────────────── */

export function TarjetaMensual({ periodos, mes }: PropsTarjeta) {
  const [periodo, setPeriodo] = useState(mes);
  return (
    <TarjetaInforme def={INFORMES.mensual} urls={urls((f) => urlInforme(f, "mensual", { ...FILTROS_VACIOS, periodo }))}>
      <SelectorMes etiqueta="Mes" periodos={periodos} valor={periodo} onCambio={setPeriodo} />
    </TarjetaInforme>
  );
}

/* ── Ficha de profesional ────────────────────────── */

export function TarjetaFicha({ periodos, mes }: PropsTarjeta) {
  const [periodo, setPeriodo] = useState(mes);
  const [documento, setDocumento] = useState<string | null>(null);
  const profesionales = useProfesionalesDelMes(periodo);

  return (
    <TarjetaInforme
      def={INFORMES.ficha}
      urls={documento ? urls((f) => urlInforme(f, "ficha", { ...FILTROS_VACIOS, periodo }, documento)) : null}
      bloqueo={documento ? null : { texto: "Elija un profesional para descargar su ficha." }}
    >
      <SelectorMes etiqueta="Mes" periodos={periodos} valor={periodo} onCambio={setPeriodo} />
      <div className="min-w-[240px] flex-1">
        <span className={CLASES_ETIQUETA_CAMPO}>Profesional</span>
        <SelectorProfesional profesionales={profesionales} seleccionado={documento} onCambiar={setDocumento} opcionTodos={null} />
      </div>
    </TarjetaInforme>
  );
}
