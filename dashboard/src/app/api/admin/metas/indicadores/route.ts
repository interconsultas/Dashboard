import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requirePermiso } from "@/lib/middleware-roles";
import { PERMISOS_API } from "@/lib/acceso";
import { leerMetasInasistencia } from "@/lib/metas/consultas";
import { validarMetaInasistencia } from "@/lib/metas/indicadores";

const PERMISOS = PERMISOS_API["/api/admin/metas/indicadores"];

/** Metas de inasistencia por año (la vigencia de cada año se resuelve con metaVigente). */
export async function GET() {
  const { error } = await requirePermiso(PERMISOS.GET!);
  if (error) return error;
  return NextResponse.json({ inasistencia: await leerMetasInasistencia() });
}

/** Guarda la meta de inasistencia de un año ({ anio, valor } con valor como fracción). */
export async function PUT(request: Request) {
  const { error, user } = await requirePermiso(PERMISOS.PUT!);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const anio = body?.anio;
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
    return NextResponse.json({ error: "El año no es válido" }, { status: 400 });
  }
  const valido = validarMetaInasistencia(body?.valor);
  if ("error" in valido) return NextResponse.json({ error: valido.error }, { status: 400 });

  await query(
    `INSERT INTO metas_indicadores (anio, indicador, valor, actualizado_por)
     VALUES ($1, 'inasistencia', $2, $3)
     ON CONFLICT (anio, indicador) DO UPDATE SET valor = EXCLUDED.valor,
       actualizado_por = EXCLUDED.actualizado_por, actualizado_en = NOW()`,
    [anio, valido.valor, user?.email ?? null]
  );
  return NextResponse.json({ anio, valor: valido.valor });
}
