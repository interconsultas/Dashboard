import { useId } from "react";
import { cx } from "./clases";
import { Estado, type TonoEstado } from "./Estado";

const CLASES_ICONO =
  "grid h-[34px] w-[34px] place-items-center rounded-control bg-cabecera text-white [&_svg]:h-[18px] [&_svg]:w-[18px]";

/**
 * Indicador: ícono blanco en mosaico con el degradado de la marca + etiqueta, valor grande (Sora, cifras
 * tabulares), detalle y estado opcionales. `children` va al pie (p. ej. una
 * sparkline). Se anuncia como grupo con el nombre de la etiqueta.
 */
export function TarjetaKpi({
  etiqueta,
  valor,
  icono,
  detalle,
  variacion,
  estado,
  ayuda,
  children,
  className,
}: {
  etiqueta: string;
  valor: React.ReactNode;
  icono?: React.ReactNode;
  /** Cómo se calcula el indicador: se muestra al pasar el mouse o enfocar el ícono. */
  ayuda?: string;
  detalle?: React.ReactNode;
  /** Variación frente al periodo anterior. `null` reserva la fila vacía para alinear tarjetas. */
  variacion?: React.ReactNode;
  estado?: { tono: TonoEstado; texto: React.ReactNode };
  children?: React.ReactNode;
  className?: string;
}) {
  const idAyuda = useId();
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className={cx("bg-superficie border border-borde rounded-tarjeta shadow-tarjeta px-4 pt-3.5 pb-2 min-w-0 flex flex-col", className)}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icono &&
          (ayuda ? (
            <span className="relative shrink-0">
              <button
                type="button"
                aria-label={`Cómo se calcula: ${etiqueta}`}
                aria-describedby={idAyuda}
                className={cx(CLASES_ICONO, "peer cursor-help focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario")}
              >
                <span aria-hidden>{icono}</span>
              </button>
              <span
                role="tooltip"
                id={idAyuda}
                className="pointer-events-none invisible opacity-0 peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100 transition-opacity absolute left-0 top-full mt-2 z-20 w-64 rounded-control bg-tinta px-3 py-2 text-xs font-normal normal-case tracking-normal text-white shadow-tarjeta"
              >
                {ayuda}
              </span>
            </span>
          ) : (
            <span aria-hidden className={cx(CLASES_ICONO, "shrink-0")}>
              {icono}
            </span>
          ))}
        <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-tinta-3 leading-tight">{etiqueta}</p>
      </div>
      <div data-fila="valor" className="flex items-center gap-2 mt-2 min-w-0">
        <p className="font-titulo text-[26px] font-extrabold tracking-tight text-tinta tabular-nums leading-none">{valor}</p>
        {estado && <Estado tono={estado.tono}>{estado.texto}</Estado>}
      </div>
      {detalle !== undefined && (
        <p data-fila="detalle" className="text-xs text-tinta-2 mt-1.5 min-h-[18px]">
          {detalle}
        </p>
      )}
      {variacion !== undefined && (
        <p data-fila="variacion" className="text-xs text-tinta-2 mt-0.5 min-h-[18px] flex items-center gap-1">
          {variacion}
        </p>
      )}
      {children && <div className="mt-auto pt-1">{children}</div>}
    </div>
  );
}
