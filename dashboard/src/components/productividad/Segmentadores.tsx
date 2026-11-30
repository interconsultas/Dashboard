"use client";

import { useId, useMemo } from "react";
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

/**
 * Marca o desmarca un valor. Elegir todas las opciones equivale a no filtrar,
 * así la URL no arrastra listas largas.
 */
function alternar(seleccion: readonly string[], valor: string, opciones: readonly string[]): string[] {
  const nueva = seleccion.includes(valor) ? seleccion.filter((v) => v !== valor) : [...seleccion, valor];
  return normalizar(nueva, opciones);
}

function normalizar(seleccion: readonly string[], opciones: readonly string[]): string[] {
  return opciones.length > 0 && opciones.every((o) => seleccion.includes(o)) ? [] : [...seleccion];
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
  const valores = (o: readonly { value: string }[]) => o.map((x) => x.value);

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
        <div className={casillasCls}>
          <CheckDropdown
            id={`${id}-area`}
            options={opcionesAreas}
            selected={filtros.areas}
            onChange={(v) => onAreas(alternar(filtros.areas, v, valores(opcionesAreas)))}
            onSetAll={(v) => onAreas(normalizar(v, valores(opcionesAreas)))}
            placeholder="Todas"
            allByDefault
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${id}-servicio`} className={labelCls}>Servicio</label>
        <div className={casillasCls}>
          <CheckDropdown
            id={`${id}-servicio`}
            options={opcionesServicios}
            selected={filtros.servicios}
            onChange={(v) => onServicios(alternar(filtros.servicios, v, valores(opcionesServicios)))}
            onSetAll={(v) => onServicios(normalizar(v, valores(opcionesServicios)))}
            allByDefault
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${id}-profesional`} className={labelCls}>Profesional</label>
        <div className={casillasCls}>
          <CheckDropdown
            id={`${id}-profesional`}
            options={opcionesProfesionales}
            selected={filtros.profesionales}
            onChange={(v) => onProfesionales(alternar(filtros.profesionales, v, valores(opcionesProfesionales)))}
            onSetAll={(v) => onProfesionales(normalizar(v, valores(opcionesProfesionales)))}
            allByDefault
          />
        </div>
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
