"use client";

import { useId, useMemo, useState } from "react";
import type { FiltrosProductividad } from "@/lib/productividad/filtros";
import type { Granularidad } from "@/lib/productividad/periodos";
import { etiquetaProfesional, etiquetaServicio } from "@/lib/productividad/presentacion";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { Boton } from "@/components/ui/Boton";
import CheckDropdown from "@/components/ui/CheckDropdown";
import { CLASES_CAMPO, CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";
import { Segmentado } from "@/components/ui/Segmentado";

/* ── Styles ──────────────────────────────────────── */

const controlCls = `${CLASES_CAMPO} min-w-[140px] max-w-[260px]`;
const labelCls = CLASES_ETIQUETA_CAMPO;
const casillasCls = "min-w-[180px] max-w-[260px]";

/* ── Types ───────────────────────────────────────── */

export interface PropsSegmentadores {
  filtros: FiltrosProductividad;
  /** Periodo efectivo (el de la URL o el que resolvió el servidor). */
  periodo: string | null;
  periodos: RespuestaProductividad["periodos"];
  opciones: RespuestaProductividad["opciones"];
  onGranularidad: (g: Granularidad) => void;
  onPeriodo: (clave: string) => void;
  /** Áreas elegidas en las casillas; vacía = todas. */
  onAreas: (areas: string[]) => void;
  onServicios: (codigos: string[]) => void;
  onProfesionales: (documentos: string[]) => void;
  onLimpiar: () => void;
  /** Abre la ficha de un profesional filtrado (elegirlo no la abre sola). */
  onVerFicha?: (documento: string) => void;
}

/* ── Helpers ─────────────────────────────────────── */

/** Elegir todas las opciones equivale a no filtrar: así la URL no arrastra listas largas. */
function normalizar(seleccion: readonly string[], opciones: readonly string[]): string[] {
  return opciones.length > 0 && opciones.every((o) => seleccion.includes(o)) ? [] : [...seleccion];
}

/* ── Subcomponents ───────────────────────────────── */

interface Opcion {
  value: string;
  label: string;
}

/**
 * Casillas de un filtro. Sin filtro (lista vacía) todas aparecen marcadas.
 * «Quitar todos» deja todo desmarcado solo en pantalla, para elegir desde
 * cero: el tablero no cambia hasta marcar una, y si la lista se cierra sin
 * elegir ninguna vuelve a todas.
 */
function FiltroCasillas({
  id,
  opciones,
  seleccion,
  onCambio,
  placeholder,
}: {
  id: string;
  opciones: Opcion[];
  seleccion: string[];
  onCambio: (valores: string[]) => void;
  placeholder: string;
}) {
  const [vaciado, setVaciado] = useState(false);
  const todos = opciones.map((o) => o.value);
  const marcados = vaciado ? [] : seleccion.length === 0 ? todos : seleccion;

  function aplicar(nueva: string[]) {
    if (nueva.length === 0) {
      setVaciado(true);
      return;
    }
    setVaciado(false);
    onCambio(normalizar(nueva, todos));
  }

  return (
    <div className={casillasCls}>
      <CheckDropdown
        id={id}
        options={opciones}
        selected={marcados}
        onChange={(v) => aplicar(marcados.includes(v) ? marcados.filter((x) => x !== v) : [...marcados, v])}
        onSetAll={aplicar}
        onClose={() => setVaciado(false)}
        placeholder={placeholder}
      />
    </div>
  );
}

/* ── Component ──────────────────────────────────── */

export function Segmentadores({
  filtros,
  periodo,
  periodos,
  opciones,
  onGranularidad,
  onPeriodo,
  onAreas,
  onServicios,
  onProfesionales,
  onLimpiar,
  onVerFicha,
}: PropsSegmentadores) {
  const id = useId();
  const listaPeriodos = periodos[filtros.granularidad];
  const sinSemanas = periodos.semanal.length === 0;

  const servicios = useMemo(
    () =>
      opciones.servicios
        .filter((s) => filtros.areas.length === 0 || filtros.areas.includes(s.area))
        .slice()
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [opciones.servicios, filtros.areas]
  );

  const opcionesAreas = useMemo(() => opciones.areas.map((a) => ({ value: a, label: a })), [opciones.areas]);
  const opcionesServicios = useMemo(() => servicios.map((sv) => ({ value: sv.codigo, label: etiquetaServicio(sv) })), [servicios]);
  const opcionesProfesionales = useMemo(
    () => opciones.profesionales.map((p) => ({ value: p.documento, label: etiquetaProfesional(p) })),
    [opciones.profesionales]
  );

  const chips: { clave: string; texto: string; quitar?: () => void; verFicha?: () => void }[] = [];
  const periodoSel = listaPeriodos.find((p) => p.clave === periodo);
  if (periodoSel) chips.push({ clave: "periodo", texto: periodoSel.etiqueta_larga });
  for (const a of filtros.areas) {
    chips.push({ clave: `area-${a}`, texto: a, quitar: () => onAreas(filtros.areas.filter((x) => x !== a)) });
  }
  for (const codigo of filtros.servicios) {
    const sv = opciones.servicios.find((x) => x.codigo === codigo);
    chips.push({
      clave: `servicio-${codigo}`,
      texto: sv ? etiquetaServicio(sv) : codigo,
      quitar: () => onServicios(filtros.servicios.filter((x) => x !== codigo)),
    });
  }
  for (const documento of filtros.profesionales) {
    const p = opciones.profesionales.find((x) => x.documento === documento);
    chips.push({
      clave: `profesional-${documento}`,
      texto: p?.nombre ?? documento,
      quitar: () => onProfesionales(filtros.profesionales.filter((x) => x !== documento)),
      verFicha: onVerFicha && (() => onVerFicha(documento)),
    });
  }

  return (
    <div className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta px-4 py-3 flex flex-wrap gap-3 items-end sticky top-0 md:top-4 z-10">
      <div>
        <span className={labelCls}>Periodo</span>
        <Segmentado
          etiqueta="Periodo"
          valor={filtros.granularidad}
          onCambiar={onGranularidad}
          opciones={[
            { valor: "mensual", etiqueta: "Mensual" },
            {
              valor: "semanal",
              etiqueta: "Semanal",
              deshabilitada: sinSemanas,
              titulo: sinSemanas ? "Disponible al cargar informes semanales" : undefined,
            },
          ]}
        />
      </div>

      <div>
        <label htmlFor={`${id}-periodo`} className={labelCls}>
          {filtros.granularidad === "mensual" ? "Mes" : "Semana"}
        </label>
        <select
          id={`${id}-periodo`}
          className={controlCls}
          value={periodo ?? ""}
          onChange={(e) => e.target.value && onPeriodo(e.target.value)}
          disabled={listaPeriodos.length === 0}
        >
          {listaPeriodos.length === 0 && <option value="">Sin cargas</option>}
          {listaPeriodos
            .slice()
            .reverse()
            .map((p) => (
              <option key={p.clave} value={p.clave}>
                {p.etiqueta_larga}
              </option>
            ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${id}-area`} className={labelCls}>Área de servicio</label>
        <FiltroCasillas id={`${id}-area`} opciones={opcionesAreas} seleccion={filtros.areas} onCambio={onAreas} placeholder="Todas" />
      </div>

      <div>
        <label htmlFor={`${id}-servicio`} className={labelCls}>Servicio</label>
        <FiltroCasillas
          id={`${id}-servicio`}
          opciones={opcionesServicios}
          seleccion={filtros.servicios}
          onCambio={onServicios}
          placeholder="Todos"
        />
      </div>

      <div>
        <label htmlFor={`${id}-profesional`} className={labelCls}>Profesional</label>
        <FiltroCasillas
          id={`${id}-profesional`}
          opciones={opcionesProfesionales}
          seleccion={filtros.profesionales}
          onCambio={onProfesionales}
          placeholder="Todos"
        />
      </div>

      <Boton variante="secundario" onClick={onLimpiar}>
        Limpiar filtros
      </Boton>

      <ul aria-label="Filtros activos" className="flex flex-wrap gap-1.5 items-center xl:ml-auto">
        {chips.map((c) => (
          <li
            key={c.clave}
            className="inline-flex items-center gap-1.5 rounded-full bg-primario-suave text-primario px-2.5 py-1 text-xs font-bold max-w-[260px]"
          >
            <span className="truncate">{c.texto}</span>
            {c.verFicha && (
              <button
                type="button"
                onClick={c.verFicha}
                className="shrink-0 underline decoration-primario/40 hover:decoration-primario font-bold"
              >
                Ver ficha
              </button>
            )}
            {c.quitar && (
              <button
                type="button"
                onClick={c.quitar}
                aria-label={`Quitar ${c.texto}`}
                title="Quitar"
                className="text-primario/70 hover:text-primario text-[15px] leading-none"
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
