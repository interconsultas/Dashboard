import { NextResponse } from "next/server";
import { requirePermiso } from "@/lib/middleware-roles";
import { PERMISOS_API } from "@/lib/acceso";
import { errorConsulta, obtenerAlertas } from "@/lib/inteligencia/datosAlertas";

/**
 * Alertas activas del último mes cargado y proyección del mes siguiente.
 * No recibe parámetros: un `granularidad` de enlaces anteriores se ignora.
 */
export async function GET(_request: Request) {
  const { error } = await requirePermiso(PERMISOS_API["/api/inteligencia/alertas"].GET);
  if (error) return error;

  try {
    return NextResponse.json(await obtenerAlertas());
  } catch (err) {
    return errorConsulta(err);
  }
}
