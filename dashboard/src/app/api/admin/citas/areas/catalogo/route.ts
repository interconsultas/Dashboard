import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { PERMISOS_API } from "@/lib/acceso";
import { validarNombreArea, type AreaCatalogo, type RespuestaCatalogoAreas } from "@/lib/citas/areas";
import { PALETA_AREAS } from "@/lib/tema/tokens";

/**
 * Catálogo de áreas de servicio (021_catalogo_areas.sql): crear, renombrar,
 * reordenar y eliminar. «Sin clasificar» está protegida. Renombrar no toca
 * los servicios ni las reglas de alerta: las llaves foráneas
 * servicios_citas.area y reglas_alerta.area (024) tienen ON UPDATE CASCADE.
 * Cada escritura es una sola sentencia con sus condiciones: si otro cambio se
 * cruza, afecta 0 filas y se responde 409.
 */

const PERMISOS = PERMISOS_API["/api/admin/citas/areas/catalogo"];

function respuesta(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

const mismaClave = (a: string, b: string) => a.toLocaleLowerCase("es") === b.toLocaleLowerCase("es");

async function leerCatalogo(): Promise<AreaCatalogo[]> {
  const filas = await query<AreaCatalogo>(
    `SELECT a.nombre, a.orden, a.protegida, a.color, COUNT(s.codigo_servicio)::int AS servicios
     FROM areas_servicio a
     LEFT JOIN servicios_citas s ON s.area = a.nombre
     GROUP BY a.nombre, a.orden, a.protegida, a.color
     ORDER BY a.orden, a.nombre`
  );
  return filas.map((f) => ({ ...f, orden: Number(f.orden), servicios: Number(f.servicios) }));
}

async function cuerpo(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
}

export async function GET() {
  const { error } = await requirePermiso(PERMISOS.GET!);
  if (error) return error;
  const body: RespuestaCatalogoAreas = { areas: await leerCatalogo() };
  return NextResponse.json(body);
}

const esColorDePaleta = (c: unknown): c is string => typeof c === "string" && (PALETA_AREAS as readonly string[]).includes(c);

/** Crea un área al final de las no protegidas, con el primer color libre de la paleta. */
export async function POST(request: Request) {
  const { error } = await requirePermiso(PERMISOS.POST!);
  if (error) return error;

  const valido = validarNombreArea((await cuerpo(request))?.nombre);
  if ("error" in valido) return respuesta(valido.error, 400);

  const catalogo = await leerCatalogo();
  if (catalogo.some((a) => mismaClave(a.nombre, valido.nombre))) {
    return respuesta(`Ya existe el área «${valido.nombre}»`, 409);
  }

  const usados = new Set(catalogo.map((a) => a.color));
  const color = PALETA_AREAS.find((c) => !usados.has(c)) ?? null;
  const creadas = await query<{ nombre: string }>(
    // Tipos explícitos: $1 va a la columna (varchar) y a lower() (text); sin el
    // cast Postgres rechaza la sentencia por tipos inconsistentes
    `INSERT INTO areas_servicio (nombre, orden, color)
     SELECT $1::varchar, COALESCE(MAX(orden) FILTER (WHERE NOT protegida), 0) + 1, $2::varchar FROM areas_servicio
     WHERE NOT EXISTS (SELECT 1 FROM areas_servicio WHERE lower(nombre) = lower($1::varchar))
     RETURNING nombre`,
    [valido.nombre, color]
  );
  if (creadas.length === 0) return respuesta(`Ya existe el área «${valido.nombre}»`, 409);
  return NextResponse.json({ nombre: valido.nombre }, { status: 201 });
}

/** Renombra un área no protegida o cambia su color (`nuevoNombre` y/o `color`). */
export async function PATCH(request: Request) {
  const { error } = await requirePermiso(PERMISOS.PATCH!);
  if (error) return error;

  const body = await cuerpo(request);
  const actual = typeof body?.nombre === "string" ? body.nombre : "";
  const cambiaNombre = body?.nuevoNombre !== undefined;
  const cambiaColor = body?.color !== undefined;
  if (!cambiaNombre && !cambiaColor) return respuesta("Indique el nuevo nombre o el color", 400);

  const valido = cambiaNombre ? validarNombreArea(body?.nuevoNombre) : null;
  if (valido && "error" in valido) return respuesta(valido.error, 400);
  if (cambiaColor && !esColorDePaleta(body?.color)) return respuesta("El color no es de la paleta de áreas", 400);

  const catalogo = await leerCatalogo();
  const area = catalogo.find((a) => a.nombre === actual);
  if (!area) return respuesta("El área no existe", 404);
  if (area.protegida) return respuesta(`«${area.nombre}» no se puede modificar`, 409);
  if (valido && catalogo.some((a) => a.nombre !== actual && mismaClave(a.nombre, valido.nombre))) {
    return respuesta(`Ya existe el área «${valido.nombre}»`, 409);
  }
  const color = cambiaColor ? (body!.color as string) : null;
  const duena = color ? catalogo.find((a) => a.nombre !== actual && a.color === color) : undefined;
  if (duena) return respuesta(`El color ya lo usa «${duena.nombre}»`, 409);

  if (color) {
    const pintadas = await query<{ nombre: string }>(
      `UPDATE areas_servicio SET color = $2 WHERE nombre = $1 AND NOT protegida
         AND NOT EXISTS (SELECT 1 FROM areas_servicio o WHERE o.color = $2 AND o.nombre <> $1)
       RETURNING nombre`,
      [actual, color]
    );
    if (pintadas.length === 0) return respuesta("El área cambió mientras tanto; recargue e intente de nuevo", 409);
  }
  if (valido) {
    const renombradas = await query<{ nombre: string }>(
      `UPDATE areas_servicio SET nombre = $2::varchar WHERE nombre = $1::varchar AND NOT protegida
         AND NOT EXISTS (SELECT 1 FROM areas_servicio o WHERE lower(o.nombre) = lower($2::varchar) AND o.nombre <> $1::varchar)
       RETURNING nombre`,
      [actual, valido.nombre]
    );
    if (renombradas.length === 0) return respuesta("El área cambió mientras tanto; recargue e intente de nuevo", 409);
  }
  return NextResponse.json({ nombre: valido ? valido.nombre : actual, color: color ?? area.color });
}

/** Reordena las áreas no protegidas: `orden` debe traerlas todas, una vez cada una. */
export async function PUT(request: Request) {
  const { error } = await requirePermiso(PERMISOS.PUT!);
  if (error) return error;

  const orden = (await cuerpo(request))?.orden;
  if (!Array.isArray(orden) || orden.some((n) => typeof n !== "string")) {
    return respuesta("El orden debe ser la lista de áreas", 400);
  }
  const editables = (await leerCatalogo()).filter((a) => !a.protegida).map((a) => a.nombre);
  const nombres = orden as string[];
  const completo =
    new Set(nombres).size === nombres.length &&
    nombres.length === editables.length &&
    nombres.every((n) => editables.includes(n));
  if (!completo) return respuesta("El orden debe incluir cada área editable una sola vez", 400);

  const valores: unknown[] = [];
  const tuplas = nombres.map((n, i) => {
    valores.push(n, i + 1);
    return `($${valores.length - 1}::varchar, $${valores.length}::int)`;
  });
  await query(
    `UPDATE areas_servicio a SET orden = v.orden
     FROM (VALUES ${tuplas.join(", ")}) AS v (nombre, orden)
     WHERE a.nombre = v.nombre AND NOT a.protegida`,
    valores
  );
  return NextResponse.json({ ok: true });
}

/** Elimina un área no protegida y sin servicios asignados (?nombre=). */
export async function DELETE(request: Request) {
  const { error } = await requirePermiso(PERMISOS.DELETE!);
  if (error) return error;

  const nombre = new URL(request.url).searchParams.get("nombre") ?? "";
  const area = (await leerCatalogo()).find((a) => a.nombre === nombre);
  if (!area) return respuesta("El área no existe", 404);
  if (area.protegida) return respuesta(`«${area.nombre}» no se puede eliminar`, 409);
  if (area.servicios > 0) {
    return respuesta(
      `«${area.nombre}» tiene ${area.servicios} servicios; reasígnelos a otra área antes de eliminarla`,
      409
    );
  }

  let eliminadas: { nombre: string }[];
  try {
    eliminadas = await query<{ nombre: string }>(
      `DELETE FROM areas_servicio WHERE nombre = $1 AND NOT protegida
         AND NOT EXISTS (SELECT 1 FROM servicios_citas s WHERE s.area = $1)
       RETURNING nombre`,
      [nombre]
    );
  } catch (err) {
    // reglas_alerta.area (024) restringe el borrado: la regla dejaría de tener sentido
    if (err && typeof err === "object" && (err as { code?: unknown }).code === "23503") {
      return respuesta(
        `«${area.nombre}» la usa una regla de alerta personalizada; cámbiela o elimínela en Inteligencia › Alertas antes de eliminar el área`,
        409
      );
    }
    throw err;
  }
  if (eliminadas.length === 0) return respuesta("El área cambió mientras tanto; recargue e intente de nuevo", 409);
  return NextResponse.json({ ok: true });
}
