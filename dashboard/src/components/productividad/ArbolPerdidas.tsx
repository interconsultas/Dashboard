"use client";

import { useMemo, useRef } from "react";
import { opcionesArbol } from "@/lib/productividad/graficas";
import type { ColoresArea } from "@/lib/productividad/presentacion";
import type { NodoArea } from "@/lib/productividad/tipos";
import { Grafico } from "./Grafico";
import { Panel, SinDatos, conPeriodo } from "./Panel";

interface Props {
  arbol: NodoArea[];
  /** Color guardado de cada área. */
  colores: ColoresArea;
  /** Áreas filtradas: una hace zoom a sus servicios; varias muestran solo esas. */
  areasSel: string[];
  /** Servicios filtrados: se resaltan dentro de su área. */
  serviciosSel?: string[];
  /** Etiqueta corta del periodo seleccionado ("Oct 2026"); va entre paréntesis en el título. */
  periodo?: string | null;
  onArea: (area: string | null) => void;
  onServicio: (codigo: string) => void;
}

const SIN_SELECCION: string[] = [];

interface ParamsClic {
  data?: { name?: string; area?: string; codigo?: string };
}

export function ArbolPerdidas({ arbol, colores, areasSel, serviciosSel = SIN_SELECCION, periodo, onArea, onServicio }: Props) {
  const opcion = useMemo(() => opcionesArbol(arbol, colores, areasSel, serviciosSel), [arbol, colores, areasSel, serviciosSel]);

  const actual = useRef({ onArea, onServicio });
  actual.current = { onArea, onServicio };
  const eventos = useMemo(
    () => ({
      click: (p: ParamsClic) => {
        if (p.data?.codigo) actual.current.onServicio(p.data.codigo);
        else if (p.data?.area) actual.current.onArea(p.data.area);
      },
    }),
    []
  );

  return (
    <Panel
      titulo={conPeriodo("Citas perdidas por área y servicio", periodo)}
      ayuda="Inasistidas + disponibles. Clic en un área para ver sus servicios; clic en un servicio para filtrarlo."
    >
      {areasSel.length > 0 && (
        <div className="flex items-center gap-2 mb-2 text-sm">
          <button
            type="button"
            onClick={() => onArea(null)}
            className="text-primario font-medium hover:underline"
          >
            ← Todas las áreas
          </button>
          <span className="text-referencia">/</span>
          <span className="font-semibold text-tinta-2">{areasSel.join(", ")}</span>
        </div>
      )}
      {arbol.length === 0 ? (
        <SinDatos>No hay citas perdidas en el periodo.</SinDatos>
      ) : (
        <Grafico
          opcion={opcion}
          etiqueta="Citas perdidas por área y servicio"
          eventos={eventos}
          className="flex-1 min-h-[272px]"
        />
      )}
    </Panel>
  );
}
