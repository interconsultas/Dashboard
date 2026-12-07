import { useId } from "react";
import { cx } from "@/components/ui/clases";
import { pctMeta } from "@/lib/metas/indicadores";
import { fmtNumero } from "@/lib/productividad/presentacion";
import { palancasIguales, type ClavePalanca, type LimitesPalancas, type Palancas } from "@/lib/inteligencia/simulador";

interface Props {
  /** Palancas efectivas (ya recortadas a los límites). */
  palancas: Palancas;
  /** Valores que reproducen la realidad. */
  real: Palancas;
  /** Valores del plan sugerido (sin objetivo, la realidad): a ellos vuelve Restablecer. */
  referencia: Palancas;
  limites: LimitesPalancas;
  profesionalesBase: number;
  /** Meta de inasistencia del año (fracción). */
  meta: number;
  /** Panel desplegado. */
  abierto: boolean;
  /** Frase del objetivo con el escenario actual; null sin objetivo. */
  guia: string | null;
  onAlternar: () => void;
  onCambiar: (clave: ClavePalanca, valor: number) => void;
  /** null = todas. */
  onRestablecer: (clave: ClavePalanca | null) => void;
}

interface DefPalanca {
  clave: ClavePalanca;
  etiqueta: string;
  ayuda: string;
  /** Unidad de la interfaz: % se muestra ×100. */
  porcentaje: boolean;
  paso: number;
  fmtValor: (v: number) => string;
}

const fmtPct1 = (v: number) => `${(v * 100).toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const conSigno = (v: number, sufijo: string) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("es-CO", { maximumFractionDigits: 1 })}${sufijo}`;

function definiciones(profesionalesBase: number, meta: number): DefPalanca[] {
  return [
    {
      clave: "deltaProfesionales",
      etiqueta: "Δ profesionales",
      ayuda: "Profesionales con agenda que se suman o se quitan; la oferta crece en proporción.",
      porcentaje: false,
      paso: 1,
      fmtValor: (v) => `${conSigno(v, "")} (${fmtNumero(profesionalesBase + v)} en total)`,
    },
    {
      clave: "deltaOferta",
      etiqueta: "Δ oferta por profesional",
      ayuda: "Más o menos citas ofertadas por cada profesional.",
      porcentaje: true,
      paso: 1,
      fmtValor: (v) => conSigno(v * 100, " %"),
    },
    {
      clave: "pctDisponibilidad",
      etiqueta: "% disponibilidad objetivo",
      ayuda: "Citas ofertadas que quedan sin asignar.",
      porcentaje: true,
      paso: 0.1,
      fmtValor: fmtPct1,
    },
    {
      clave: "pctInasistencia",
      etiqueta: "% inasistencia objetivo",
      ayuda: `Citas asignadas a las que el paciente no asiste. Meta: ${pctMeta(meta)} %.`,
      porcentaje: true,
      paso: 0.1,
      fmtValor: fmtPct1,
    },
  ];
}

/* ── Subcomponents ───────────────────────────────── */

function Palanca({
  def,
  valor,
  real,
  plan,
  rango,
  textoReal,
  onCambiar,
  onRestablecer,
}: {
  def: DefPalanca;
  valor: number;
  real: number;
  /** Valor del plan (o el real sin objetivo). */
  plan: number;
  rango: { min: number; max: number };
  textoReal: string;
  onCambiar: (v: number) => void;
  onRestablecer: () => void;
}) {
  const id = useId();
  const escala = def.porcentaje ? 100 : 1;
  const aUi = (v: number) => Math.round(v * escala * 10) / 10;
  const min = aUi(rango.min);
  const max = aUi(rango.max);
  const fijo = min === max;
  const posicion = (v: number) => (max > min ? ((aUi(v) - min) / (max - min)) * 100 : 0);
  const movida = Math.abs(valor - plan) > 1e-9;
  const conPlan = Math.abs(plan - real) > 1e-9;

  const cambiar = (texto: string) => {
    if (texto.trim() === "") return;
    const n = Number(texto);
    if (!Number.isFinite(n)) return;
    onCambiar(n / escala);
  };

  return (
    <div className="py-3 border-b border-borde last:border-b-0">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={`${id}-rango`} className="text-sm font-semibold text-primario">
          {def.etiqueta}
        </label>
        <button
          type="button"
          onClick={onRestablecer}
          disabled={!movida}
          aria-label={`Restablecer ${def.etiqueta}`}
          className="text-[11px] font-semibold text-primario underline disabled:no-underline disabled:text-referencia"
        >
          Restablecer
        </button>
      </div>
      <p className="text-[11px] text-tinta-3">{def.ayuda}</p>
      <div className="flex items-center gap-3 mt-2">
        <div className="relative flex-1">
          <input
            id={`${id}-rango`}
            type="range"
            min={min}
            max={max}
            step={def.paso}
            value={aUi(valor)}
            disabled={fijo}
            aria-valuetext={def.fmtValor(valor)}
            onChange={(e) => cambiar(e.target.value)}
            className="w-full accent-primario"
          />
          {!fijo && (
            <span
              aria-hidden
              title="Valor real"
              className="absolute top-full -mt-0.5 h-2 w-0.5 bg-tinta-3 rounded"
              style={{ left: `calc(${posicion(real)}% - 1px)` }}
            />
          )}
          {!fijo && conPlan && (
            <span
              aria-hidden
              title="Valor del plan"
              className="absolute top-full -mt-0.5 h-2.5 w-1 bg-primario rounded"
              style={{ left: `calc(${posicion(plan)}% - 2px)` }}
            />
          )}
        </div>
        <input
          type="number"
          min={min}
          max={max}
          step={def.paso}
          value={aUi(valor)}
          disabled={fijo}
          aria-label={`${def.etiqueta} (valor)`}
          onChange={(e) => cambiar(e.target.value)}
          className="w-20 rounded-control border border-borde bg-superficie px-2 py-1 text-sm text-right text-primario tabular-nums"
        />
        <span className="w-4 text-xs text-tinta-3">{def.porcentaje ? "%" : ""}</span>
      </div>
      {/* El valor elegido ya está en el campo: debajo solo van la referencia real y la del plan */}
      <p className="text-[11px] text-tinta-3 mt-1.5">{textoReal}</p>
    </div>
  );
}

/* ── Component ──────────────────────────────────── */

/**
 * "Ajustar el escenario": panel desplegable con un deslizador y un campo
 * numérico por palanca. Las palancas parten del plan sugerido; la guía dice,
 * mientras se mueven, cuánto falta para el objetivo.
 */
export function SimuladorPalancas({
  palancas,
  real,
  referencia,
  limites,
  profesionalesBase,
  meta,
  abierto,
  guia,
  onAlternar,
  onCambiar,
  onRestablecer,
}: Props) {
  const idPanel = useId();
  const defs = definiciones(profesionalesBase, meta);
  const textoReal = (d: DefPalanca) => {
    if (d.clave === "deltaProfesionales") {
      return (
        `Real: ${fmtNumero(profesionalesBase)} ${profesionalesBase === 1 ? "profesional" : "profesionales"}` +
        (palancas.deltaProfesionales !== 0 ? ` · escenario: ${fmtNumero(profesionalesBase + palancas.deltaProfesionales)}` : "")
      );
    }
    if (d.clave === "deltaOferta") return "Real: oferta actual";
    const plan = Math.abs(referencia[d.clave] - real[d.clave]) > 1e-9 ? ` · plan: ${fmtPct1(referencia[d.clave])}` : "";
    return `Real: ${fmtPct1(real[d.clave])}${plan}`;
  };

  return (
    <section aria-label="Palancas del escenario" className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta">
      <div className="flex items-center justify-between gap-2 p-4">
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={idPanel}
          onClick={onAlternar}
          className="flex items-center gap-2 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primario/40"
        >
          <span aria-hidden className={cx("text-primario transition-transform", abierto && "rotate-90")}>
            ▸
          </span>
          <span className="font-titulo text-sm font-bold text-tinta">Ajustar el escenario</span>
        </button>
        {abierto && (
          <button
            type="button"
            onClick={() => onRestablecer(null)}
            disabled={palancasIguales(palancas, referencia)}
            className="text-xs font-semibold text-primario border border-borde rounded-control px-2 py-1 hover:bg-superficie-2 disabled:opacity-40"
          >
            Restablecer todo
          </button>
        )}
      </div>
      {abierto && (
        <div id={idPanel} className="px-4 pb-4">
          {guia && (
            <p aria-live="polite" className="rounded-control bg-primario-suave px-3 py-2 text-sm text-primario">
              {guia}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 md:gap-x-6">
            {defs.map((d) => (
              <Palanca
                key={d.clave}
                def={d}
                valor={palancas[d.clave]}
                real={real[d.clave]}
                plan={referencia[d.clave]}
                rango={limites[d.clave]}
                textoReal={textoReal(d)}
                onCambiar={(v) => onCambiar(d.clave, v)}
                onRestablecer={() => onRestablecer(d.clave)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
