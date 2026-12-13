"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher, FetchError } from "@/lib/fetcher";
import {
  leerEstadoSimulador,
  queryEstadoSimulador,
  queryPestana,
  type EstadoSimulador,
  type Pestana,
} from "@/lib/inteligencia/parametros";
import { dondeActuar } from "@/lib/inteligencia/dondeActuar";
import {
  citasSugeridas,
  guiaEscenario,
  historialTasas,
  planDisponibilidad,
  planObjetivo,
  type Objetivo,
} from "@/lib/inteligencia/objetivos";
import {
  baseDesdeIndicadores,
  limitesPalancas,
  normalizarPalancas,
  palancasBase,
  palancasIguales,
  resultadoBase,
  resumenEscenario,
  simular,
  type ClavePalanca,
  type Palancas,
} from "@/lib/inteligencia/simulador";
import { pctMeta } from "@/lib/metas/indicadores";
import { aQueryString } from "@/lib/productividad/filtros";
import { fmtNumero, fmtPct } from "@/lib/productividad/presentacion";
import type { RespuestaProductividad } from "@/lib/productividad/tipos";
import { usePuedeVer } from "@/components/layout/RolContext";
import { Spinner } from "@/components/ui/Spinner";
import { EncabezadoInteligencia } from "./PestanasInteligencia";
import { SelectorPeriodo } from "./SelectorPeriodo";
import { SimuladorDondeActuar } from "./SimuladorDondeActuar";
import { SimuladorObjetivos } from "./SimuladorObjetivos";
import { SimuladorPalancas } from "./SimuladorPalancas";
import { SimuladorPlan } from "./SimuladorPlan";
import { SimuladorResultados } from "./SimuladorResultados";
import { CLASES_CAMPO, CLASES_ETIQUETA_CAMPO } from "@/components/ui/clases";

const API = "/api/productividad";
const RUTA_CITAS = "/admin/citas";
const TOLERANCIA = 1e-9;

const opcionesSWR = { keepPreviousData: true, revalidateOnFocus: false };

/* ── Subcomponents ───────────────────────────────── */

function Esqueleto() {
  return (
    <div data-testid="simulador-cargando" className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      <div className="lg:col-span-12 skeleton h-[140px] rounded-tarjeta" />
      <div className="lg:col-span-7 skeleton h-[480px] rounded-tarjeta" />
      <div className="lg:col-span-5 skeleton h-[480px] rounded-tarjeta" />
    </div>
  );
}

function Aviso({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className="bg-superficie rounded-tarjeta border border-borde shadow-tarjeta p-10 text-center">
      <p className="text-base font-semibold text-primario">{titulo}</p>
      {children}
    </div>
  );
}

function Filtro({
  etiqueta,
  valor,
  todos,
  opciones,
  onCambiar,
}: {
  etiqueta: string;
  valor: string | null;
  todos: string;
  opciones: { valor: string; texto: string }[];
  onCambiar: (v: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className={CLASES_ETIQUETA_CAMPO}>
        {etiqueta}
      </label>
      <select
        id={id}
        value={valor ?? ""}
        onChange={(e) => onCambiar(e.target.value || null)}
        className={`${CLASES_CAMPO} max-w-[220px]`}
      >
        <option value="">{todos}</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </div>
  );
}

function mensajeError(error: unknown): string {
  if (error instanceof FetchError && error.status === 403) {
    return "El simulador usa los datos de Productividad y su rol no tiene acceso a esa sección.";
  }
  return error instanceof Error ? error.message : "Error al consultar los datos";
}

/* ── Component ──────────────────────────────────── */

/**
 * Inteligencia › Simulador asistido por objetivos. Toma los totales del
 * periodo de GET /api/productividad (con área y servicio): el usuario elige
 * qué quiere lograr, el simulador arma el plan (lib/inteligencia/objetivos),
 * dice si es realista frente al historial y dónde actuar. Las palancas
 * quedan como "Ajustar el escenario", partiendo del plan. Todo el estado vive
 * en la URL para compartir el escenario; las palancas de la URL son ajustes
 * sobre el plan (sin objetivo, sobre la realidad, como en los enlaces
 * anteriores) y al cambiar periodo o filtros se conservan (ver EstadoSimulador).
 */
export function SimuladorVista() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const veCitas = usePuedeVer(RUTA_CITAS);
  /** Panel "Ajustar el escenario": null = automático (desplegado si hay ajustes). */
  const [abierto, setAbierto] = useState<boolean | null>(null);

  const estado = useMemo(() => leerEstadoSimulador(new URLSearchParams(searchParams.toString())), [searchParams]);

  const qsApi = aQueryString({
    periodo: estado.periodo,
    areas: estado.area ? [estado.area] : [],
    servicios: estado.servicio ? [estado.servicio] : [],
    profesionales: [],
  });
  const { data, error, isValidating, isLoading } = useSWR<RespuestaProductividad>(
    qsApi ? `${API}?${qsApi}` : API,
    fetcher,
    opcionesSWR
  );

  /* ── Navegación ── */

  const navegar = (e: EstadoSimulador, reemplazar = false) => {
    const url = `${pathname}?${queryEstadoSimulador(e)}`;
    if (reemplazar) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  const onPestana = (p: Pestana) => {
    if (p === "simulador") return;
    const qs = queryPestana(p, { periodo: estado.periodo });
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const onPeriodo = (periodo: string) => navegar({ ...estado, periodo });
  const onArea = (area: string | null) => navegar({ ...estado, area, servicio: null });
  const onServicio = (servicio: string | null) => navegar({ ...estado, servicio });
  const onElegir = (objetivo: Objetivo) => {
    if (objetivo === estado.objetivo) return;
    navegar({ ...estado, objetivo, citas: null, palancas: {} });
  };
  const onCitas = (citas: number) => {
    if (estado.objetivo === "atender") navegar({ ...estado, citas }, true);
    else navegar({ ...estado, objetivo: "atender", citas, palancas: {} });
  };
  const onVolverPlan = () => navegar({ ...estado, palancas: {} }, true);

  /* ── Modelo ── */

  const base = data ? baseDesdeIndicadores(data.kpis.actual, data.profesionales.con_agenda, data.meta_inasistencia) : null;
  const modelo = useMemo(() => {
    if (!base || !data) return null;
    const real = palancasBase(base);
    const actual = resultadoBase(base);
    const historial = historialTasas(data.kpis.serie ?? []);
    const plan = estado.objetivo ? planObjetivo(estado.objetivo, base, historial, estado.citas) : null;
    // Las palancas de la URL son ajustes sobre el plan (o sobre la realidad)
    const referencia = normalizarPalancas(base, { ...real, ...plan?.palancas });
    const palancas = normalizarPalancas(base, { ...referencia, ...estado.palancas });
    const escenario = simular(base, palancas);
    const corte = data.periodos.find((p) => p.clave === data.periodo)?.corte ?? null;
    const mejorDisponibilidad = planDisponibilidad(base, historial);
    return {
      real,
      referencia,
      palancas,
      personalizado: !palancasIguales(palancas, referencia),
      limites: limitesPalancas(base),
      actual,
      escenario,
      plan,
      corte,
      guia: plan ? guiaEscenario(plan, escenario, actual) : null,
      donde: plan ? dondeActuar(data, plan.objetivo, { area: estado.area, servicio: estado.servicio }) : null,
      resumen: resumenEscenario(actual, escenario, palancas, real, corte),
      citas: estado.citas ?? citasSugeridas(actual),
      figuras: {
        inasistencia: `Hoy ${fmtPct(actual.pct_inasistencia)} · meta ${pctMeta(base.meta)} %`,
        disponibilidad:
          `Hoy ${fmtPct(actual.pct_disponibilidad)} sin asignar` +
          (mejorDisponibilidad.realismo.nivel !== "sin_historial" ? ` · mejor mes ${fmtPct(mejorDisponibilidad.valorObjetivo)}` : ""),
        atender: `Hoy ${fmtNumero(actual.atendidas)} confirmadas`,
      } satisfies Record<Objetivo, string>,
    };
    // base se deriva de data: se memoriza por sus valores
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data,
    base?.ofertadas,
    base?.disponibles,
    base?.asignadas,
    base?.inasistidas,
    base?.profesionales,
    base?.meta,
    estado.palancas,
    estado.objetivo,
    estado.citas,
    estado.area,
    estado.servicio,
  ]);

  /** Guarda la palanca recortada; si vuelve al valor del plan (o al real) se quita de la URL. */
  const fijarPalancas = (cambios: Partial<Palancas>) => {
    if (!base || !modelo) return;
    const efectivas = normalizarPalancas(base, { ...modelo.palancas, ...cambios });
    const palancas: Partial<Palancas> = { ...estado.palancas };
    for (const clave of Object.keys(cambios) as ClavePalanca[]) {
      if (Math.abs(efectivas[clave] - modelo.referencia[clave]) < TOLERANCIA) delete palancas[clave];
      else palancas[clave] = efectivas[clave];
    }
    navegar({ ...estado, palancas }, true);
  };
  const onRestablecer = (clave: ClavePalanca | null) => {
    if (clave === null) return navegar({ ...estado, palancas: {} }, true);
    const palancas = { ...estado.palancas };
    delete palancas[clave];
    navegar({ ...estado, palancas }, true);
  };

  /* ── Render ── */

  const areas = data?.opciones.areas ?? [];
  const servicios = (data?.opciones.servicios ?? []).filter((s) => !estado.area || s.area === estado.area);

  const encabezado = (
    <EncabezadoInteligencia pestana="simulador" onPestana={onPestana}>
      {isValidating && !isLoading && <Spinner className="h-4 w-4 text-primario/50" />}
      {data && (
        <>
          <SelectorPeriodo periodo={data.periodo} periodos={data.periodos} onPeriodo={onPeriodo} />
          <Filtro
            etiqueta="Área"
            valor={estado.area}
            todos="Todas"
            opciones={areas.map((a) => ({ valor: a, texto: a }))}
            onCambiar={onArea}
          />
          <Filtro
            etiqueta="Servicio"
            valor={estado.servicio}
            todos="Todos"
            opciones={servicios.map((s) => ({ valor: s.codigo, texto: s.nombre }))}
            onCambiar={onServicio}
          />
        </>
      )}
    </EncabezadoInteligencia>
  );

  let cuerpo: React.ReactNode;
  if (error && !data) {
    cuerpo = (
      <div role="alert" className="bg-critico-suave rounded-tarjeta border border-critico/20 p-6 text-sm text-critico">
        {mensajeError(error)}
      </div>
    );
  } else if (!data) {
    cuerpo = <Esqueleto />;
  } else if (data.periodo === null) {
    cuerpo = (
      <Aviso titulo="Aún no hay informes de citas cargados">
        <p className="text-sm text-tinta-3 mt-1">El simulador parte de las cargas de citas de cada periodo.</p>
        {veCitas && (
          <Link href={RUTA_CITAS} className="inline-block mt-4 text-sm font-semibold text-primario underline">
            Ir a Citas
          </Link>
        )}
      </Aviso>
    );
  } else if (!base || !modelo || base.ofertadas === 0) {
    cuerpo = (
      <Aviso titulo="No hay citas ofertadas con este filtro en el periodo">
        <p className="text-sm text-tinta-3 mt-1">Elija otra área, otro servicio u otro periodo.</p>
      </Aviso>
    );
  } else {
    const etiquetaPeriodo = data.periodos.find((p) => p.clave === data.periodo)?.etiqueta_larga ?? "el periodo";
    const resultados = (
      <SimuladorResultados base={modelo.actual} escenario={modelo.escenario} resumen={modelo.plan ? undefined : modelo.resumen} />
    );
    cuerpo = (
      <div className="space-y-3">
        <SimuladorObjetivos
          objetivo={estado.objetivo}
          etiquetaPeriodo={etiquetaPeriodo}
          figuras={modelo.figuras}
          citas={modelo.citas}
          onElegir={onElegir}
          onCitas={onCitas}
        />
        {/* Arriba, junto a los objetivos: al mover una palanca el plan y los resultados quedan a la vista debajo */}
        <SimuladorPalancas
          palancas={modelo.palancas}
          real={modelo.real}
          referencia={modelo.referencia}
          limites={modelo.limites}
          profesionalesBase={base.profesionales}
          meta={base.meta}
          abierto={abierto ?? modelo.personalizado}
          guia={modelo.guia}
          onAlternar={() => setAbierto(!(abierto ?? modelo.personalizado))}
          onCambiar={(clave, valor) => fijarPalancas({ [clave]: valor })}
          onRestablecer={onRestablecer}
        />
        {modelo.plan ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 min-w-0 space-y-3">
              <SimuladorPlan
                plan={modelo.plan}
                actual={modelo.actual}
                escenario={modelo.escenario}
                personalizado={modelo.personalizado}
                corte={modelo.corte}
                onVolver={onVolverPlan}
              />
              {resultados}
            </div>
            <div className="lg:col-span-5 min-w-0">
              {modelo.donde && <SimuladorDondeActuar donde={modelo.donde} objetivo={modelo.plan.objetivo} />}
            </div>
          </div>
        ) : (
          resultados
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {encabezado}
      {cuerpo}
    </div>
  );
}
