import Link from "next/link";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { Tarjeta } from "@/components/ui/Tarjeta";
import type { DondeActuar, FilaDondeActuar, NivelDondeActuar } from "@/lib/inteligencia/dondeActuar";
import type { Objetivo } from "@/lib/inteligencia/objetivos";
import { fmtNumero } from "@/lib/productividad/presentacion";

interface Props {
  donde: DondeActuar;
  objetivo: Objetivo;
}

const TITULO_NIVEL: Record<Exclude<NivelDondeActuar, "profesionales">, string> = { areas: "Áreas", servicios: "Servicios" };

function unidad(objetivo: Objetivo, profesionales: boolean, n: number): string {
  if (objetivo !== "disponibilidad") return `${n === 1 ? "inasistencia" : "inasistencias"} sobre la meta`;
  return profesionales ? "sin asignar sobre el promedio" : n === 1 ? "cita sin asignar" : "citas sin asignar";
}

function ayuda(objetivo: Objetivo): string {
  return objetivo === "disponibilidad"
    ? "Dónde quedan más citas ofertadas sin asignar."
    : "Dónde se concentran las inasistencias por encima de la meta.";
}

/* ── Subcomponents ───────────────────────────────── */

function Lista({ titulo, filas, objetivo, profesionales }: { titulo: string; filas: FilaDondeActuar[]; objetivo: Objetivo; profesionales: boolean }) {
  return (
    <div>
      <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-tinta-3">{titulo}</h3>
      <ol aria-label={titulo} className="mt-1 divide-y divide-borde">
        {filas.map((f) => {
          const pct = Math.round(f.aporta * 100);
          return (
            <li key={f.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-semibold text-tinta" title={f.nombre}>
                  {f.nombre}
                </span>
                <Link
                  href={f.enlace}
                  aria-label={`Ver ${f.nombre} en Productividad`}
                  className="shrink-0 text-xs font-semibold text-primario underline"
                >
                  Ver en Productividad
                </Link>
              </div>
              <p className="text-xs text-tinta-2 tabular-nums">
                <span className="font-semibold text-tinta">{fmtNumero(f.citas)}</span> {unidad(objetivo, profesionales, f.citas)}
                <span className="text-tinta-3"> · {f.detalle}</span>
              </p>
              <div className="mt-1 flex items-center gap-2">
                <div aria-hidden className="h-1.5 flex-1 rounded-full bg-superficie-2 border border-borde overflow-hidden">
                  <div className="h-full rounded-full bg-acento" style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
                <span className="w-16 text-right text-[11px] text-tinta-3 tabular-nums">aporta {pct} %</span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ── Component ──────────────────────────────────── */

/** Áreas, servicios y profesionales donde más pesa el objetivo, con enlace a Productividad. */
export function SimuladorDondeActuar({ donde, objetivo }: Props) {
  const vacio = donde.grupos.length === 0 && donde.profesionales.length === 0;
  return (
    <Tarjeta titulo="Dónde actuar" ayuda={ayuda(objetivo)}>
      {vacio ? (
        <EstadoVacio compacto titulo="Nada por encima del objetivo con este filtro" descripcion="Pruebe con otra área u otro servicio." />
      ) : (
        <div className="space-y-4">
          {donde.nivel !== "profesionales" && donde.grupos.length > 0 && (
            <Lista titulo={TITULO_NIVEL[donde.nivel]} filas={donde.grupos} objetivo={objetivo} profesionales={false} />
          )}
          {donde.profesionales.length > 0 && <Lista titulo="Profesionales" filas={donde.profesionales} objetivo={objetivo} profesionales />}
        </div>
      )}
    </Tarjeta>
  );
}
