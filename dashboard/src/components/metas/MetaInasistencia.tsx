"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { META_INASISTENCIA_POR_DEFECTO, metaVigente, pctMeta, type MetaAnio } from "@/lib/metas/indicadores";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { CLASES_CAMPO, cx } from "@/components/ui/clases";
import { clasesBoton } from "@/components/ui/Boton";

const API = "/api/admin/metas/indicadores";

interface Props {
  /** Año elegido en la vista de Metas. */
  anio: number;
  /** Con nivel 'ver' la meta queda en solo consulta. */
  editable: boolean;
}

/** Porcentaje del campo (texto con punto o coma) como fracción válida, o null. */
function fraccion(texto: string): number | null {
  const n = Number(texto.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n >= 100) return null;
  return Number((n / 100).toFixed(4));
}

/**
 * Meta de inasistencia del año (Metas): la evalúan las tarjetas, la tendencia,
 * los destacados, los informes e Inteligencia para los periodos de ese año.
 * Un año sin meta propia usa la del año anterior más reciente.
 */
export function MetaInasistencia({ anio, editable }: Props) {
  const { data, mutate } = useSWR<{ inasistencia: MetaAnio[] }>(API, fetcher, { revalidateOnFocus: false });
  const vigente = metaVigente(data?.inasistencia ?? [], anio);
  const propia = vigente.anio_origen === anio;

  const [texto, setTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");

  // Al cambiar de año o llegar datos, el campo vuelve a la meta vigente
  useEffect(() => {
    setTexto(String(Number((vigente.valor * 100).toFixed(2))));
    setError("");
    setExito("");
  }, [anio, vigente.valor]);

  const valor = fraccion(texto);

  async function guardar() {
    if (valor === null) return;
    setError("");
    setExito("");
    setGuardando(true);
    try {
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anio, valor }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No se pudo guardar la meta");
        return;
      }
      await mutate();
      setExito(`Meta de ${anio} guardada: ${pctMeta(valor)} %`);
    } catch {
      setError("No se pudo guardar la meta");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Tarjeta
      titulo="Meta de inasistencia"
      ayuda="Inasistencia máxima (inasistidas ÷ asignadas) para los periodos de este año. La usan las tarjetas, la tendencia, los profesionales destacados, los informes e Inteligencia."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-tinta-2">
          Meta de inasistencia {anio} (%)
          <input
            type="number"
            inputMode="decimal"
            min={0.1}
            max={99.9}
            step={0.1}
            className={cx(CLASES_CAMPO, "w-[120px]")}
            value={texto}
            disabled={!editable || guardando}
            onChange={(e) => {
              setTexto(e.target.value);
              setExito("");
            }}
          />
        </label>
        {editable && (
          <button
            type="button"
            className={clasesBoton({ variante: "secundario" })}
            disabled={guardando || valor === null}
            onClick={guardar}
          >
            {guardando ? "Guardando…" : "Guardar meta"}
          </button>
        )}
      </div>

      {!propia && (
        <p className="mt-2 text-xs text-tinta-3">
          {vigente.anio_origen === null
            ? `Usa el valor por defecto (${pctMeta(META_INASISTENCIA_POR_DEFECTO)} %) hasta que guarde una para ${anio}.`
            : `Usa la meta de ${vigente.anio_origen} hasta que guarde una para ${anio}.`}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-critico bg-critico-suave border border-critico/30 rounded-control px-3 py-2">
          {error}
        </p>
      )}
      {exito && (
        <p role="status" className="mt-2 text-xs text-bien bg-bien-suave border border-bien/30 rounded-control px-3 py-2">
          {exito}
        </p>
      )}
    </Tarjeta>
  );
}
