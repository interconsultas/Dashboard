import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import pool, { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { PERMISOS_API } from "@/lib/acceso";
import { clearCachePrefix } from "@/lib/cache";
import { leerReglas, PREFIJO_CACHE_ALERTAS } from "@/lib/inteligencia/datosAlertas";
import { SQL_AREAS } from "@/lib/inteligencia/sql";
import {
  PREFIJO_PERSONALIZADA,
  describirCondicion,
  esClaveRegla,
  esPersonalizada,
  validarCambiosReglas,
  validarNuevaRegla,
  type ReglaPersonalizada,
} from "@/lib/inteligencia/reglas";

const PERMISOS = PERMISOS_API["/api/inteligencia/reglas"];

function respuesta(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

const codigoPg = (err: unknown) => (err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : null);

export async function GET() {
  const { error } = await requirePermiso(PERMISOS.GET);
  if (error) return error;
  return NextResponse.json({ reglas: await leerReglas() });
}

class ReglaInexistente extends Error {}

/**
 * Cambia reglas de alerta: { reglas: [{ clave, activa, umbral, periodos, minimo }] }.
 * Se valida todo antes de escribir (las personalizadas, contra las guardadas);
 * se guarda en una sola transacción con quién y cuándo, y se invalida el
 * caché de alertas. En las personalizadas se regenera la descripción.
 */
export async function PUT(request: Request) {
  const { error, user } = await requirePermiso(PERMISOS.PUT);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const existentes = await leerReglas();
  const validacion = validarCambiosReglas(body, existentes);
  if ("error" in validacion) return respuesta(validacion.error, 400);
  const { cambios } = validacion;
  const propias = new Map(existentes.filter(esPersonalizada).map((r) => [r.clave, r]));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const c of cambios) {
      const propia = propias.get(c.clave);
      const valores = [c.clave, c.activa, c.umbral, c.periodos, c.minimo, user?.email ?? null];
      const res = propia
        ? await client.query(
            `UPDATE reglas_alerta
             SET activa = $2, umbral = $3, periodos = $4, minimo = $5,
                 actualizado_en = NOW(), actualizado_por = $6, descripcion = $7
             WHERE clave = $1 AND tipo = 'personalizada'`,
            [...valores, describirCondicion({ ...propia, umbral: c.umbral!, periodos: c.periodos!, minimo: c.minimo! })]
          )
        : await client.query(
            `UPDATE reglas_alerta
             SET activa = $2, umbral = $3, periodos = $4, minimo = $5,
                 actualizado_en = NOW(), actualizado_por = $6
             WHERE clave = $1`,
            valores
          );
      if (!res.rowCount) throw new ReglaInexistente(c.clave);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err instanceof ReglaInexistente) {
      return respuesta(`La regla ${err.message} no existe en la base de datos`, 409);
    }
    console.error("[inteligencia/reglas] Update failed:", err instanceof Error ? err.message : String(err));
    return respuesta("No se pudieron guardar las reglas", 500);
  } finally {
    client.release();
  }

  clearCachePrefix(PREFIJO_CACHE_ALERTAS);
  return NextResponse.json({ actualizadas: cambios.length, reglas: await leerReglas() });
}

/**
 * Crea una regla personalizada (ver validarNuevaRegla). El área se valida
 * contra areas_servicio y el nombre no puede repetirse (sin distinguir
 * mayúsculas; el índice único de 024 cubre las altas simultáneas).
 */
export async function POST(request: Request) {
  const { error, user } = await requirePermiso(PERMISOS.POST);
  if (error) return error;

  const body = await request.json().catch(() => null);
  if (body === null) return respuesta("Formato no válido", 400);
  const [areas, reglas] = await Promise.all([query<{ nombre: string }>(SQL_AREAS), leerReglas()]);
  const validacion = validarNuevaRegla(body, areas.map((a) => a.nombre));
  if ("error" in validacion) return respuesta(validacion.error, 400);
  const r = validacion.regla;

  const nombre = r.nombre.toLocaleLowerCase("es");
  if (reglas.some((x) => x.nombre.toLocaleLowerCase("es") === nombre)) {
    return respuesta(`Ya existe una regla llamada «${r.nombre}»`, 409);
  }

  const clave = `${PREFIJO_PERSONALIZADA}${randomUUID().replace(/-/g, "")}`;
  const email = user?.email ?? null;
  try {
    await query(
      `INSERT INTO reglas_alerta
         (clave, tipo, nombre, descripcion, activa, indicador, nivel, area, operador,
          umbral, periodos, minimo, gravedad, creado_por, creado_en, actualizado_por, actualizado_en)
       VALUES ($1, 'personalizada', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), $13, NOW())`,
      [clave, r.nombre, describirCondicion(r), r.activa, r.indicador, r.nivel, r.area, r.operador, r.umbral, r.periodos, r.minimo, r.gravedad, email]
    );
  } catch (err) {
    const codigo = codigoPg(err);
    if (codigo === "23505") return respuesta(`Ya existe una regla llamada «${r.nombre}»`, 409);
    if (codigo === "23503") return respuesta("El área cambió mientras tanto; recargue e intente de nuevo", 409);
    console.error("[inteligencia/reglas] Insert failed:", err instanceof Error ? err.message : String(err));
    return respuesta("No se pudo crear la regla", 500);
  }

  clearCachePrefix(PREFIJO_CACHE_ALERTAS);
  return NextResponse.json({ clave, reglas: await leerReglas() }, { status: 201 });
}

/** Elimina una regla personalizada (?clave=). Las del sistema solo se desactivan. */
export async function DELETE(request: Request) {
  const { error } = await requirePermiso(PERMISOS.DELETE);
  if (error) return error;

  const clave = new URL(request.url).searchParams.get("clave") ?? "";
  if (!clave) return respuesta("Indique la regla", 400);
  if (esClaveRegla(clave)) return respuesta("Las reglas del sistema no se pueden eliminar; puede desactivarlas", 400);

  const eliminadas = await query<Pick<ReglaPersonalizada, "clave">>(
    `DELETE FROM reglas_alerta WHERE clave = $1 AND tipo = 'personalizada' RETURNING clave`,
    [clave]
  );
  if (eliminadas.length === 0) return respuesta("La regla no existe", 404);

  clearCachePrefix(PREFIJO_CACHE_ALERTAS);
  return NextResponse.json({ ok: true, reglas: await leerReglas() });
}
