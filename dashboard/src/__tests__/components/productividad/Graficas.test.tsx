/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { PropsGrafico } from "@/components/productividad/Grafico";

// ECharts no corre en jsdom: se reemplaza el gráfico por un stub que guarda sus props
const mockGraficos: Record<string, PropsGrafico> = {};
jest.mock("@/components/productividad/Grafico", () => ({
  Grafico: (props: PropsGrafico) => {
    mockGraficos[props.etiqueta] = props;
    return <div role="img" aria-label={props.etiqueta} />;
  },
}));

import { GraficaTendencia } from "@/components/productividad/GraficaTendencia";
import { GraficaEmbudo } from "@/components/productividad/GraficaEmbudo";
import { MapaCalor } from "@/components/productividad/MapaCalor";
import { ArbolPerdidas } from "@/components/productividad/ArbolPerdidas";
import { COLORES_AREAS, RESPUESTA, RESPUESTA_PARCIAL } from "@/test-utils/productividad-fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
function clic(etiqueta: string, params: unknown) {
  const g = mockGraficos[etiqueta];
  if (!g?.eventos?.click) throw new Error(`El gráfico ${etiqueta} no tiene manejador de clic`);
  (g.eventos.click as (p: unknown) => void)(params);
}

beforeEach(() => {
  for (const k of Object.keys(mockGraficos)) delete mockGraficos[k];
});

describe("GraficaTendencia", () => {
  it("clic en un punto selecciona ese periodo", () => {
    const onPeriodo = jest.fn();
    render(<GraficaTendencia serie={RESPUESTA.tendencia} seleccionado="202610" meta={0.08} onPeriodo={onPeriodo} />);
    expect(screen.getByText("Inasistencia por periodo")).toBeInTheDocument();
    expect(screen.getByText(/contra la meta del 8 %/)).toBeInTheDocument();
    clic("Tendencia del % de inasistencia", { dataIndex: 0 });
    expect(onPeriodo).toHaveBeenCalledWith("202609");
  });

  it("con un mes en curso explica el punto hueco; sin él no hay nota", () => {
    const { unmount } = render(
      <GraficaTendencia serie={RESPUESTA_PARCIAL.tendencia} seleccionado="202610" meta={0.1} onPeriodo={jest.fn()} />
    );
    expect(screen.getByText(/Mes en curso: datos parciales/)).toBeInTheDocument();
    unmount();
    render(<GraficaTendencia serie={RESPUESTA.tendencia} seleccionado="202610" meta={0.1} onPeriodo={jest.fn()} />);
    expect(screen.queryByText(/Mes en curso/)).not.toBeInTheDocument();
  });

  it("sin periodos muestra el estado vacío", () => {
    render(<GraficaTendencia serie={[]} seleccionado={null} meta={0.1} onPeriodo={jest.fn()} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(/No hay datos/)).toBeInTheDocument();
  });
});

describe("GraficaEmbudo", () => {
  it("grafica a dónde va la agenda: asignadas, sin asignar, confirmadas e inasistidas", () => {
    render(<GraficaEmbudo embudo={RESPUESTA.embudo} meta={0.1} />);
    const op = mockGraficos["A dónde va la agenda"].opcion as any;
    expect(op.series[0].links.map((l: any) => l.value)).toEqual([250, 30, 197, 53]);
  });

  it("el título indica el periodo entre paréntesis", () => {
    render(<GraficaEmbudo embudo={RESPUESTA.embudo} meta={0.1} periodo="Oct 2026" />);
    expect(screen.getByText("A dónde va la agenda (Oct 2026)")).toBeInTheDocument();
    expect(screen.getByText("Cómo se reparten las citas ofertadas en el periodo seleccionado.")).toBeInTheDocument();
  });

  it("sin ofertadas muestra el estado vacío", () => {
    render(<GraficaEmbudo embudo={{ ofertadas: 0, asignadas: 0, atendidas: 0, disponibles: 0, inasistidas: 0 }} meta={0.1} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("MapaCalor", () => {
  it("clic en una celda filtra área y periodo", () => {
    const onCelda = jest.fn();
    render(<MapaCalor mapa={RESPUESTA.mapa_calor} areasSel={[]} onCelda={onCelda} />);
    clic("Mapa de calor de inasistencia", { value: [1, 0, 19, 38, 200] });
    expect(onCelda).toHaveBeenCalledWith("Medicina general", "202610");
  });

  it("sin celdas muestra el estado vacío", () => {
    render(<MapaCalor mapa={{ ...RESPUESTA.mapa_calor, celdas: [] }} areasSel={[]} onCelda={jest.fn()} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("ArbolPerdidas", () => {
  function renderizar(area: string | null = null) {
    const onArea = jest.fn();
    const onServicio = jest.fn();
    render(<ArbolPerdidas arbol={RESPUESTA.arbol} colores={COLORES_AREAS} areasSel={area ? [area] : []} onArea={onArea} onServicio={onServicio} />);
    return { onArea, onServicio };
  }

  it("clic en un área filtra el área", () => {
    const h = renderizar();
    clic("Citas perdidas por área y servicio", { data: { name: "Salud oral", area: "Salud oral" } });
    expect(h.onArea).toHaveBeenCalledWith("Salud oral");
    expect(h.onServicio).not.toHaveBeenCalled();
  });

  it("clic en un servicio filtra el servicio", () => {
    const h = renderizar();
    clic("Citas perdidas por área y servicio", { data: { name: "ODONTOLOGIA", codigo: "152" } });
    expect(h.onServicio).toHaveBeenCalledWith("152");
  });

  it("con un área seleccionada ofrece volver a todas las áreas", () => {
    const h = renderizar("Salud oral");
    fireEvent.click(screen.getByRole("button", { name: /todas las áreas/i }));
    expect(h.onArea).toHaveBeenCalledWith(null);
  });

  it("el título indica el periodo entre paréntesis", () => {
    render(<ArbolPerdidas arbol={RESPUESTA.arbol} colores={COLORES_AREAS} areasSel={[]} periodo="Oct 2026" onArea={jest.fn()} onServicio={jest.fn()} />);
    expect(screen.getByText("Citas perdidas por área y servicio (Oct 2026)")).toBeInTheDocument();
  });

  it("con varias áreas elegidas el botón de volver las nombra", () => {
    const onArea = jest.fn();
    render(<ArbolPerdidas arbol={RESPUESTA.arbol} colores={COLORES_AREAS} areasSel={["Salud oral", "Enfermería"]} onArea={onArea} onServicio={jest.fn()} />);
    expect(screen.getByText("Salud oral, Enfermería")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /todas las áreas/i }));
    expect(onArea).toHaveBeenCalledWith(null);
  });

  it("sin área seleccionada no muestra el botón de volver", () => {
    renderizar();
    expect(screen.queryByRole("button", { name: /todas las áreas/i })).not.toBeInTheDocument();
  });

  it("sin citas perdidas muestra el estado vacío", () => {
    render(<ArbolPerdidas arbol={[]} colores={COLORES_AREAS} areasSel={[]} onArea={jest.fn()} onServicio={jest.fn()} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
