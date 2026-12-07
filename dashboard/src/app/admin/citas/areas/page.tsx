"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePuedeEditar } from "@/components/layout/RolContext";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { fmtPeriodo } from "@/lib/periodo";
import { fmtNumero } from "@/lib/citas/detalle";
import { AREA_SIN_CLASIFICAR, type AreasServicio, type CambioArea } from "@/lib/citas/areas";
import { SkeletonTable } from "@/components/ui/SkeletonCard";
import { ErrorState } from "@/components/layout/ErrorState";
import { EncabezadoPagina } from "@/components/layout/EncabezadoPagina";
import { CatalogoAreas } from "@/components/citas/CatalogoAreas";

const API = "/api/admin/citas/areas";

/** Área elegida por código de servicio. */
type Seleccion = Record<string, string>;

export default function AreasServicioPage() {
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  /** Servicio que se está guardando y último guardado (para confirmarlo en su fila). */
  const [guardando, setGuardando] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<CambioArea | null>(null);
  const [error, setError] = useState("");
  /** Sube con cada asignación guardada: el catálogo recarga sus conteos de servicios. */
  const [versionServicios, setVersionServicios] = useState(0);

  // Sin revalidar al enfocar: la tabla no debe recargarse mientras se edita
  // Con nivel 'ver' la página queda en solo consulta (la API rechaza las escrituras)
  const editable = usePuedeEditar("citas");
  const {
    data,
    error: errorCarga,
    isLoading,
    mutate,
  } = useSWR<AreasServicio>(API, fetcher, { revalidateOnFocus: false });

  const originales = useMemo(() => {
    const s: Seleccion = {};
    (data?.servicios ?? []).forEach((f) => {
      s[f.codigo_servicio] = f.area;
    });
    return s;
  }, [data]);

  // Cada vez que llegan datos del servidor la tabla vuelve a lo guardado
  useEffect(() => {
    setSeleccion(originales);
  }, [originales]);

  /** Elegir un área la guarda al instante; si falla, la fila vuelve a su área. */
  async function asignar(cambio: CambioArea) {
    const anterior = seleccion[cambio.codigo_servicio];
    setSeleccion((prev) => ({ ...prev, [cambio.codigo_servicio]: cambio.area }));
    setError("");
    setGuardado(null);
    setGuardando(cambio.codigo_servicio);
    try {
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cambios: [cambio] }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No se pudo guardar el área");
        setSeleccion((prev) => ({ ...prev, [cambio.codigo_servicio]: anterior }));
        return;
      }
      await mutate();
      setGuardado(cambio);
      setVersionServicios((v) => v + 1);
    } catch {
      setError("No se pudo guardar el área");
      setSeleccion((prev) => ({ ...prev, [cambio.codigo_servicio]: anterior }));
    } finally {
      setGuardando(null);
    }
  }

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        migas={[{ etiqueta: "Administración" }, { etiqueta: "Citas", href: "/admin/citas" }, { etiqueta: "Áreas de servicio" }]}
        titulo="Áreas de servicio"
        subtitulo="Área de productividad a la que pertenece cada servicio de Agenda Web"
        acciones={
          editable ? undefined : (
            <p className="text-xs text-tinta-3 bg-superficie-2 border border-borde rounded-control px-3 py-2">
              Solo consulta: no puede cambiar las áreas.
            </p>
          )
        }
      />

      {/* Un cambio en el catálogo (p. ej. renombrar) cambia las áreas de los servicios */}
      <CatalogoAreas editable={editable} onCambio={() => void mutate()} version={versionServicios} />

      {errorCarga && !data ? (
        <ErrorState
          error={errorCarga}
          reset={() => mutate()}
          titulo="No se pudieron cargar las áreas de servicio"
        />
      ) : isLoading || !data ? (
        <SkeletonTable rows={8} />
      ) : (
        <>
          {error && (
            <p className="text-xs text-critico bg-critico-suave border border-critico/30 rounded-control px-3 py-2">
              {error}
            </p>
          )}

          <div className="overflow-x-auto bg-superficie rounded-tarjeta border border-borde shadow-tarjeta">
            <table className="tabla tabla-texto">
              <thead>
                <tr>
                  {[
                    "Código",
                    "Servicio",
                    `Asignadas ${fmtPeriodo(data.periodo)}`,
                    "Área",
                  ].map((h, i) => (
                    <th
                      key={i}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.servicios.length === 0 && (
                  <tr>
                    <td colSpan={4} className="text-center !py-10 text-tinta-3">
                      No hay servicios cargados
                    </td>
                  </tr>
                )}
                {data.servicios.map((f) => (
                  <tr key={f.codigo_servicio}>
                    <td className="text-tinta-3 tabular-nums">{f.codigo_servicio}</td>
                    <td className="font-medium text-tinta">{f.nombre_servicio}</td>
                    <td className="text-tinta-3 tabular-nums">
                      {fmtNumero(f.asignadas)}
                    </td>
                    <td>
                      <select
                        className="w-full max-w-xs border border-borde rounded-control px-3 py-1.5 text-sm text-tinta-2 focus:outline-none"
                        aria-label={`Área de ${f.nombre_servicio}`}
                        value={seleccion[f.codigo_servicio] ?? f.area}
                        disabled={!editable || guardando === f.codigo_servicio}
                        onChange={(e) => void asignar({ codigo_servicio: f.codigo_servicio, area: e.target.value })}
                      >
                        {data.areas.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                      <p aria-live="polite" className="text-xs mt-1 empty:hidden">
                        {guardando === f.codigo_servicio ? (
                          <span className="text-tinta-3">Guardando…</span>
                        ) : guardado?.codigo_servicio === f.codigo_servicio ? (
                          <span className="text-bien">Guardado en {guardado.area}</span>
                        ) : f.area === AREA_SIN_CLASIFICAR ? (
                          <span className="text-atencion">Pendiente de clasificar</span>
                        ) : null}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-tinta-3">
            Al elegir un área se guarda al instante. Los servicios nuevos entran en «Sin clasificar» y
            su área se asigna en el resultado de la carga o aquí. Un área elegida queda fija: las
            cargas siguientes no la cambian.
          </p>
        </>
      )}
    </div>
  );
}
