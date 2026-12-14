/**
 * Los informes en PDF: la vista de Productividad con sus filtros, el informe
 * mensual, la ficha del profesional y la comparación de servicios. Todo el
 * contenido sale del modelo (lib/informes/documentosPdf) y las gráficas
 * llegan como imagen. Cada tipo registra aquí su documento (DOCUMENTOS).
 */
import type { ComponentType } from "react";
import { Document, Text, View } from "@react-pdf/renderer";
import { kpisPorGrupo, type ContenidoPdf } from "@/lib/informes/documentosPdf";
import type { GraficaPdf } from "@/lib/informes/graficas";
import type { IdGraficaComparacion } from "@/lib/informes/graficasComparacion";
import type { TipoInforme } from "@/lib/informes/modelo";
import { pctMeta } from "@/lib/metas/indicadores";
import { colorGrupo } from "@/lib/productividad/presentacion";
import { Aviso, Grafica, Introduccion, Kpis, KpisGrupos, PaginaInforme, Tabla, TituloPagina } from "./Componentes";
import { s } from "./estilos";

/** Imágenes (data URL o URL) de las gráficas, por sección. */
export type ImagenesGraficas = Partial<Record<GraficaPdf["id"], string>>;

export interface PropsDocumento {
  contenido: ContenidoPdf;
  imagenes: ImagenesGraficas;
  /** URL absoluta (navegador) o ruta (Node) del logo. */
  logo: string;
}

const ayudaTendencia = (meta: number) => `% de inasistencia (inasistidas ÷ asignadas) por periodo contra la meta del ${pctMeta(meta)} %.`;

function Documento({ contenido, children }: { contenido: ContenidoPdf; children: React.ReactNode }) {
  return (
    <Document
      title={`${contenido.encabezado.titulo} — ${contenido.encabezado.periodo}`}
      author="IPS Interconsultas"
      subject={contenido.encabezado.subtitulo}
      creator="IPS Interconsultas · Productividad"
      producer="IPS Interconsultas"
      language="es-CO"
    >
      {children}
    </Document>
  );
}

const tabla = (c: ContenidoPdf, id: string) => c.tablas.find((t) => t.id === id);

/* ── Vista de Productividad ───────────────────── */

export function DocumentoVista({ contenido, imagenes, logo }: PropsDocumento) {
  const { encabezado } = contenido;
  return (
    <Documento contenido={contenido}>
      <PaginaInforme encabezado={encabezado} logo={logo}>
        <Introduccion encabezado={encabezado} />
        <Kpis kpis={contenido.kpis} comparado={encabezado.comparado} />
        <View style={s.graficas} wrap={false}>
          <Grafica
            titulo="Inasistencia por periodo"
            ayuda={ayudaTendencia(contenido.meta_inasistencia)}
            imagen={imagenes.tendencia}
            alto={180}
            estilo={{ flex: 3 }}
          />
          <Grafica
            titulo="A dónde va la agenda"
            ayuda="Cómo se reparten las citas ofertadas en el periodo."
            imagen={imagenes.embudo}
            alto={180}
            estilo={{ flex: 2 }}
          />
        </View>
        {contenido.tablas.map((t, i) => (
          <Tabla key={t.id} tabla={t} salto={i === 0} />
        ))}
      </PaginaInforme>
    </Documento>
  );
}

/* ── Informe mensual ──────────────────────────── */

export function DocumentoMensual({ contenido, imagenes, logo }: PropsDocumento) {
  const { encabezado } = contenido;
  const prioridades = tabla(contenido, "prioridades");
  const proyeccion = tabla(contenido, "proyeccion");
  const detalle = contenido.tablas.filter((t) => t !== prioridades && t !== proyeccion);

  return (
    <Documento contenido={contenido}>
      {/* Portada: indicadores del mes contra el anterior y tendencia */}
      <PaginaInforme encabezado={encabezado} logo={logo}>
        <View style={s.portada}>
          <Text style={s.portadaEtiqueta}>Informe para gerencia y líderes</Text>
          <Text style={s.portadaTitulo}>{encabezado.titulo}</Text>
          <Text style={s.portadaPeriodo}>{encabezado.periodo}</Text>
        </View>
        <Introduccion encabezado={encabezado} titulo={false} />
        <Kpis kpis={contenido.kpis} comparado={encabezado.comparado} />
        <Grafica
          titulo="Inasistencia en los últimos 12 periodos"
          ayuda={ayudaTendencia(contenido.meta_inasistencia)}
          imagen={imagenes.tendencia}
          alto={125}
        />
      </PaginaInforme>

      {/* Prioridades, proyección y detalle */}
      <PaginaInforme encabezado={encabezado} logo={logo}>
        {contenido.notas.map((n) => (
          <Aviso key={n}>{n}</Aviso>
        ))}
        {prioridades && <Tabla tabla={prioridades} />}
        {proyeccion && <Tabla tabla={proyeccion} />}
        {detalle.map((t, i) => (
          <Tabla key={t.id} tabla={t} salto={i === 0 && (prioridades !== undefined || proyeccion !== undefined)} />
        ))}
      </PaginaInforme>
    </Documento>
  );
}

/* ── Ficha del profesional ────────────────────── */

export function DocumentoFicha({ contenido, imagenes, logo }: PropsDocumento) {
  const { encabezado } = contenido;
  return (
    <Documento contenido={contenido}>
      <PaginaInforme encabezado={encabezado} logo={logo}>
        <Introduccion encabezado={encabezado} />
        {contenido.notas.map((n) => (
          <Aviso key={n}>{n}</Aviso>
        ))}
        <Kpis kpis={contenido.kpis} columnas={7} comparado={encabezado.comparado} />
        <View style={s.graficas} wrap={false}>
          <Grafica
            titulo="Servicios que atiende"
            ayuda="Confirmadas e inasistidas por servicio."
            imagen={imagenes.servicios}
            alto={150}
            estilo={{ flex: 1 }}
          />
          <Grafica
            titulo="Inasistencia en el tiempo"
            ayuda={ayudaTendencia(contenido.meta_inasistencia)}
            imagen={imagenes.tendencia}
            alto={150}
            estilo={{ flex: 1 }}
          />
        </View>
        {contenido.tablas.map((t, i) => (
          <Tabla key={t.id} tabla={t} salto={i === 0} />
        ))}
      </PaginaInforme>
    </Documento>
  );
}

/* ── Comparación de servicios ─────────────────── */

export function DocumentoComparacion({ contenido, imagenes, logo }: PropsDocumento) {
  const { encabezado } = contenido;
  const grupos = kpisPorGrupo(contenido.kpis).map((g, i) => ({ ...g, color: colorGrupo(i) }));
  // Título y nota de cada gráfica (salen del modelo: conteos y nombres de los grupos)
  const grafica = (id: IdGraficaComparacion, alto: number, estilo?: { flex: number }) => {
    const t = contenido.graficas[id];
    return <Grafica titulo={t?.titulo ?? ""} ayuda={t?.ayuda} imagen={imagenes[id]} alto={t?.alto ?? alto} estilo={estilo} />;
  };

  return (
    <Documento contenido={contenido}>
      {/* Resumen: indicadores de cada grupo, participación e indicadores comparados */}
      <PaginaInforme encabezado={encabezado} logo={logo}>
        <Introduccion encabezado={encabezado} />
        {contenido.notas.map((n) => (
          <Aviso key={n}>{n}</Aviso>
        ))}
        <KpisGrupos grupos={grupos} />
        <View style={s.graficas} wrap={false}>
          {grafica("participacion", 160, { flex: 1 })}
          {grafica("indicadores", 160, { flex: 1 })}
        </View>
      </PaginaInforme>

      <PaginaInforme encabezado={encabezado} logo={logo}>
        <TituloPagina>Evolución mensual</TituloPagina>
        <View style={s.seccion}>{grafica("mes_a_mes", 135)}</View>
        <View style={s.graficas} wrap={false}>
          {grafica("participacion_mes", 190, { flex: 1 })}
          {grafica("inasistencia_mes", 190, { flex: 1 })}
        </View>
      </PaginaInforme>

      <PaginaInforme encabezado={encabezado} logo={logo}>
        <TituloPagina>Servicios</TituloPagina>
        {grafica("servicios", 360)}
      </PaginaInforme>

      <PaginaInforme encabezado={encabezado} logo={logo}>
        <TituloPagina>Profesionales</TituloPagina>
        {grafica("profesionales", 360)}
      </PaginaInforme>
    </Documento>
  );
}

const DOCUMENTOS: Record<TipoInforme, ComponentType<PropsDocumento>> = {
  vista: DocumentoVista,
  mensual: DocumentoMensual,
  ficha: DocumentoFicha,
  comparacion: DocumentoComparacion,
};

/** El documento que corresponde al tipo de informe. */
export function DocumentoInforme(props: PropsDocumento) {
  const Componente = DOCUMENTOS[props.contenido.tipo];
  return <Componente {...props} />;
}
