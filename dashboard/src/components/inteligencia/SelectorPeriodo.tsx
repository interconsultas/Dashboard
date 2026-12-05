import { useId } from "react";
import { etiquetaConCorte } from "@/lib/productividad/periodos";
import type { PeriodoCarga } from "@/lib/productividad/tipos";
import { CLASES_CAMPO, CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";

/** Mes de la carga de citas (mismo patrón que el selector de Productividad). */
export function SelectorPeriodo({
  periodo,
  periodos,
  onPeriodo,
}: {
  periodo: string | null;
  periodos: PeriodoCarga[];
  onPeriodo: (clave: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col">
        <label htmlFor={`${id}-periodo`} className={CLASES_ETIQUETA_CAMPO}>
          Mes
        </label>
        <select
          id={`${id}-periodo`}
          value={periodo ?? ""}
          onChange={(e) => onPeriodo(e.target.value)}
          disabled={periodos.length === 0}
          className={CLASES_CAMPO}
        >
          {periodos.length === 0 && <option value="">Sin cargas</option>}
          {[...periodos].reverse().map((p) => (
            <option key={p.clave} value={p.clave}>
              {etiquetaConCorte(p)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
