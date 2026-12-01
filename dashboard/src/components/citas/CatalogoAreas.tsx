"use client";

import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { fmtNumero } from "@/lib/citas/detalle";
import { MAX_NOMBRE_AREA, type AreaCatalogo, type RespuestaCatalogoAreas } from "@/lib/citas/areas";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Estado } from "@/components/ui/Estado";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CLASES_CAMPO, cx } from "@/components/ui/clases";
import { clasesBoton } from "@/components/ui/Boton";

const API = "/api/admin/citas/areas/catalogo";

interface Props {
  /** Con nivel 'ver' el catálogo queda en solo consulta. */
  editable: boolean;
  /** Se llama tras cada cambio guardado (para recargar la lista de servicios). */
  onCambio: () => void;
}

const accionCls = "text-xs font-semibold text-primario hover:underline disabled:text-tinta-3 disabled:no-underline disabled:cursor-not-allowed";

/**
 * Catálogo de áreas de servicio: crear, renombrar, reordenar y eliminar
 * (solo sin servicios). «Sin clasificar» es protegida y va siempre al final.
 */
export function CatalogoAreas({ editable, onCambio }: Props) {
  const { data, mutate } = useSWR<RespuestaCatalogoAreas>(API, fetcher, { revalidateOnFocus: false });
  const [nueva, setNueva] = useState("");
  const [renombrando, setRenombrando] = useState<{ nombre: string; valor: string } | null>(null);
  const [eliminar, setEliminar] = useState<AreaCatalogo | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const areas = data?.areas ?? [];
  const editables = areas.filter((a) => !a.protegida).map((a) => a.nombre);

  async function enviar(url: string, init: RequestInit): Promise<boolean> {
    setError("");
    setGuardando(true);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "No se pudo guardar el cambio");
        return false;
      }
      await mutate();
      onCambio();
      return true;
    } catch {
      setError("No se pudo guardar el cambio");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function agregar() {
    if (await enviar(API, { method: "POST", body: JSON.stringify({ nombre: nueva }) })) setNueva("");
  }

  async function renombrar() {
    if (!renombrando) return;
    const ok = await enviar(API, {
      method: "PATCH",
      body: JSON.stringify({ nombre: renombrando.nombre, nuevoNombre: renombrando.valor }),
    });
    if (ok) setRenombrando(null);
  }

  function mover(nombre: string, paso: -1 | 1) {
    const orden = [...editables];
    const i = orden.indexOf(nombre);
    [orden[i], orden[i + paso]] = [orden[i + paso], orden[i]];
    void enviar(API, { method: "PUT", body: JSON.stringify({ orden }) });
  }

  async function confirmarEliminar() {
    if (!eliminar) return;
    const ok = await enviar(`${API}?nombre=${encodeURIComponent(eliminar.nombre)}`, { method: "DELETE" });
    if (ok) setEliminar(null);
  }

  return (
    <Tarjeta
      titulo="Catálogo de áreas"
      ayuda="Las áreas agrupan los servicios en Productividad. Renombrar un área conserva sus servicios; solo se puede eliminar un área sin servicios. «Sin clasificar» recibe los servicios cuya área ya no existe."
    >
      {error && (
        <p role="alert" className="mb-3 text-xs text-critico bg-critico-suave border border-critico/30 rounded-control px-3 py-2">
          {error}
        </p>
      )}

      <ul className="divide-y divide-borde">
        {areas.map((a) => {
          const i = editables.indexOf(a.nombre);
          const enEdicion = renombrando?.nombre === a.nombre;
          return (
            <li key={a.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
              {enEdicion ? (
                <input
                  aria-label={`Nuevo nombre de ${a.nombre}`}
                  className={cx(CLASES_CAMPO, "max-w-[280px]")}
                  maxLength={MAX_NOMBRE_AREA}
                  value={renombrando.valor}
                  onChange={(e) => setRenombrando({ nombre: a.nombre, valor: e.target.value })}
                  autoFocus
                />
              ) : (
                <span data-area className="font-semibold text-tinta min-w-[180px]">
                  {a.nombre}
                </span>
              )}
              <span className="text-xs text-tinta-3 tabular-nums">{fmtNumero(a.servicios)} servicios</span>
              {a.protegida && <Estado tono="neutral">Protegida</Estado>}

              {editable && !a.protegida && (
                <span className="ml-auto flex items-center gap-3">
                  {enEdicion ? (
                    <>
                      <button type="button" className={accionCls} disabled={guardando} onClick={renombrar}>
                        Guardar nombre
                      </button>
                      <button type="button" className={accionCls} disabled={guardando} onClick={() => setRenombrando(null)}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={accionCls} disabled={guardando || i === 0} onClick={() => mover(a.nombre, -1)}>
                        Subir
                      </button>
                      <button
                        type="button"
                        className={accionCls}
                        disabled={guardando || i === editables.length - 1}
                        onClick={() => mover(a.nombre, 1)}
                      >
                        Bajar
                      </button>
                      <button
                        type="button"
                        className={accionCls}
                        disabled={guardando}
                        onClick={() => setRenombrando({ nombre: a.nombre, valor: a.nombre })}
                      >
                        Renombrar
                      </button>
                      <button
                        type="button"
                        className={accionCls}
                        disabled={guardando || a.servicios > 0}
                        title={a.servicios > 0 ? `Tiene ${fmtNumero(a.servicios)} servicios: reasígnelos antes de eliminarla` : undefined}
                        onClick={() => setEliminar(a)}
                      >
                        Eliminar
                      </button>
                    </>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {editable && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void agregar();
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-tinta-2">
            Nueva área
            <input
              className={cx(CLASES_CAMPO, "w-[280px]")}
              maxLength={MAX_NOMBRE_AREA}
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
            />
          </label>
          <button type="submit" className={clasesBoton({ variante: "secundario" })} disabled={guardando || nueva.trim() === ""}>
            Agregar área
          </button>
        </form>
      )}

      <ConfirmModal
        open={eliminar !== null}
        title="Eliminar área"
        message={eliminar ? `¿Eliminar el área «${eliminar.nombre}»? No tiene servicios asignados.` : ""}
        confirmLabel="Eliminar área"
        variant="destructive"
        loading={guardando}
        onConfirm={confirmarEliminar}
        onCancel={() => setEliminar(null)}
      />
    </Tarjeta>
  );
}
