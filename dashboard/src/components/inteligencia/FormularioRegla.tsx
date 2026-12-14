"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { CLASES_CAMPO, CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";
import {
  ETIQUETA_INDICADOR,
  ETIQUETA_NIVEL,
  ETIQUETA_OPERADOR,
  INDICADORES,
  MAX_NOMBRE_REGLA,
  MAX_PERIODOS_REGLA,
  NIVELES,
  OPERADORES,
  VOLUMEN_INDICADOR,
  describirCondicion,
  validarNuevaRegla,
  type Gravedad,
  type Indicador,
  type NivelRegla,
  type NuevaRegla,
  type Operador,
} from "@/lib/inteligencia/reglas";

interface Borrador {
  nombre: string;
  indicador: Indicador;
  nivel: NivelRegla;
  /** "" = todas las áreas. */
  area: string;
  operador: Operador;
  /** Texto del campo en % (20 = 0,2). */
  umbral: string;
  periodos: string;
  minimo: string;
  gravedad: Gravedad;
}

const INICIAL: Borrador = {
  nombre: "",
  indicador: "inasistencia",
  nivel: "servicio",
  area: "",
  operador: "mayor",
  umbral: "",
  periodos: "1",
  minimo: "30",
  gravedad: "media",
};

const aNumero = (t: string) => (t.trim() === "" ? null : Number(t));

/** Borrador → cuerpo de POST (umbral en fracción); la validación es la misma de la API. */
function cuerpoDe(b: Borrador) {
  const umbral = aNumero(b.umbral);
  return {
    nombre: b.nombre,
    indicador: b.indicador,
    nivel: b.nivel,
    area: b.area || null,
    operador: b.operador,
    umbral: umbral === null ? null : Math.round(umbral * 100) / 10000,
    periodos: aNumero(b.periodos),
    minimo: aNumero(b.minimo),
    gravedad: b.gravedad,
    activa: true,
  };
}

function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: (id: string, ayudaId?: string) => ReactNode }) {
  const id = useId();
  const ayudaId = ayuda ? `${id}-ayuda` : undefined;
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className={CLASES_ETIQUETA_CAMPO}>
        {etiqueta}
      </label>
      {children(id, ayudaId)}
      {ayuda && (
        <span id={ayudaId} className="text-[11px] text-tinta-3 mt-0.5">
          {ayuda}
        </span>
      )}
    </div>
  );
}

/**
 * Alta de una regla personalizada. Por profesional solo hay inasistencia del
 * último mes: al elegir ese nivel el indicador y los meses quedan fijos.
 */
export function FormularioRegla({
  areas,
  nombresExistentes,
  onCrear,
  onCancelar,
}: {
  areas: readonly string[];
  nombresExistentes: readonly string[];
  onCrear: (regla: NuevaRegla) => Promise<void>;
  onCancelar: () => void;
}) {
  const [b, setB] = useState<Borrador>(INICIAL);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const profesional = b.nivel === "profesional";
  const fijar = (parcial: Partial<Borrador>) => setB((x) => ({ ...x, ...parcial }));

  const validacion = validarNuevaRegla(cuerpoDe(b), areas);
  const vistaPrevia = "regla" in validacion ? describirCondicion(validacion.regla) : null;

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    if ("error" in validacion) return setError(validacion.error);
    const regla = validacion.regla;
    const nombre = regla.nombre.toLocaleLowerCase("es");
    if (nombresExistentes.some((n) => n.toLocaleLowerCase("es") === nombre)) {
      return setError(`Ya existe una regla llamada «${regla.nombre}»`);
    }
    setGuardando(true);
    setError(null);
    try {
      await onCrear(regla);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la regla");
    } finally {
      setGuardando(false);
    }
  };

  const campo = `${CLASES_CAMPO} w-full`;

  return (
    <form
      aria-label="Nueva regla de alerta"
      onSubmit={(e) => void crear(e)}
      noValidate
      className="mb-3 rounded-control border border-borde bg-fondo p-3"
    >
      <h3 className="font-titulo text-sm font-bold text-tinta mb-2">Nueva regla</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <Campo etiqueta="Nombre">
            {(id) => (
              <input
                id={id}
                type="text"
                maxLength={MAX_NOMBRE_REGLA}
                value={b.nombre}
                onChange={(e) => fijar({ nombre: e.target.value })}
                className={campo}
              />
            )}
          </Campo>
        </div>
        <Campo etiqueta="Nivel">
          {(id) => (
            <select
              id={id}
              value={b.nivel}
              onChange={(e) => {
                const nivel = e.target.value as NivelRegla;
                fijar(nivel === "profesional" ? { nivel, indicador: "inasistencia", periodos: "1" } : { nivel });
              }}
              className={campo}
            >
              {NIVELES.map((n) => (
                <option key={n} value={n}>
                  {ETIQUETA_NIVEL[n]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Indicador" ayuda={profesional ? "Por profesional solo hay inasistencia del último mes" : undefined}>
          {(id, ayudaId) => (
            <select
              id={id}
              aria-describedby={ayudaId}
              value={b.indicador}
              onChange={(e) => fijar({ indicador: e.target.value as Indicador })}
              className={campo}
            >
              {INDICADORES.map((i) => (
                <option key={i} value={i} disabled={profesional && i !== "inasistencia"}>
                  {ETIQUETA_INDICADOR[i]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Área">
          {(id) => (
            <select id={id} value={b.area} onChange={(e) => fijar({ area: e.target.value })} className={campo}>
              <option value="">Todas las áreas</option>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Condición">
          {(id) => (
            <select id={id} value={b.operador} onChange={(e) => fijar({ operador: e.target.value as Operador })} className={campo}>
              {OPERADORES.map((o) => (
                <option key={o} value={o}>
                  {ETIQUETA_OPERADOR[o]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Umbral (%)">
          {(id) => (
            <input
              id={id}
              type="number"
              min={0}
              max={100}
              step="any"
              value={b.umbral}
              onChange={(e) => fijar({ umbral: e.target.value })}
              className={campo}
            />
          )}
        </Campo>
        <Campo etiqueta="Meses seguidos">
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={MAX_PERIODOS_REGLA}
              value={profesional ? "1" : b.periodos}
              disabled={profesional}
              onChange={(e) => fijar({ periodos: e.target.value })}
              className={campo}
            />
          )}
        </Campo>
        <Campo etiqueta="Mínimo de citas" ayuda={`Citas ${VOLUMEN_INDICADOR[b.indicador]} en cada mes`}>
          {(id, ayudaId) => (
            <input
              id={id}
              type="number"
              min={0}
              aria-describedby={ayudaId}
              value={b.minimo}
              onChange={(e) => fijar({ minimo: e.target.value })}
              className={campo}
            />
          )}
        </Campo>
        <Campo etiqueta="Gravedad">
          {(id) => (
            <select id={id} value={b.gravedad} onChange={(e) => fijar({ gravedad: e.target.value as Gravedad })} className={campo}>
              <option value="alta">Alta</option>
              <option value="media">Media</option>
            </select>
          )}
        </Campo>
      </div>

      {vistaPrevia && <p className="text-xs text-tinta-3 mt-3">Alerta cuando: {vistaPrevia}</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm text-critico bg-critico-suave rounded-control px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 mt-3">
        <button
          type="button"
          disabled={guardando}
          onClick={onCancelar}
          className="px-3 py-1.5 text-sm font-medium rounded-control text-tinta-2 bg-superficie hover:bg-borde disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={guardando}
          className="px-3 py-1.5 text-sm font-medium rounded-control bg-primario text-white hover:bg-primario-oscuro disabled:opacity-50"
        >
          Crear regla
        </button>
      </div>
    </form>
  );
}
