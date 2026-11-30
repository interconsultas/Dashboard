import { cx } from "./clases";
import { Estado, type TonoEstado } from "./Estado";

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
  children,
  className,
}: {
  etiqueta: string;
  valor: React.ReactNode;
  icono?: React.ReactNode;
  detalle?: React.ReactNode;
  /** Variación frente al periodo anterior. `null` reserva la fila vacía para alinear tarjetas. */
  variacion?: React.ReactNode;
  estado?: { tono: TonoEstado; texto: React.ReactNode };
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className={cx("bg-superficie border border-borde rounded-tarjeta shadow-tarjeta px-4 pt-3.5 pb-2 min-w-0 flex flex-col", className)}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icono && (
          <span aria-hidden className={cx("grid h-[34px] w-[34px] shrink-0 place-items-center rounded-control bg-cabecera text-white [&_svg]:h-[18px] [&_svg]:w-[18px]")}>
            {icono}
          </span>
        )}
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
