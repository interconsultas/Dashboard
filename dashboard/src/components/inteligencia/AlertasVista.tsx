"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { fetcher, FetchError } from "@/lib/fetcher";
import { queryPestana, type Pestana } from "@/lib/inteligencia/parametros";
import type { CambioRegla, NuevaRegla } from "@/lib/inteligencia/reglas";
import type { RespuestaAlertas } from "@/lib/inteligencia/tipos";
import { etiquetaConCorte } from "@/lib/productividad/periodos";
import { usePuedeEditar, usePuedeVer } from "@/components/layout/RolContext";
import { Spinner } from "@/components/ui/Spinner";
import { ListaAlertas } from "./ListaAlertas";
import { PanelPrioridades } from "./PanelPrioridades";
import { PanelProyeccion } from "./PanelProyeccion";
import { PanelReglas } from "./PanelReglas";
import { EncabezadoInteligencia } from "./PestanasInteligencia";

const API = "/api/inteligencia/alertas";
const API_REGLAS = "/api/inteligencia/reglas";

const opcionesSWR = {
  keepPreviousData: true,
  revalidateOnFocus: false,
  onErrorRetry(err: unknown, _key: string, _config: unknown, revalidate: (o: { retryCount: number }) => void, { retryCount }: { retryCount: number }) {
    if (err instanceof FetchError && err.status === 503 && retryCount < 5) {
      setTimeout(() => revalidate({ retryCount }), 3000 * (retryCount + 1));
    }
  },
};

/** Escribe en /api/inteligencia/reglas; un error lleva el mensaje de la API. */
async function enviarReglas(metodo: "PUT" | "POST" | "DELETE", url: string, cuerpo: unknown, errorPorDefecto: string): Promise<void> {
  const res = await fetch(url, {
    method: metodo,
    headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  if (!res.ok) {
    const info = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(info?.error ?? errorPorDefecto);
  }
}

const guardarReglas = (cambios: CambioRegla[]) => enviarReglas("PUT", API_REGLAS, { reglas: cambios }, "No se pudieron guardar las reglas");
const crearRegla = (regla: NuevaRegla) => enviarReglas("POST", API_REGLAS, regla, "No se pudo crear la regla");
const eliminarRegla = (clave: string) =>
  enviarReglas("DELETE", `${API_REGLAS}?clave=${encodeURIComponent(clave)}`, undefined, "No se pudo eliminar la regla");

/**
 * Inteligencia › Alertas, vista ejecutiva: primero la proyección del
 * siguiente periodo, luego las prioridades (máximo 5), la lista completa de
 * alertas plegada y las reglas. Siempre evalúa el último mes cargado
 * (`?pestana=alertas`).
 */
export function AlertasVista() {
  const router = useRouter();
  const pathname = usePathname();
  const veProductividad = usePuedeVer("/dashboard/productividad");
  const editable = usePuedeEditar("inteligencia");
  const [verTodas, setVerTodas] = useState(false);
  const { data, error, isValidating, isLoading, mutate } = useSWR<RespuestaAlertas>(API, fetcher, opcionesSWR);

  const onPestana = (p: Pestana) => {
    if (p === "alertas") return;
    const qs = queryPestana(p, { periodo: null });
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const onGuardar = async (cambios: CambioRegla[]) => {
    await guardarReglas(cambios);
    await mutate();
  };
  const onCrear = async (regla: NuevaRegla) => {
    await crearRegla(regla);
    await mutate();
  };
  const onEliminar = async (clave: string) => {
    await eliminarRegla(clave);
    await mutate();
  };

  const encabezado = (
    <EncabezadoInteligencia pestana="alertas" onPestana={onPestana}>
      {isValidating && !isLoading && <Spinner className="h-4 w-4 text-primario/50" />}
      {data?.periodo && <p className="text-xs text-tinta-3">Último periodo: {etiquetaConCorte(data.periodo)}</p>}
    </EncabezadoInteligencia>
  );

  let cuerpo: React.ReactNode;
  if (error && !data) {
    cuerpo = (
      <div role="alert" className="bg-critico-suave rounded-tarjeta border border-critico/20 p-6 text-sm text-critico">
        {error instanceof Error ? error.message : "Error al consultar los datos"}
      </div>
    );
  } else if (!data) {
    cuerpo = (
      <div data-testid="alertas-cargando" className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 skeleton h-[360px] rounded-tarjeta" />
        <div className="lg:col-span-5 skeleton h-[360px] rounded-tarjeta" />
      </div>
    );
  } else {
    cuerpo = (
      <div className="space-y-3">
        {data.periodo === null && (
          <div className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta p-6 text-center text-sm text-tinta-3">
            No hay cargas de citas: no hay nada que evaluar.
          </div>
        )}
        {data.periodo && (
          <PanelProyeccion
            areas={data.proyeccion.areas}
            servicios={data.proyeccion.servicios}
            siguiente={data.siguiente}
            meta={data.meta}
            minPeriodos={data.min_periodos_proyeccion}
            periodosCargados={data.periodos_cargados}
          />
        )}
        {data.periodo && (
          <PanelPrioridades prioridades={data.prioridades} impactoMinimo={data.impacto_minimo} veProductividad={veProductividad} />
        )}
        <div className="space-y-3">
          <button
            type="button"
            aria-expanded={verTodas}
            aria-controls="todas-las-alertas"
            onClick={() => setVerTodas((v) => !v)}
            className="w-full flex items-center justify-between gap-2 bg-superficie rounded-tarjeta border border-borde shadow-tarjeta px-4 py-3 text-sm font-semibold text-primario"
          >
            <span>{`${verTodas ? "Ocultar" : "Ver"} todas las alertas (${data.total})`}</span>
            <span aria-hidden className={`transition-transform ${verTodas ? "rotate-180" : ""}`}>▾</span>
          </button>
          {verTodas && (
            <div id="todas-las-alertas">
              <ListaAlertas alertas={data.alertas} reglas={data.reglas} veProductividad={veProductividad} />
            </div>
          )}
        </div>
        <PanelReglas
          reglas={data.reglas}
          editable={editable}
          meta={data.meta}
          // Las áreas de areas_servicio ya vienen en la proyección (una serie por área)
          areas={data.proyeccion.areas.map((a) => a.id)}
          onGuardar={onGuardar}
          onCrear={onCrear}
          onEliminar={onEliminar}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {encabezado}
      {cuerpo}
    </div>
  );
}
