/**
 * Arma el modelo de un informe a partir de los parámetros de la URL: lo
 * comparten la ruta del Excel y la del PDF (/api/informes/datos), con la
 * misma validación y los mismos permisos (prioridades y proyección del
 * mensual solo si el usuario ve Inteligencia). Cada tipo del registro
 * (./registro) tiene aquí su armador.
 */
import { obtenerPermisos } from "@/lib/permisos";
import { PERMISOS_API, cumpleRequisito, type Rol } from "@/lib/acceso";
import { leerDocumento, validarParametros, type FiltrosProductividad } from "@/lib/productividad/filtros";
import {
  consultarComparacion,
  consultarFicha,
  consultarProductividad,
  leerAreas,
  leerPeriodos,
  leerServicios,
} from "@/lib/productividad/consultas";
import { obtenerAlertas } from "@/lib/inteligencia/datosAlertas";
import { leerComparacion, validarMesesCargados } from "./comparacion";
import { informeComparacion, informeFicha, informeMensual, informeVista } from "./construir";
import {
  datosGraficasComparacion,
  datosGraficasFicha,
  datosGraficasMensual,
  datosGraficasVista,
  type DatosGraficas,
} from "./graficas";
import type { ModeloInforme, TipoInforme } from "./modelo";
import { MENSAJE_TIPO_INFORME, esTipoInforme } from "./registro";

export type ResultadoInforme =
  | { error: string; status: 400 | 404 }
  | { modelo: ModeloInforme; graficas: DatosGraficas };

type Usuario = { rol: Rol } | null;
type Armador = (params: URLSearchParams, user: Usuario, ahora: Date) => Promise<ResultadoInforme>;

const invalido = (error: string): ResultadoInforme => ({ error, status: 400 });

/** Filtros de /api/productividad validados contra las áreas, o el 400. */
async function filtrosDe(params: URLSearchParams): Promise<{ filtros: FiltrosProductividad; areas: string[] } | { error: string }> {
  const areas = await leerAreas();
  const validacion = validarParametros(params, areas);
  return "error" in validacion ? validacion : { filtros: validacion.filtros, areas };
}

const ARMADORES: Record<TipoInforme, Armador> = {
  async vista(params, _user, ahora) {
    const f = await filtrosDe(params);
    if ("error" in f) return invalido(f.error);
    const datos = await consultarProductividad(f.filtros, f.areas);
    return { modelo: informeVista(datos, f.filtros, ahora), graficas: datosGraficasVista(datos) };
  },

  /** Siempre en mensual y sin filtros de área, servicio ni profesional. */
  async mensual(params, user, ahora) {
    const f = await filtrosDe(params);
    if ("error" in f) return invalido(f.error);
    const mensual = { periodo: f.filtros.periodo, areas: [], servicios: [], profesionales: [] };
    const veInteligencia =
      user !== null && cumpleRequisito(await obtenerPermisos(user.rol), PERMISOS_API["/api/inteligencia/alertas"].GET);
    const [datos, alertas] = await Promise.all([
      consultarProductividad(mensual, f.areas),
      veInteligencia ? obtenerAlertas() : Promise.resolve(null),
    ]);
    return { modelo: informeMensual(datos, alertas, ahora), graficas: datosGraficasMensual(datos) };
  },

  async ficha(params, _user, ahora) {
    const d = leerDocumento(params);
    if ("error" in d) return invalido(d.error);
    const f = await filtrosDe(params);
    if ("error" in f) return invalido(f.error);
    const ficha = await consultarFicha(d.documento, f.filtros);
    if (ficha === null) return { error: "El profesional no tiene agenda en los periodos cargados", status: 404 };
    return { modelo: informeFicha(ficha, ahora), graficas: datosGraficasFicha(ficha) };
  },

  /** Rango de meses cargados y de 2 a 4 grupos de servicios del catálogo (ver ./comparacion). */
  async comparacion(params, _user, ahora) {
    const c = leerComparacion(params);
    if ("error" in c) return invalido(c.error);
    const p = c.parametros;
    const codigos = p.grupos.flatMap((g) => g.servicios);

    const [periodos, servicios] = await Promise.all([leerPeriodos(), leerServicios(codigos)]);
    const fueraDeRango = validarMesesCargados(p, periodos.map((x) => x.clave));
    if (fueraDeRango) return invalido(fueraDeRango);
    const desconocido = codigos.find((s) => !servicios.some((x) => x.codigo === s));
    if (desconocido) return invalido(`El servicio ${desconocido} no está en el catálogo de servicios`);

    const datos = await consultarComparacion(p, codigos, periodos, servicios);
    return { modelo: informeComparacion(datos, p, ahora), graficas: datosGraficasComparacion(datos, p) };
  },
};

/**
 * ?tipo=vista|mensual|ficha|comparacion más los parámetros de cada tipo:
 * los filtros de /api/productividad (la ficha además `documento`) o, la
 * comparación, `desde`, `hasta` y `grupo`. Las fallas de consulta se propagan.
 */
export async function armarInforme(params: URLSearchParams, user: Usuario): Promise<ResultadoInforme> {
  const tipos = params.getAll("tipo");
  if (tipos.length > 1) return invalido("El parámetro tipo está repetido");
  const tipo = tipos[0]?.trim() ?? "";
  if (!esTipoInforme(tipo)) return invalido(MENSAJE_TIPO_INFORME);
  return ARMADORES[tipo](params, user, new Date());
}
