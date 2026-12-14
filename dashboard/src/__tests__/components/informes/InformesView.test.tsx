/**
 * @jest-environment jsdom
 */
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

let mockParams = new URLSearchParams();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => "/dashboard/productividad/informes",
  useSearchParams: () => mockParams,
}));

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

const mockDescargar = jest.fn();
jest.mock("@/lib/informes/descarga", () => ({
  ...jest.requireActual("@/lib/informes/descarga"),
  descargarArchivo: (...a: unknown[]) => mockDescargar(...a),
}));

const mockPdf = jest.fn();
jest.mock("@/components/informes/pdf/generar", () => ({
  descargarInformePdf: (...a: unknown[]) => mockPdf(...a),
}));

import InformesView from "@/components/informes/InformesView";
import { CATALOGO_INFORMES } from "@/lib/informes/registro";
import type { PeriodoCarga, RespuestaProductividad } from "@/lib/productividad/tipos";
import { PRODUCTIVIDAD } from "@/test-utils/informes";

const MESES = ["Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre"];
const PERIODOS: PeriodoCarga[] = MESES.map((m, i) => {
  const mes = i + 4;
  const clave = `2026${String(mes).padStart(2, "0")}`;
  const parcial = mes === 11;
  return {
    clave,
    etiqueta: `${m.slice(0, 3)} 2026`,
    etiqueta_larga: `${m} 2026`,
    fecha_inicial: `2026-${String(mes).padStart(2, "0")}-01`,
    fecha_final: parcial ? "2026-11-15" : `2026-${String(mes).padStart(2, "0")}-28`,
    parcial,
    corte: parcial ? "acumulado al 15 nov" : null,
  };
});

const DATOS: RespuestaProductividad = {
  ...PRODUCTIVIDAD,
  periodos: PERIODOS,
  periodo: "202611",
  opciones: {
    ...PRODUCTIVIDAD.opciones,
    servicios: [
      ...PRODUCTIVIDAD.opciones.servicios,
      { codigo: "50110", nombre: "CONSULTA PRESENCIAL", area: "Medicina general" },
      { codigo: "7000026", nombre: "CONSULTA VIRTUAL", area: "Medicina general" },
      { codigo: "50114", nombre: "CONSULTA NO PROGRAMADA", area: "Medicina general" },
    ],
  },
};

function swr(estado: { data?: unknown; error?: unknown; isLoading?: boolean }) {
  mockUseSWR.mockReturnValue({ data: undefined, error: undefined, isLoading: false, isValidating: false, mutate: jest.fn(), ...estado });
}

const tarjeta = (titulo: string) => screen.getByRole("article", { name: titulo });
const boton = (titulo: string, nombre: RegExp) => within(tarjeta(titulo)).getByRole("button", { name: nombre });

describe("InformesView (catálogo de informes de Productividad)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = new URLSearchParams();
    swr({ data: DATOS });
    mockDescargar.mockResolvedValue("x.xlsx");
    mockPdf.mockResolvedValue("x.pdf");
  });

  it("una tarjeta por informe del registro, con su título y lo que contiene", () => {
    render(<InformesView />);
    expect(screen.getByRole("heading", { level: 1, name: "Informes" })).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(CATALOGO_INFORMES.length);
    for (const d of CATALOGO_INFORMES) {
      expect(within(tarjeta(d.titulo)).getByText(d.descripcion)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Productividad" })).toHaveAttribute("href", "/dashboard/productividad");
  });

  it("el mensual aclara que no aplica filtros y los listados avisan el tope del PDF", () => {
    render(<InformesView />);
    expect(within(tarjeta("Informe mensual")).getByText("Incluye todas las áreas; no aplica filtros de área, servicio ni profesional.")).toBeInTheDocument();
    expect(within(tarjeta("Productividad")).getByText(/El PDF muestra los 25 profesionales/)).toBeInTheDocument();
    expect(within(tarjeta("Ficha de profesional")).queryByText(/El PDF muestra/)).not.toBeInTheDocument();
  });

  it("productividad: el mes por defecto es el del enlace y la descarga lleva los parámetros elegidos", async () => {
    mockParams = new URLSearchParams("periodo=202609");
    render(<InformesView />);
    const mes = within(tarjeta("Productividad")).getByLabelText("Mes") as HTMLSelectElement;
    expect(mes.value).toBe("202609");
    fireEvent.change(mes, { target: { value: "202610" } });
    fireEvent.click(boton("Productividad", /Excel/));
    await waitFor(() => expect(mockDescargar).toHaveBeenCalledWith("/api/informes/excel?tipo=vista&periodo=202610"));
  });

  it("productividad: arranca con los filtros de la vista de la que se viene", async () => {
    mockParams = new URLSearchParams("periodo=202609&area=Salud%20oral&servicio=152");
    render(<InformesView />);
    fireEvent.click(boton("Productividad", /Excel/));
    await waitFor(() =>
      expect(mockDescargar).toHaveBeenCalledWith("/api/informes/excel?tipo=vista&periodo=202609&area=Salud+oral&servicio=152")
    );
  });

  it("sin periodo en el enlace usa el último cargado; un periodo desconocido también", () => {
    mockParams = new URLSearchParams("periodo=209901");
    render(<InformesView />);
    expect((within(tarjeta("Informe mensual")).getByLabelText("Mes") as HTMLSelectElement).value).toBe("202611");
  });

  it("informe mensual: PDF del mes elegido", async () => {
    render(<InformesView />);
    fireEvent.click(boton("Informe mensual", /PDF/));
    await waitFor(() => expect(mockPdf).toHaveBeenCalledWith("/api/informes/datos?tipo=mensual&periodo=202611"));
  });

  it("ficha: pide elegir un profesional antes de descargar", async () => {
    render(<InformesView />);
    const t = tarjeta("Ficha de profesional");
    expect(within(t).getByText("Elija un profesional para descargar su ficha.")).toBeInTheDocument();
    expect(boton("Ficha de profesional", /Excel/)).toBeDisabled();
    fireEvent.click(within(t).getByRole("button", { name: /Profesional:/ }));
    fireEvent.click(within(t).getByRole("option", { name: /PROFESIONAL A/ }));
    expect(boton("Ficha de profesional", /PDF/)).toBeEnabled();
    fireEvent.click(boton("Ficha de profesional", /PDF/));
    await waitFor(() => expect(mockPdf).toHaveBeenCalledWith("/api/informes/datos?tipo=ficha&periodo=202611&documento=1053"));
  });

  it("comparación: viene con programadas vs no programadas y el rango va de 6 meses al último mes completo", async () => {
    render(<InformesView />);
    const t = tarjeta("Comparación de servicios");
    // Explica con qué viene armada, sin un selector de "predefinidos"
    expect(within(t).queryByLabelText("Grupos predefinidos")).not.toBeInTheDocument();
    expect(within(t).getByText(/Viene armada con Programadas \(50110 \+ 7000026\) frente a No programadas \(50114\)/)).toBeInTheDocument();
    expect(within(t).queryByRole("button", { name: /Volver a Programadas vs no programadas/ })).not.toBeInTheDocument();
    expect((within(t).getByLabelText("Desde") as HTMLSelectElement).value).toBe("202605");
    expect((within(t).getByLabelText("Hasta") as HTMLSelectElement).value).toBe("202610");
    expect(within(t).getByLabelText("Nombre del grupo 1")).toHaveValue("Programadas");
    expect(within(t).getByLabelText("Nombre del grupo 2")).toHaveValue("No programadas");
    expect(within(t).getByText("50110 · CONSULTA PRESENCIAL")).toBeInTheDocument();
    fireEvent.click(boton("Comparación de servicios", /Excel/));
    await waitFor(() =>
      expect(mockDescargar).toHaveBeenCalledWith(
        "/api/informes/excel?tipo=comparacion&desde=202605&hasta=202610&grupo=Programadas%3A50110%2C7000026&grupo=No+programadas%3A50114"
      )
    );
  });

  it("comparación: valida en línea y bloquea la descarga hasta corregir", () => {
    render(<InformesView />);
    const t = tarjeta("Comparación de servicios");
    fireEvent.change(within(t).getByLabelText("Desde"), { target: { value: "202611" } });
    expect(within(t).getByText("El mes inicial no puede ser posterior al mes final")).toBeInTheDocument();
    expect(boton("Comparación de servicios", /Excel/)).toBeDisabled();
    expect(boton("Comparación de servicios", /PDF/)).toBeDisabled();
    fireEvent.change(within(t).getByLabelText("Desde"), { target: { value: "202605" } });
    fireEvent.change(within(t).getByLabelText("Nombre del grupo 2"), { target: { value: " " } });
    expect(within(t).getByText("Cada grupo necesita un nombre")).toBeInTheDocument();
    // Editar los grupos ofrece volver a la comparación de programadas vs no programadas
    fireEvent.click(within(t).getByRole("button", { name: "Volver a Programadas vs no programadas" }));
    expect(within(t).getByLabelText("Nombre del grupo 2")).toHaveValue("No programadas");
    expect(within(t).queryByText("Cada grupo necesita un nombre")).not.toBeInTheDocument();
    expect(within(t).queryByRole("button", { name: /Volver a Programadas/ })).not.toBeInTheDocument();
  });

  it("comparación: de 2 a 4 grupos; uno nuevo pide sus servicios", () => {
    render(<InformesView />);
    const t = tarjeta("Comparación de servicios");
    // Con el mínimo de grupos no se ofrece quitar
    expect(within(t).queryByRole("button", { name: /Quitar grupo/ })).not.toBeInTheDocument();
    fireEvent.click(within(t).getByRole("button", { name: "Agregar grupo" }));
    expect(within(t).getByText("El grupo «Grupo 3» necesita al menos un servicio")).toBeInTheDocument();
    fireEvent.click(within(t).getByRole("button", { name: "Agregar grupo" }));
    // Con el máximo ya no se ofrece agregar
    expect(within(t).queryByRole("button", { name: "Agregar grupo" })).not.toBeInTheDocument();
    expect(within(t).getAllByRole("button", { name: /Quitar grupo/ })).toHaveLength(4);
    fireEvent.click(within(t).getByRole("button", { name: "Quitar grupo 4" }));
    fireEvent.click(within(t).getByRole("button", { name: "Quitar grupo 3" }));
    expect(within(t).queryByText(/necesita al menos un servicio/)).not.toBeInTheDocument();
    expect(within(t).queryByRole("button", { name: /Quitar grupo/ })).not.toBeInTheDocument();
  });

  it("muestra Generando… en el botón pulsado, deshabilita ambos y luego el error bajo la tarjeta", async () => {
    let fallar: (e: Error) => void = () => {};
    mockDescargar.mockReturnValue(new Promise((_, rej) => (fallar = rej)));
    render(<InformesView />);
    fireEvent.click(boton("Informe mensual", /Excel/));
    const excel = boton("Informe mensual", /Generando/);
    expect(excel).toBeDisabled();
    expect(excel).toHaveAttribute("aria-busy", "true");
    expect(boton("Informe mensual", /PDF/)).toBeDisabled();
    // Las demás tarjetas siguen disponibles
    expect(boton("Productividad", /Excel/)).toBeEnabled();
    await act(async () => fallar(new Error("Sin permisos suficientes")));
    expect(within(tarjeta("Informe mensual")).getByRole("alert")).toHaveTextContent("Sin permisos suficientes");
    expect(boton("Informe mensual", /Excel/)).toBeEnabled();
  });

  it("sin cargas lo dice en lugar de mostrar los informes", () => {
    swr({ data: { ...DATOS, periodos: [], periodo: null } });
    render(<InformesView />);
    expect(screen.getByText("Aún no hay informes de citas cargados")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("si falla la consulta muestra el error", () => {
    swr({ error: new Error("Error al consultar los datos") });
    render(<InformesView />);
    expect(screen.getByRole("alert")).toHaveTextContent("Error al consultar los datos");
  });
});
