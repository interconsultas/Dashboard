import { useId } from "react";
import { clasesBoton } from "@/components/ui/Boton";
import { Chip } from "@/components/ui/Chip";
import { Estado, type TonoEstado } from "@/components/ui/Estado";
import { pctMeta } from "@/lib/metas/indicadores";
import { textoEquivalencia, textoRealismo, type NivelRealismo, type PlanObjetivo } from "@/lib/inteligencia/objetivos";
import type { ResultadoSimulador } from "@/lib/inteligencia/simulador";
import { fmtNumero, fmtPct } from "@/lib/productividad/presentacion";

interface Props {
  plan: PlanObjetivo;
  actual: ResultadoSimulador;
  /** Escenario que se ve (el del plan o el personalizado). */
  escenario: ResultadoSimulador;
  personalizado: boolean;
  /** "acumulado al 15 nov" con el mes en curso; null con el mes completo. */
  corte: string | null;
  onVolver: () => void;
}

const TONO_REALISMO: Record<NivelRealismo, TonoEstado> = {
  realista: "bien",
  exigente: "atencion",
  sin_precedente: "critico",
  sin_historial: "neutral",
};

const citasAtendidas = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmtNumero(Math.abs(n))} ${Math.abs(n) === 1 ? "cita confirmada" : "citas confirmadas"}`;

function textoYaCumple(plan: PlanObjetivo, actual: ResultadoSimulador): string {
  if (plan.objetivo === "inasistencia") {
    return `Ya cumple la meta: la inasistencia está en ${fmtPct(actual.pct_inasistencia)}, bajo la meta del ${pctMeta(actual.meta)} %.`;
  }
  if (plan.objetivo === "disponibilidad") {
    return `Ya está en su mejor nivel: ${fmtPct(actual.pct_disponibilidad)} de las citas ofertadas quedan sin asignar.`;
  }
  return "Elija cuántas citas más quiere atender.";
}

/** Plan sugerido para el objetivo: realismo, pasos numerados e implicación. */
export function SimuladorPlan({ plan, actual, escenario, personalizado, corte, onVolver }: Props) {
  const idTitulo = useId();
  const delta = escenario.atendidas - actual.atendidas;
  const equivalencia = delta !== 0 ? textoEquivalencia(delta, actual, corte) : null;
  const pedidas = plan.valorObjetivo - actual.atendidas;

  return (
    <section aria-labelledby={idTitulo} className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta overflow-hidden">
      {/* Franja con el degradado de la marca (decorativa) */}
      <div aria-hidden className="h-1.5 bg-cabecera" />
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={idTitulo} className="font-titulo text-[15px] font-bold text-tinta">
            Plan sugerido
          </h2>
          {!plan.yaCumple && <Estado tono={TONO_REALISMO[plan.realismo.nivel]}>{textoRealismo(plan.realismo)}</Estado>}
        </div>

        {plan.yaCumple ? (
          <p className="text-sm text-tinta-2">{textoYaCumple(plan, actual)}</p>
        ) : (
          <ol aria-label="Pasos del plan" className="space-y-2">
            {plan.pasos.map((p, i) => (
              <li key={p.clave} className="flex items-start gap-3">
                <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primario text-xs font-bold text-white">
                  {i + 1}
                </span>
                <span className="text-sm text-tinta">
                  <span className="sr-only">{`Paso ${i + 1}: `}</span>
                  {p.texto}
                  {p.ganancia !== 0 && (
                    <>
                      {" "}
                      <span className="font-semibold text-bien whitespace-nowrap">{citasAtendidas(p.ganancia)}</span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}

        {!plan.alcanzable && (
          <p className="text-sm text-tinta-2">
            {`Con el máximo de profesionales se llega a ${citasAtendidas(plan.escenario.atendidas - actual.atendidas)}, no a +${fmtNumero(pedidas)}.`}
          </p>
        )}

        {delta !== 0 && (
          <p className="text-sm text-tinta-2 border-t border-borde pt-3">
            <span className="font-semibold text-tinta">En total:</span>{" "}
            {`${citasAtendidas(delta)} en el periodo${equivalencia ? ` — ${equivalencia}` : ""}.`}
          </p>
        )}

        {personalizado && (
          <div className="flex flex-wrap items-center gap-2">
            <Chip>Escenario personalizado</Chip>
            <button type="button" onClick={onVolver} className={clasesBoton({ variante: "secundario", tamano: "sm" })}>
              Volver al plan sugerido
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
