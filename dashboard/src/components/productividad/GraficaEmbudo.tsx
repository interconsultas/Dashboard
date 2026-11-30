"use client";

import { useMemo } from "react";
import { opcionesEmbudo } from "@/lib/productividad/graficas";
import type { Embudo } from "@/lib/productividad/tipos";
import { Grafico } from "./Grafico";
import { Panel, SinDatos, conPeriodo } from "./Panel";

export function GraficaEmbudo({ embudo, periodo }: { embudo: Embudo | null; periodo?: string | null }) {
  const opcion = useMemo(() => (embudo ? opcionesEmbudo(embudo) : null), [embudo]);

  return (
    <Panel titulo={conPeriodo("Embudo de la agenda", periodo)} ayuda="Dónde se pierden las citas en el periodo seleccionado.">
      {!opcion || !embudo || embudo.ofertadas === 0 ? (
        <SinDatos>No hay citas ofertadas con los filtros actuales.</SinDatos>
      ) : (
        <Grafico opcion={opcion} etiqueta="Embudo de la agenda" className="flex-1 min-h-[300px]" />
      )}
    </Panel>
  );
}
