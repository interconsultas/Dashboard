import { useId, useRef, useState } from "react";
import { CLASES_CAMPO, cx } from "@/components/ui/clases";
import { OBJETIVOS, type Objetivo } from "@/lib/inteligencia/objetivos";

interface Props {
  objetivo: Objetivo | null;
  /** "Noviembre 2026" */
  etiquetaPeriodo: string;
  /** Cifra de hoy de cada objetivo ("Hoy 17,3 % · meta 10 %"). */
  figuras: Record<Objetivo, string>;
  /** N de "atender N citas más" (la elegida o la sugerida). */
  citas: number;
  onElegir: (o: Objetivo) => void;
  onCitas: (n: number) => void;
}

/* Íconos (trazo, 24×24), mismo estilo que los indicadores de Productividad */
const trazo = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const DEFINICIONES: Record<Objetivo, { titulo: string; icono: React.ReactNode }> = {
  inasistencia: {
    titulo: "Llevar la inasistencia a la meta",
    icono: (
      <svg {...trazo}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 8l4 4M21 8l-4 4" />
      </svg>
    ),
  },
  disponibilidad: {
    titulo: "Aprovechar la agenda disponible",
    icono: (
      <svg {...trazo}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M9 15h6" />
      </svg>
    ),
  },
  atender: {
    titulo: "Atender más citas",
    icono: (
      <svg {...trazo}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 7v6M16 10h6" />
      </svg>
    ),
  },
};

const ICONO_ELEGIDO = (
  <svg {...trazo} className="h-4 w-4">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

/**
 * Elección del objetivo del simulador: tres tarjetas en un grupo de radio
 * (flechas para recorrerlas, como un radio nativo). La de "atender" lleva el
 * campo de N citas fuera del botón para no anidar controles.
 */
export function SimuladorObjetivos({ objetivo, etiquetaPeriodo, figuras, citas, onElegir, onCitas }: Props) {
  const idTitulo = useId();
  const idCitas = useId();
  const botones = useRef<Partial<Record<Objetivo, HTMLButtonElement | null>>>({});
  const conFoco = objetivo ?? OBJETIVOS[0];
  // Lo que se escribe en el campo de citas mientras no es un número válido
  const [borrador, setBorrador] = useState<string | null>(null);

  const mover = (desde: Objetivo, paso: number) => {
    const i = OBJETIVOS.indexOf(desde);
    const siguiente = OBJETIVOS[(i + paso + OBJETIVOS.length) % OBJETIVOS.length];
    onElegir(siguiente);
    botones.current[siguiente]?.focus();
  };

  const onTecla = (o: Objetivo) => (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      mover(o, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      mover(o, -1);
    }
  };

  const cambiarCitas = (texto: string) => {
    setBorrador(texto);
    if (!/^\d{1,6}$/.test(texto.trim())) return;
    const n = Number(texto);
    if (n > 0) onCitas(n);
  };

  return (
    <section aria-labelledby={idTitulo} className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta p-4 sm:p-5">
      <h2 id={idTitulo} className="font-titulo text-[15px] font-bold text-tinta">
        {objetivo ? `Objetivo para ${etiquetaPeriodo}` : `¿Qué quiere lograr en ${etiquetaPeriodo}?`}
      </h2>
      <div role="radiogroup" aria-labelledby={idTitulo} className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
        {OBJETIVOS.map((o) => {
          const def = DEFINICIONES[o];
          const elegido = objetivo === o;
          return (
            <div
              key={o}
              className={cx(
                "rounded-tarjeta border p-3 transition-colors",
                elegido ? "border-primario bg-primario-suave" : "border-borde bg-superficie hover:bg-superficie-2"
              )}
            >
              <button
                ref={(el) => {
                  botones.current[o] = el;
                }}
                type="button"
                role="radio"
                aria-checked={elegido}
                tabIndex={o === conFoco ? 0 : -1}
                onClick={() => onElegir(o)}
                onKeyDown={onTecla(o)}
                className="flex w-full items-start gap-3 text-left rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primario/40"
              >
                <span aria-hidden className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-control bg-cabecera text-white [&_svg]:h-[18px] [&_svg]:w-[18px]">
                  {def.icono}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-tinta">{def.titulo}</span>
                    {elegido && (
                      <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primario text-white">
                        {ICONO_ELEGIDO}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-tinta-2 tabular-nums">{figuras[o]}</span>
                </span>
              </button>
              {o === "atender" && (
                <div className="mt-2 flex items-center gap-2 pl-[46px]">
                  <label htmlFor={idCitas} className="text-xs text-tinta-2">
                    Citas confirmadas más
                  </label>
                  <input
                    id={idCitas}
                    type="number"
                    min={1}
                    step={10}
                    value={borrador ?? citas}
                    onChange={(e) => cambiarCitas(e.target.value)}
                    onBlur={() => setBorrador(null)}
                    className={cx(CLASES_CAMPO, "w-24 px-2 py-1 text-right tabular-nums")}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
