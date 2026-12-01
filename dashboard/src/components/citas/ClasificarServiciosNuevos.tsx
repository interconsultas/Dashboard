"use client";

import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { MAX_NOMBRE_AREA, type CambioArea, type RespuestaCatalogoAreas } from "@/lib/citas/areas";
import { CLASES_CAMPO, cx } from "@/components/ui/clases";
import { clasesBoton } from "@/components/ui/Boton";

const API_CATALOGO = "/api/admin/citas/areas/catalogo";
const API_AREAS = "/api/admin/citas/areas";
/** Valor del selector que abre el campo para crear un área. */
const NUEVA = "__nueva__";

interface Props {
  /** Servicios que la carga agregó al catálogo (quedaron en «Sin clasificar»). */
  servicios: { codigo: string; nombre: string }[];
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Resultado de una carga con servicios nuevos: cada uno entra en «Sin
 * clasificar» y aquí se le asigna el área (o se crea una nueva). Lo que no se
 * asigne queda pendiente y se puede clasificar después en Citas › Áreas.
 */
export function ClasificarServiciosNuevos({ servicios }: Props) {
  const { data, mutate } = useSWR<RespuestaCatalogoAreas>(API_CATALOGO, fetcher, { revalidateOnFocus: false });
  const areas = (data?.areas ?? []).filter((a) => !a.protegida).map((a) => a.nombre);

  const [eleccion, setEleccion] = useState<Record<string, string>>({});
  const [nuevas, setNuevas] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");

  // Un área recién creada se ofrece aunque la lista del catálogo aún no se haya recargado
  const opcionesDe = (elegida: string | undefined) =>
    elegida && elegida !== NUEVA && !areas.includes(elegida) ? [...areas, elegida] : areas;

  const cambios: CambioArea[] = servicios
    .filter((s) => eleccion[s.codigo] && eleccion[s.codigo] !== NUEVA)
    .map((s) => ({ codigo_servicio: s.codigo, area: eleccion[s.codigo] }));

  async function enviar(url: string, init: RequestInit): Promise<Record<string, unknown> | null> {
    setError("");
    setExito("");
    setGuardando(true);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No se pudo guardar el cambio");
        return null;
      }
      return json;
    } catch {
      setError("No se pudo guardar el cambio");
      return null;
    } finally {
      setGuardando(false);
    }
  }

  async function crearArea(codigo: string) {
    const nombre = (nuevas[codigo] ?? "").trim();
    const creada = await enviar(API_CATALOGO, { method: "POST", body: JSON.stringify({ nombre }) });
    if (!creada) return;
    await mutate();
    setEleccion((e) => ({ ...e, [codigo]: typeof creada.nombre === "string" ? creada.nombre : nombre }));
  }

  async function guardar() {
    const ok = await enviar(API_AREAS, { method: "PUT", body: JSON.stringify({ cambios }) });
    if (!ok) return;
    const pendientes = servicios.length - cambios.length;
    setExito(
      `${plural(cambios.length, "servicio clasificado", "servicios clasificados")}; ` +
        `${plural(pendientes, "sigue", "siguen")} en «Sin clasificar».`
    );
  }

  return (
    <div data-aviso="info" className="text-primario bg-primario-suave border border-primario/30 rounded-control px-3 py-2 space-y-2">
      <p className="font-semibold">
        {plural(servicios.length, "servicio nuevo", "servicios nuevos")} en «Sin clasificar». Asigne el área de cada uno:
      </p>

      <ul className="space-y-2">
        {servicios.map((s) => (
          <li key={s.codigo} className="flex flex-wrap items-center gap-2 text-tinta">
            <span className="min-w-[260px] text-sm">
              <span className="font-semibold tabular-nums">{s.codigo}</span> · {s.nombre}
            </span>
            <select
              aria-label={`Área de ${s.nombre}`}
              className={cx(CLASES_CAMPO, "max-w-[240px]")}
              value={eleccion[s.codigo] ?? ""}
              disabled={guardando}
              onChange={(e) => setEleccion((x) => ({ ...x, [s.codigo]: e.target.value }))}
            >
              <option value="">Sin clasificar (pendiente)</option>
              {opcionesDe(eleccion[s.codigo]).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
              <option value={NUEVA}>＋ Crear área nueva…</option>
            </select>
            {eleccion[s.codigo] === NUEVA && (
              <>
                <input
                  aria-label={`Nombre de la nueva área para ${s.nombre}`}
                  className={cx(CLASES_CAMPO, "max-w-[220px]")}
                  maxLength={MAX_NOMBRE_AREA}
                  value={nuevas[s.codigo] ?? ""}
                  onChange={(e) => setNuevas((x) => ({ ...x, [s.codigo]: e.target.value }))}
                  autoFocus
                />
                <button
                  type="button"
                  className={clasesBoton({ variante: "secundario" })}
                  disabled={guardando || (nuevas[s.codigo] ?? "").trim() === ""}
                  onClick={() => crearArea(s.codigo)}
                >
                  Crear área
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="text-xs text-critico bg-critico-suave border border-critico/30 rounded-control px-3 py-2">
          {error}
        </p>
      )}
      {exito && (
        <p role="status" className="text-xs text-bien bg-bien-suave border border-bien/30 rounded-control px-3 py-2">
          {exito}
        </p>
      )}

      <button
        type="button"
        className={clasesBoton({ variante: "secundario" })}
        disabled={guardando || cambios.length === 0}
        onClick={guardar}
      >
        Guardar áreas
      </button>
    </div>
  );
}
