"use client";

import { useMemo, useState } from "react";
import {
  MAX_GRUPOS,
  MAX_NOMBRE_GRUPO,
  MIN_GRUPOS,
  PRESETS_COMPARACION,
  rangoPorDefecto,
  validarComparacion,
  type GrupoComparacion,
} from "@/lib/informes/comparacion";
import { urlComparacion } from "@/lib/informes/descarga";
import { INFORMES } from "@/lib/informes/registro";
import { etiquetaServicio } from "@/lib/productividad/presentacion";
import type { OpcionServicio } from "@/lib/productividad/filtros";
import { Boton } from "@/components/ui/Boton";
import { Campo, Input } from "@/components/ui/Campo";
import CheckDropdown from "@/components/ui/CheckDropdown";
import { CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";
import { TarjetaInforme } from "./TarjetaInforme";
import { SelectorMes, type PropsTarjeta } from "./TarjetasInforme";

const copiar = (grupos: readonly GrupoComparacion[]) => grupos.map((g) => ({ nombre: g.nombre, servicios: [...g.servicios] }));

const mismosGrupos = (a: readonly GrupoComparacion[], b: readonly GrupoComparacion[]) =>
  a.length === b.length && a.every((g, i) => g.nombre === b[i].nombre && g.servicios.join(",") === b[i].servicios.join(","));

/** Un grupo: nombre, servicios (lista con búsqueda, con el código) y los elegidos a la vista. */
function EditorGrupo({
  indice,
  grupo,
  opciones,
  servicios,
  puedeQuitar,
  onCambio,
  onQuitar,
}: {
  indice: number;
  grupo: GrupoComparacion;
  /** Servicios que se pueden elegir: los que no están en otro grupo. */
  opciones: { value: string; label: string }[];
  servicios: readonly OpcionServicio[];
  puedeQuitar: boolean;
  onCambio: (g: GrupoComparacion) => void;
  onQuitar: () => void;
}) {
  const n = indice + 1;
  const etiqueta = (codigo: string) => {
    const s = servicios.find((x) => x.codigo === codigo);
    return s ? etiquetaServicio(s) : codigo;
  };
  const alternar = (codigo: string) =>
    onCambio({
      ...grupo,
      servicios: grupo.servicios.includes(codigo) ? grupo.servicios.filter((c) => c !== codigo) : [...grupo.servicios, codigo],
    });

  return (
    <fieldset className="rounded-control border border-borde p-3 flex flex-col gap-2.5 min-w-0">
      <legend className="px-1 text-xs font-bold text-tinta-2">Grupo {n}</legend>
      <Campo etiqueta={`Nombre del grupo ${n}`}>
        {(id) => (
          <Input id={id} value={grupo.nombre} maxLength={MAX_NOMBRE_GRUPO} onChange={(e) => onCambio({ ...grupo, nombre: e.target.value })} />
        )}
      </Campo>
      <div className="min-w-0">
        <label htmlFor={`servicios-grupo-${n}`} className={CLASES_ETIQUETA_CAMPO}>
          Servicios del grupo {n}
        </label>
        <CheckDropdown
          id={`servicios-grupo-${n}`}
          options={opciones}
          selected={grupo.servicios}
          onChange={alternar}
          onSetAll={(valores) => onCambio({ ...grupo, servicios: valores })}
          placeholder="Elija los servicios"
        />
      </div>
      {grupo.servicios.length > 0 && (
        <ul aria-label={`Servicios del grupo ${n}`} className="flex flex-wrap gap-1.5 min-w-0">
          {grupo.servicios.map((c) => (
            <li
              key={c}
              title={etiqueta(c)}
              className="inline-flex items-center gap-1.5 rounded-full bg-primario-suave text-primario px-2.5 py-1 text-xs font-bold max-w-full min-w-0"
            >
              <span className="truncate">{etiqueta(c)}</span>
              <button
                type="button"
                onClick={() => alternar(c)}
                aria-label={`Quitar ${etiqueta(c)} del grupo ${n}`}
                className="shrink-0 text-primario/70 hover:text-primario text-[15px] leading-none"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {puedeQuitar && (
        <div>
          <Boton variante="fantasma" tamano="sm" aria-label={`Quitar grupo ${n}`} onClick={onQuitar}>
            Quitar grupo
          </Boton>
        </div>
      )}
    </fieldset>
  );
}

/**
 * Comparación de servicios: rango de meses (por defecto, hasta 6 meses que
 * terminan en el último completo), un preset o grupos propios (2 a 4).
 * Se valida en el navegador con las mismas reglas que la API.
 */
export function TarjetaComparacion({ periodos, opciones }: PropsTarjeta) {
  const base = PRESETS_COMPARACION[0];
  const inicial = rangoPorDefecto(periodos);
  const [desde, setDesde] = useState(inicial?.desde ?? "");
  const [hasta, setHasta] = useState(inicial?.hasta ?? "");
  const [grupos, setGrupos] = useState<GrupoComparacion[]>(() => copiar(base.grupos));

  const esBase = mismosGrupos(base.grupos, grupos);
  const parametros = { desde, hasta, grupos };
  const error = validarComparacion(parametros);

  const todos = useMemo(
    () =>
      opciones.servicios
        .slice()
        .sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }))
        .map((s) => ({ value: s.codigo, label: etiquetaServicio(s) })),
    [opciones.servicios]
  );

  const cambiar = (i: number, g: GrupoComparacion) => setGrupos(grupos.map((x, j) => (j === i ? g : x)));

  return (
    <TarjetaInforme
      def={INFORMES.comparacion}
      urls={error ? null : { excel: urlComparacion("excel", parametros), pdf: urlComparacion("pdf", parametros) }}
      bloqueo={error ? { texto: error, error: true } : null}
    >
      {/* basis-full + min-w-0: sin esto, el bloque crece al ancho de su contenido y se sale de la tarjeta */}
      <div className="basis-full min-w-0 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <SelectorMes etiqueta="Desde" periodos={periodos} valor={desde} onCambio={setDesde} />
          <SelectorMes etiqueta="Hasta" periodos={periodos} valor={hasta} onCambio={setHasta} />
        </div>

        <div className="flex flex-col gap-1">
          <p className={CLASES_ETIQUETA_CAMPO}>Grupos a comparar</p>
          <p className="text-xs text-tinta-2">
            Viene armada con {base.grupos.map((g) => `${g.nombre} (${g.servicios.join(" + ")})`).join(" frente a ")}. Puede
            cambiar los servicios, renombrar los grupos o agregar hasta {MAX_GRUPOS}.
          </p>
          {!esBase && (
            <div>
              <Boton variante="fantasma" tamano="sm" onClick={() => setGrupos(copiar(base.grupos))}>
                Volver a {base.nombre}
              </Boton>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {grupos.map((g, i) => {
            const enOtros = new Set(grupos.flatMap((x, j) => (j === i ? [] : x.servicios)));
            return (
              <EditorGrupo
                key={i}
                indice={i}
                grupo={g}
                opciones={todos.filter((o) => !enOtros.has(o.value))}
                servicios={opciones.servicios}
                puedeQuitar={grupos.length > MIN_GRUPOS}
                onCambio={(x) => cambiar(i, x)}
                onQuitar={() => setGrupos(grupos.filter((_, j) => j !== i))}
              />
            );
          })}
        </div>
        {grupos.length < MAX_GRUPOS && (
          <div>
            <Boton
              variante="secundario"
              tamano="sm"
              onClick={() => setGrupos([...grupos, { nombre: `Grupo ${grupos.length + 1}`, servicios: [] }])}
            >
              Agregar grupo
            </Boton>
          </div>
        )}
      </div>
    </TarjetaInforme>
  );
}
