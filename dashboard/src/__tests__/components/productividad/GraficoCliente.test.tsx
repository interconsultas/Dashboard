/**
 * @jest-environment jsdom
 */
import React from "react";
import { act, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("@/lib/echarts", () => ({ echarts: { marcador: "echarts-modular" }, NOMBRE_TEMA: "interconsultas" }));

const mockReactECharts = jest.fn((_props: Record<string, unknown>) => <canvas />);
jest.mock("echarts-for-react/lib/core", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => mockReactECharts(props),
}));

import GraficoCliente from "@/components/productividad/GraficoCliente";
import { capturarGrafica } from "@/lib/informes/registroGraficas";

describe("GraficoCliente", () => {
  beforeEach(() => mockReactECharts.mockClear());

  it("aplica el tema único de la app", () => {
    render(<GraficoCliente opcion={{}} etiqueta="Tema" />);
    expect(mockReactECharts.mock.calls[0][0]).toMatchObject({ theme: "interconsultas" });
  });

  it("usa el ECharts modular y pasa opción, eventos y onListo sin fusionar opciones", () => {
    const click = jest.fn();
    const onListo = jest.fn();
    render(<GraficoCliente opcion={{ series: [] }} etiqueta="Prueba" eventos={{ click }} onListo={onListo} />);

    expect(screen.getByRole("img", { name: "Prueba" })).toBeInTheDocument();
    const props = mockReactECharts.mock.calls[0][0];
    expect(props).toMatchObject({
      echarts: { marcador: "echarts-modular" },
      option: { series: [] },
      notMerge: true,
      onEvents: { click },
    });
    const chart = { resize: jest.fn() };
    (props.onChartReady as (c: unknown) => void)(chart);
    expect(onListo).toHaveBeenCalledWith(chart);
  });

  it("redimensiona la gráfica cuando cambia el tamaño de su contenedor", () => {
    let alCambiar: (entradas: unknown[]) => void = () => {};
    const observe = jest.fn();
    const disconnect = jest.fn();
    const original = global.ResizeObserver;
    global.ResizeObserver = jest.fn((cb: (entradas: unknown[]) => void) => {
      alCambiar = cb;
      return { observe, disconnect, unobserve: jest.fn() };
    }) as unknown as typeof ResizeObserver;
    const tam = (width: number, height: number) => [{ contentRect: { width, height } }];

    const { unmount } = render(<GraficoCliente opcion={{}} etiqueta="Tamaño" />);
    const chart = { resize: jest.fn(), isDisposed: () => false, getWidth: () => 400, getHeight: () => 300 };
    act(() => (mockReactECharts.mock.calls[0][0].onChartReady as (c: unknown) => void)(chart));
    expect(observe).toHaveBeenCalledWith(screen.getByRole("img", { name: "Tamaño" }));

    // La primera observación llega con el mismo tamaño: redimensionar cortaría la animación de entrada
    act(() => alCambiar(tam(400, 300)));
    expect(chart.resize).not.toHaveBeenCalled();

    act(() => alCambiar(tam(520, 300)));
    expect(chart.resize).toHaveBeenCalledTimes(1);

    unmount();
    expect(disconnect).toHaveBeenCalled();
    global.ResizeObserver = original;
  });

  it("no toca una gráfica ya liberada si el aviso de tamaño llega tarde", () => {
    let alCambiar: (entradas: unknown[]) => void = () => {};
    const original = global.ResizeObserver;
    global.ResizeObserver = jest.fn((cb: (entradas: unknown[]) => void) => {
      alCambiar = cb;
      return { observe: jest.fn(), disconnect: jest.fn(), unobserve: jest.fn() };
    }) as unknown as typeof ResizeObserver;

    render(<GraficoCliente opcion={{}} etiqueta="Liberada" />);
    // ECharts liberada: getWidth falla como en el navegador
    const chart = {
      resize: jest.fn(),
      isDisposed: () => true,
      getWidth: () => {
        throw new TypeError("Cannot read properties of null (reading 'getWidth')");
      },
      getHeight: () => 0,
    };
    act(() => (mockReactECharts.mock.calls[0][0].onChartReady as (c: unknown) => void)(chart));

    expect(() => act(() => alCambiar([{ contentRect: { width: 520, height: 300 } }]))).not.toThrow();
    expect(chart.resize).not.toHaveBeenCalled();
    global.ResizeObserver = original;
  });

  it("registra la gráfica por su etiqueta para el PDF y la quita al desmontar", () => {
    const { unmount } = render(<GraficoCliente opcion={{}} etiqueta="Embudo de la agenda" />);
    const chart = { resize: jest.fn(), getDataURL: jest.fn(() => "data:image/png;base64,EMB") };
    act(() => (mockReactECharts.mock.calls[0][0].onChartReady as (c: unknown) => void)(chart));
    expect(capturarGrafica("Embudo de la agenda")).toBe("data:image/png;base64,EMB");
    unmount();
    expect(capturarGrafica("Embudo de la agenda")).toBeNull();
  });

  it("aplica la animación común de la app a la opción de la gráfica", () => {
    render(<GraficoCliente opcion={{ series: [{ type: "bar", data: [1] }] }} etiqueta="Animada" />);
    const props = mockReactECharts.mock.calls[mockReactECharts.mock.calls.length - 1][0] as { option: any };
    expect(props.option).toMatchObject({ animation: true, animationDuration: 900, animationEasing: "cubicOut" });
    expect(typeof props.option.series[0].animationDelay).toBe("function");
  });

});
