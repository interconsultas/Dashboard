"use client";

import { useMemo } from "react";
import { opcionesEmbudo } from "@/lib/productividad/graficas";
import type { Embudo } from "@/lib/productividad/tipos";
import { Grafico } from "./Grafico";
import { Panel, SinDatos, conPeriodo } from "./Panel";

const TITULO = "A dónde va la agenda";

/** Reparto de las citas ofertadas (sankey); `meta`: meta de inasistencia del año (fracción). */
export function GraficaEmbudo({ embudo, meta, periodo }: { embudo: Embudo | null; meta: number; periodo?: string | null }) {
  const opcion = useMemo(() => (embudo ? opcionesEmbudo(embudo, meta) : null), [embudo, meta]);

  return (
    <Panel titulo={conPeriodo(TITULO, periodo)} ayuda="Cómo se reparten las citas ofertadas en el periodo seleccionado.">
      {!opcion || !embudo || embudo.ofertadas === 0 ? (
        <SinDatos>No hay citas ofertadas con los filtros actuales.</SinDatos>
      ) : (
        <Grafico opcion={opcion} etiqueta={TITULO} className="flex-1 min-h-[300px]" />
      )}
    </Panel>
  );
}
