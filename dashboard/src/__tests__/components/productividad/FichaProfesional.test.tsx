/**
 * @jest-environment jsdom
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { PropsGrafico } from "@/components/productividad/Grafico";

const mockGraficos: Record<string, PropsGrafico> = {};
jest.mock("@/components/productividad/Grafico", () => ({
  Grafico: (props: PropsGrafico) => {
    mockGraficos[props.etiqueta] = props;
    return <div role="img" aria-label={props.etiqueta} />;
  },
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

import { FichaProfesional } from "@/components/productividad/FichaProfesional";
import { FILTROS_VACIOS } from "@/lib/productividad/filtros";
import { indicadores, metricasVacias } from "@/lib/productividad/metricas";
import type { RespuestaFichaProfesional } from "@/lib/productividad/tipos";

const actual = indicadores({
  ...metricasVacias(),
  ofertadas: 120,
  asignadas: 100,
  confirmadas: 80,
  confirmadas_sin_atencion: 2,
  inasistidas: 20,
  disponibles: 20,
  canceladas: 7,
  bloqueadas: 3,
});

const FICHA: RespuestaFichaProfesional = {
  documento: "1053",
  meta_inasistencia: 0.1,
  nombre: "PROFESIONAL UNO",
  area_principal: "Medicina general",
  periodo: "202610",
  etiqueta_periodo: "Octubre 2026",
  corte: null,
  actual,
  institucion: { pct_inasistencia: 0.171 },
  percentil: 35,
  pares: 120,
  grupo_pares: { tipo: "servicio", nombre: "GESTION EPS" },
  comparacion: {
    companeros: [
      { documento: "2", nombre: "ANA PEREZ", pct_inasistencia: 0.05, asignadas: 80 },
      { documento: "3", nombre: "LUIS GOMEZ", pct_inasistencia: 0.1, asignadas: 150 },
      { documento: "4", nombre: "SARA DIAZ", pct_inasistencia: 0.12, asignadas: 60 },
    ],
    propio: 0.2,
    puesto: 4,
    total: 4,
    mediana: 0.11,
  },
  servicios: [{ codigo: "50103", nombre: "GESTION EPS", ...actual }],
  tendencia: [{ clave: "202610", etiqueta: "Oct 2026", ...actual }],
};

function renderizar(respuesta: Partial<{ data: unknown; error: unknown; isLoading: boolean }> = { data: FICHA }) {
  mockUseSWR.mockReturnValue({ data: undefined, error: undefined, isLoading: false, ...respuesta });
  const onCerrar = jest.fn();
  const onVerFicha = jest.fn();
  render(
    <FichaProfesional
      documento="1053"
      filtros={{ ...FILTROS_VACIOS, areas: ["Medicina general"] }}
      onCerrar={onCerrar}
      onVerFicha={onVerFicha}
    />
  );
  return { onCerrar, onVerFicha };
}

beforeEach(() => {
  mockUseSWR.mockReset();
  mockPdf.mockReset();
  mockDescargar.mockReset();
  for (const k of Object.keys(mockGraficos)) delete mockGraficos[k];
});

describe("FichaProfesional", () => {
  it("consulta la ficha con el documento y los filtros activos", () => {
    renderizar();
    const url = mockUseSWR.mock.calls[0][0] as string;
    expect(url).toMatch(/^\/api\/productividad\/profesional\?/);
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("documento")).toBe("1053");
    expect(params.get("area")).toBe("Medicina general");
  });

  it("descarga la ficha en Excel con los filtros activos", async () => {
    let terminar: (v: string) => void = () => {};
    mockDescargar.mockReturnValue(new Promise((res) => (terminar = res)));
    renderizar();
    fireEvent.click(screen.getByRole("button", { name: "Descargar Excel" }));
    expect(mockDescargar).toHaveBeenCalledWith("/api/informes/excel?tipo=ficha&area=Medicina+general&documento=1053");
    expect(screen.getByRole("button", { name: /Generando/ })).toBeDisabled();
    await act(async () => terminar("x.xlsx"));
    expect(screen.getByRole("button", { name: "Descargar Excel" })).toBeEnabled();
  });

  it("descarga la ficha en PDF: Generando… en ese botón y los dos bloqueados mientras tanto", async () => {
    let terminar: (v: string) => void = () => {};
    mockPdf.mockReturnValue(new Promise((res) => (terminar = res)));
    renderizar();
    fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" }));
    await waitFor(() =>
      expect(mockPdf).toHaveBeenCalledWith("/api/informes/datos?tipo=ficha&area=Medicina+general&documento=1053")
    );
    expect(screen.getByRole("button", { name: /Generando/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descargar Excel" })).toBeDisabled();
    await act(async () => terminar("Ficha.pdf"));
    expect(screen.getByRole("button", { name: "Descargar PDF" })).toBeEnabled();
    expect(mockDescargar).not.toHaveBeenCalled();
  });

  it("muestra el error en línea si el PDF falla", async () => {
    mockPdf.mockRejectedValue(new Error("No se pudo generar el informe"));
    renderizar();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" })));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se pudo generar el informe"));
  });

  it("muestra el error si la descarga falla", async () => {
    mockDescargar.mockRejectedValue(new Error("Error al generar el informe"));
    renderizar();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Descargar Excel" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Error al generar el informe");
  });

  it("es un diálogo modal accesible con el nombre del profesional y recibe el foco", () => {
    renderizar();
    const dialogo = screen.getByRole("dialog", { name: "PROFESIONAL UNO" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toContainElement(document.activeElement as HTMLElement);
  });

  it("muestra los indicadores y el área principal, sin la tarjeta de percentil", () => {
    renderizar();
    expect(screen.getByText(/CC 1053/)).toBeInTheDocument();
    expect(screen.getByText(/Medicina general/)).toBeInTheDocument();
    // Tarjeta de inasistencia (la tabla del ranking repite el valor en una celda)
    expect(screen.getByText("20,0 %", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText("Percentil")).not.toBeInTheDocument();
    expect(screen.queryByText("P35")).not.toBeInTheDocument();
    // Citas perdidas en lugar de canceladas y bloqueadas
    expect(screen.getByText("Citas perdidas")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.queryByText("Canceladas")).not.toBeInTheDocument();
    expect(screen.queryByText(/bloqueadas/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /servicios/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /tendencia/i })).toBeInTheDocument();
    expect(screen.getByText("Confirmadas e inasistidas por servicio")).toBeInTheDocument();
  });

  it("el periodo lleva la marca de corte con un mes en curso; sin ella con el mes completo", () => {
    renderizar();
    expect(screen.getByText(/CC 1053/)).toHaveTextContent(/· Octubre 2026$/);
    cleanup();
    renderizar({ data: { ...FICHA, corte: "acumulado al 12 oct" } });
    expect(screen.getByText(/CC 1053/)).toHaveTextContent("Octubre 2026 · acumulado al 12 oct");
  });

  describe("comparación con sus pares", () => {
    it("sección con su puesto, la mediana del grupo y la gráfica, entre los indicadores y los servicios", () => {
      renderizar();
      const titulo = screen.getByRole("heading", { name: "Comparación con sus pares" });
      expect(
        screen.getByText("Puesto 4 de 4 en GESTION EPS (1 = menor inasistencia) · mediana del grupo 11,0 %")
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Cada punto gris es un compañero con al menos 50 citas asignadas. Pase el cursor para ver quién es; haga clic para abrir su ficha."
        )
      ).toBeInTheDocument();
      const grafica = screen.getByRole("img", { name: /comparación con sus pares/i });
      expect(mockGraficos[grafica.getAttribute("aria-label")!].opcion).toMatchObject({ xAxis: { min: 0 } });
      const servicios = screen.getByRole("heading", { name: "Servicios que atiende" });
      const asignadas = screen.getByText("Asignadas", { selector: "p" });
      expect(asignadas.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(titulo.compareDocumentPosition(servicios) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    function filasRanking() {
      const tabla = screen.getByRole("table", { name: "Ranking de inasistencia del grupo" });
      return within(tabla)
        .getAllByRole("row")
        .slice(1)
        .map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    }

    it("lista los compañeros y al profesional de menor a mayor inasistencia, con puesto y asignadas", () => {
      renderizar();
      const tabla = screen.getByRole("table", { name: "Ranking de inasistencia del grupo" });
      expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
        "Puesto",
        "Profesional",
        "% inasistencia",
        "Asignadas",
      ]);
      expect(filasRanking()).toEqual([
        ["1", "ANA PEREZ", "5,0 %", "80"],
        ["2", "LUIS GOMEZ", "10,0 %", "150"],
        ["3", "SARA DIAZ", "12,0 %", "60"],
        ["4", "PROFESIONAL UNO (este profesional)", "20,0 %", "100"],
      ]);
    });

    it("resalta la fila del profesional sin depender solo del color", () => {
      renderizar();
      const fila = screen.getByText("(este profesional)").closest("tr")!;
      expect(fila).toHaveClass("bg-primario-suave", "font-semibold");
      expect(within(fila).queryByRole("button")).not.toBeInTheDocument();
    });

    it("el nombre de un compañero abre su ficha", () => {
      const { onVerFicha } = renderizar();
      fireEvent.click(screen.getByRole("button", { name: "LUIS GOMEZ" }));
      expect(onVerFicha).toHaveBeenCalledWith("3");
    });

    it("un clic en el punto de un compañero abre su ficha; en el del profesional no", () => {
      const { onVerFicha } = renderizar();
      const g = mockGraficos[screen.getByRole("img", { name: /comparación con sus pares/i }).getAttribute("aria-label")!];
      const clic = g.eventos?.click as (p: unknown) => void;
      expect(clic).toBeDefined();
      clic({ seriesIndex: 1, data: [20, 0] });
      expect(onVerFicha).not.toHaveBeenCalled();
      clic({ seriesIndex: 0, data: { value: [12, 0.35], documento: "4" } });
      expect(onVerFicha).toHaveBeenCalledWith("4");
    });

    it("con más de 10 filas muestra las 10 primeras y la suya, y despliega el resto", () => {
      const companeros = Array.from({ length: 12 }, (_, i) => ({
        documento: String(100 + i),
        nombre: `COMPAÑERO ${String(i + 1).padStart(2, "0")}`,
        pct_inasistencia: 0.01 * (i + 1),
        asignadas: 100,
      }));
      renderizar({ data: { ...FICHA, comparacion: { companeros, propio: 0.2, puesto: 13, total: 13, mediana: 0.07 } } });
      expect(filasRanking()).toHaveLength(11);
      expect(filasRanking()[10][1]).toBe("PROFESIONAL UNO (este profesional)");
      const boton = screen.getByRole("button", { name: "Ver los 12 compañeros" });
      expect(boton).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(boton);
      expect(filasRanking()).toHaveLength(13);
      const menos = screen.getByRole("button", { name: "Ver menos" });
      expect(menos).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(menos);
      expect(filasRanking()).toHaveLength(11);
    });

    it("con hasta 10 filas no hay botón para desplegar", () => {
      renderizar();
      expect(screen.queryByRole("button", { name: /Ver los/ })).not.toBeInTheDocument();
    });

    it("indica cuando compara contra el área", () => {
      renderizar({ data: { ...FICHA, grupo_pares: { tipo: "area", nombre: "Laboratorio y tamizajes" } } });
      expect(screen.getByText(/^Puesto 4 de 4 en el área Laboratorio y tamizajes \(1 = menor inasistencia\)/)).toBeInTheDocument();
    });

    it("con menos de 50 asignadas no hay comparación", () => {
      renderizar({ data: { ...FICHA, comparacion: { ...FICHA.comparacion!, propio: null, puesto: null, total: 3 } } });
      expect(
        screen.getByText("Sin comparación: el profesional tiene menos de 50 citas asignadas en el periodo.")
      ).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: /comparación con sus pares/i })).not.toBeInTheDocument();
    });

    it("sin otros profesionales con 50 asignadas en su grupo", () => {
      renderizar({ data: { ...FICHA, comparacion: { companeros: [], propio: 0.2, puesto: 1, total: 1, mediana: 0.2 } } });
      expect(screen.getByText("No hay otros profesionales con al menos 50 citas asignadas en su grupo.")).toBeInTheDocument();
      expect(screen.queryByRole("table", { name: /ranking/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("img", { name: /comparación con sus pares/i })).not.toBeInTheDocument();
    });
  });

  it("se cierra con Escape, con el fondo y con el botón", () => {
    const { onCerrar } = renderizar();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByTestId("ficha-fondo"));
    fireEvent.click(screen.getByRole("button", { name: /cerrar/i }));
    expect(onCerrar).toHaveBeenCalledTimes(3);
  });

  it("estados de carga y de error", () => {
    renderizar({ isLoading: true });
    expect(screen.getByText(/cargando/i)).toBeInTheDocument();
  });

  it("muestra el error de la consulta", () => {
    renderizar({ error: new Error("Falló la consulta") });
    expect(screen.getByRole("alert")).toHaveTextContent("Falló la consulta");
  });
});
