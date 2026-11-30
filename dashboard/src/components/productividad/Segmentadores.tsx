"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { FiltrosProductividad } from "@/lib/productividad/filtros";
import type { Granularidad } from "@/lib/productividad/periodos";
import { buscarProfesional, etiquetaProfesional, etiquetaServicio } from "@/lib/productividad/presentacion";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { Boton } from "@/components/ui/Boton";
import { CLASES_CAMPO, CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";
import { Segmentado } from "@/components/ui/Segmentado";

/* ── Styles ──────────────────────────────────────── */

const controlCls = `${CLASES_CAMPO} min-w-[140px] max-w-[260px]`;
const labelCls = CLASES_ETIQUETA_CAMPO;

/* ── Types ───────────────────────────────────────── */

export interface PropsSegmentadores {
  filtros: FiltrosProductividad;
  /** Periodo efectivo (el de la URL o el que resolvió el servidor). */
  periodo: string | null;
  periodos: RespuestaProductividad["periodos"];
  opciones: RespuestaProductividad["opciones"];
  onGranularidad: (g: Granularidad) => void;
  onPeriodo: (clave: string) => void;
  /** Áreas elegidas; vacía = todas. Este selector elige una sola. */
  onAreas: (areas: string[]) => void;
  onServicios: (codigos: string[]) => void;
  onProfesionales: (documentos: string[]) => void;
  onLimpiar: () => void;
  /** Abre la ficha del profesional filtrado (elegirlo no la abre sola). */
  onVerFicha?: (documento: string) => void;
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

  const profesionalFiltrado = filtros.profesionales[0] ?? null;
  const profesionalSel = opciones.profesionales.find((p) => p.documento === profesionalFiltrado) ?? null;
  const textoSel = profesionalSel ? etiquetaProfesional(profesionalSel) : profesionalFiltrado ?? "";
  const [texto, setTexto] = useState(textoSel);
  // La URL manda: si el filtro cambia por fuera (chip, Limpiar, Atrás) el buscador lo refleja
  useEffect(() => setTexto(textoSel), [textoSel]);

  function cambiarTexto(valor: string) {
    setTexto(valor);
    if (valor.trim() === "") {
      if (filtros.profesionales.length > 0) onProfesionales([]);
      return;
    }
    const documento = buscarProfesional(valor, opciones.profesionales);
    if (documento !== null && documento !== profesionalFiltrado) onProfesionales([documento]);
  }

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
        <select
          id={`${id}-area`}
          className={controlCls}
          value={filtros.areas[0] ?? ""}
          onChange={(e) => onAreas(e.target.value ? [e.target.value] : [])}
        >
          <option value="">Todas</option>
          {opciones.areas.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${id}-servicio`} className={labelCls}>Servicio</label>
        <select
          id={`${id}-servicio`}
          className={controlCls}
          value={filtros.servicios[0] ?? ""}
          onChange={(e) => onServicios(e.target.value ? [e.target.value] : [])}
        >
          <option value="">Todos</option>
          {servicios.map((s) => (
            <option key={s.codigo} value={s.codigo}>{etiquetaServicio(s)}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${id}-profesional`} className={labelCls}>Profesional</label>
        <input
          id={`${id}-profesional`}
          type="search"
          list={`${id}-profesionales`}
          placeholder="Nombre o cédula"
          autoComplete="off"
          className={controlCls}
          value={texto}
          onChange={(e) => cambiarTexto(e.target.value)}
          onBlur={() => setTexto(textoSel)}
        />
        <datalist id={`${id}-profesionales`}>
          {opciones.profesionales.map((p) => (
            <option key={p.documento} value={etiquetaProfesional(p)} />
          ))}
        </datalist>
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
