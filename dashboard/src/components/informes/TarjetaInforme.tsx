"use client";

import { Boton } from "@/components/ui/Boton";
import { Spinner } from "@/components/ui/Spinner";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { cx } from "@/components/ui/clases";
import type { FormatoInforme } from "@/lib/informes/descarga";
import type { DefInforme } from "@/lib/informes/registro";
import { useDescarga } from "./useDescarga";

const FORMATOS: { formato: FormatoInforme; etiqueta: string; variante: "primario" | "secundario" }[] = [
  { formato: "excel", etiqueta: "Descargar Excel", variante: "primario" },
  { formato: "pdf", etiqueta: "Descargar PDF", variante: "secundario" },
];

/**
 * Tarjeta de un informe del catálogo: qué contiene (del registro), sus
 * parámetros (`children`) y los botones de Excel y PDF. Mientras uno se
 * genera, ese botón dice "Generando…" y los dos quedan deshabilitados; el
 * error del servidor aparece bajo la tarjeta.
 *
 * - `urls`: URL de cada formato; null mientras los parámetros no permiten descargar.
 * - `bloqueo`: por qué aún no se puede descargar (`error` = parámetros inválidos).
 */
export function TarjetaInforme({
  def,
  urls,
  bloqueo,
  children,
}: {
  def: DefInforme;
  urls: Record<FormatoInforme, string> | null;
  bloqueo?: { texto: string; error?: boolean } | null;
  children?: React.ReactNode;
}) {
  const { descargando, error, descargar } = useDescarga();
  const id = (f: FormatoInforme) => `${def.tipo}-${f}`;
  const ocupado = descargando !== null;

  return (
    <Tarjeta as="article" aria-label={def.titulo} aria-busy={ocupado} titulo={def.titulo} ayuda={def.descripcion}>
      <div className="flex flex-col gap-3 h-full">
        {def.aviso && <p className="rounded-control bg-primario-suave px-3 py-2 text-xs font-bold text-primario">{def.aviso}</p>}

        {children && <div className="flex flex-wrap items-end gap-3">{children}</div>}

        {bloqueo && (
          <p aria-live="polite" className={cx("text-xs", bloqueo.error ? "font-bold text-critico" : "text-tinta-2")}>
            {bloqueo.texto}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {FORMATOS.map(({ formato, etiqueta, variante }) => (
            <Boton
              key={formato}
              variante={variante}
              disabled={ocupado || urls === null}
              aria-busy={descargando === id(formato)}
              onClick={() => urls && void descargar(id(formato), urls[formato], formato)}
            >
              {descargando === id(formato) ? (
                <>
                  <Spinner className="h-3.5 w-3.5" /> Generando…
                </>
              ) : (
                etiqueta
              )}
            </Boton>
          ))}
        </div>

        {def.notaPdf && <p className="text-[11px] text-tinta-3">{def.notaPdf}</p>}

        {error && (
          <p role="alert" className="rounded-control bg-critico-suave px-3 py-2 text-xs text-critico">
            {error}
          </p>
        )}
      </div>
    </Tarjeta>
  );
}
