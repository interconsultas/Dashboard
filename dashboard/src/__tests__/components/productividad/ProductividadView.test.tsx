/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { PropsGrafico } from "@/components/productividad/Grafico";

const mockPush = jest.fn();
let mockParams = new URLSearchParams();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/dashboard/productividad",
  useSearchParams: () => mockParams,
}));

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

const mockGraficos: Record<string, PropsGrafico> = {};
jest.mock("@/components/productividad/Grafico", () => ({
  Grafico: (props: PropsGrafico) => {
    mockGraficos[props.etiqueta] = props;
    return <div role="img" aria-label={props.etiqueta} />;
  },
}));

// La ficha consulta su propia API; aquí basta saber si se abre y con qué documento
jest.mock("@/components/productividad/FichaProfesional", () => ({
  FichaProfesional: (props: { documento: string; onCerrar: () => void; onVerFicha: (documento: string) => void }) => (
    <div role="dialog" aria-label={`Ficha ${props.documento}`}>
      <button type="button" onClick={props.onCerrar}>
        Cerrar ficha
      </button>
      <button type="button" onClick={() => props.onVerFicha("2077")}>
        Ficha de un compañero
      </button>
    </div>
  ),
}));

import ProductividadView from "@/components/productividad/ProductividadView";
import { RolProvider } from "@/components/layout/RolContext";
import { RESPUESTA, RESPUESTA_PARCIAL, met } from "@/test-utils/productividad-fixtures";
import { indicadores } from "@/lib/productividad/metricas";

function swr(estado: { data?: unknown; error?: unknown; isLoading?: boolean }) {
  mockUseSWR.mockReturnValue({ data: undefined, error: undefined, isLoading: false, isValidating: false, mutate: jest.fn(), ...estado });
}

/** Query string de la última navegación. */
function ultimaUrl() {
  const url = mockPush.mock.calls[mockPush.mock.calls.length - 1][0] as string;
  return new URLSearchParams(url.split("?")[1] ?? "");
}

describe("ProductividadView", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = new URLSearchParams();
    swr({ data: RESPUESTA });
  });

  it("consulta la API con los filtros de la URL", () => {
    mockParams = new URLSearchParams("area=Salud%20oral&periodo=202609");
    render(<ProductividadView />);
    expect(mockUseSWR.mock.calls[0][0]).toBe("/api/productividad?periodo=202609&area=Salud+oral");
  });

  it("sin filtros consulta la API sin query string", () => {
    render(<ProductividadView />);
    expect(mockUseSWR.mock.calls[0][0]).toBe("/api/productividad");
  });

  it("cambiar un filtro navega a la URL con el filtro (historial del navegador)", () => {
    render(<ProductividadView />);
    fireEvent.click(screen.getByLabelText("Área de servicio"));
    fireEvent.click(screen.getByRole("button", { name: "Quitar todos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Salud oral" }));
    expect(mockPush).toHaveBeenCalledWith("/dashboard/productividad?area=Salud+oral", { scroll: false });
  });

  it("clic en un servicio del mapa de bloques lo filtra y fija su área", () => {
    render(<ProductividadView />);
    (mockGraficos["Citas perdidas por área y servicio"].eventos!.click as (p: unknown) => void)({ data: { name: "ODONTOLOGIA", codigo: "152" } });
    expect(Object.fromEntries(ultimaUrl())).toEqual({ servicio: "152", area: "Salud oral" });
  });

  it("marcar otro servicio lo suma a los elegidos en la URL", () => {
    mockParams = new URLSearchParams("servicio=152");
    render(<ProductividadView />);
    fireEvent.click(screen.getByLabelText("Servicio"));
    fireEvent.click(screen.getByRole("checkbox", { name: "11 · CONSULTA MEDICINA GENERAL" }));
    expect(ultimaUrl().getAll("servicio")).toEqual(["152", "11"]);
    expect(ultimaUrl().getAll("area")).toEqual([]);
  });

  it("clic en los profesionales en meta filtra el tablero por ellos (top positivo)", () => {
    const prof = (documento: string, asignadas: number, inasistidas: number) => ({
      documento,
      nombre: `PROFESIONAL ${documento}`,
      area_principal: "Medicina general",
      ...indicadores(met(asignadas, asignadas, inasistidas, 0)),
    });
    swr({ data: { ...RESPUESTA, profesionales: { con_agenda: 2, destacados: 1, lista: [prof("1053", 100, 5), prof("2077", 80, 40)] } } });
    render(<ProductividadView />);
    fireEvent.click(screen.getByRole("button", { name: /1 en meta/ }));
    expect(ultimaUrl().getAll("profesional")).toEqual(["1053"]);
  });

  it("clic en una celda del mapa de calor filtra área y periodo", () => {
    render(<ProductividadView />);
    (mockGraficos["Mapa de calor de inasistencia"].eventos!.click as (p: unknown) => void)({ value: [0, 1, 20, 1, 5] });
    expect(Object.fromEntries(ultimaUrl())).toEqual({ area: "Salud oral", periodo: "202609" });
  });

  it("clic en un punto de la tendencia selecciona el periodo", () => {
    mockParams = new URLSearchParams("area=Salud%20oral");
    render(<ProductividadView />);
    (mockGraficos["Tendencia del % de inasistencia"].eventos!.click as (p: unknown) => void)({ dataIndex: 0 });
    expect(Object.fromEntries(ultimaUrl())).toEqual({ area: "Salud oral", periodo: "202609" });
  });

  it("clic en un servicio del árbol filtra servicio y su área", () => {
    render(<ProductividadView />);
    (mockGraficos["Citas perdidas por área y servicio"].eventos!.click as (p: unknown) => void)({ data: { codigo: "11", name: "CONSULTA" } });
    expect(Object.fromEntries(ultimaUrl())).toEqual({ servicio: "11", area: "Medicina general" });
  });

  it("un enlace viejo con granularidad=semanal cae a la vista mensual sin pedirla a la API", () => {
    mockParams = new URLSearchParams("granularidad=semanal&area=Salud%20oral");
    render(<ProductividadView />);
    expect(mockUseSWR.mock.calls[0][0]).toBe("/api/productividad?area=Salud+oral");
    expect(screen.queryByRole("button", { name: "Semanal" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Mes")).toBeInTheDocument();
  });

  it("un mes en curso se marca junto al periodo; con el mes completo la marca desaparece", () => {
    swr({ data: RESPUESTA_PARCIAL });
    const { unmount } = render(<ProductividadView />);
    expect(screen.getAllByText(/Octubre 2026 · acumulado al 12 oct/).length).toBeGreaterThan(0);
    unmount();

    swr({ data: RESPUESTA });
    render(<ProductividadView />);
    expect(screen.queryByText(/acumulado al/)).not.toBeInTheDocument();
  });

  it("Limpiar filtros vuelve a la URL base", () => {
    mockParams = new URLSearchParams("area=Salud%20oral&profesional=1053");
    render(<ProductividadView />);
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(mockPush).toHaveBeenLastCalledWith("/dashboard/productividad", { scroll: false });
  });

  it("la cabecera lleva a Informes con los filtros de la URL", () => {
    mockParams = new URLSearchParams("area=Salud%20oral&periodo=202609");
    render(<ProductividadView />);
    expect(screen.queryByRole("button", { name: /Exportar/ })).not.toBeInTheDocument();
    const informes = screen.getByRole("link", { name: "Informes" });
    const href = new URL(informes.getAttribute("href")!, "http://x");
    expect(href.pathname).toBe("/dashboard/productividad/informes");
    expect(href.searchParams.get("periodo")).toBe("202609");
    expect(href.searchParams.getAll("area")).toEqual(["Salud oral"]);
  });

  it("sin cargas también ofrece Informes (sin filtros)", () => {
    swr({ data: { ...RESPUESTA, periodo: null, periodos: [], kpis: { actual: null, anterior: null, periodo_anterior: null, parcial: false, serie: [] } } });
    render(<ProductividadView />);
    expect(screen.getByRole("link", { name: "Informes" })).toHaveAttribute("href", "/dashboard/productividad/informes");
  });

  it("muestra esqueletos mientras carga por primera vez", () => {
    swr({ isLoading: true });
    render(<ProductividadView />);
    expect(screen.getByTestId("productividad-cargando")).toBeInTheDocument();
  });

  it("muestra el error de la API", () => {
    swr({ error: new Error("Error al consultar los datos") });
    render(<ProductividadView />);
    expect(screen.getByRole("alert")).toHaveTextContent("Error al consultar los datos");
  });

  it("sin cargas muestra el estado vacío", () => {
    swr({ data: { ...RESPUESTA, periodo: null, periodos: [], kpis: { actual: null, anterior: null, periodo_anterior: null, parcial: false, serie: [] } } });
    render(<ProductividadView />);
    expect(screen.getByText(/Aún no hay informes de citas cargados/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    ["admin", true],
    ["direccion_medica", false],
  ] as const)("sin cargas, el enlace «Ir a Citas» respeta el rol (%s → %s)", (rol, visible) => {
    swr({ data: { ...RESPUESTA, periodo: null, periodos: [], kpis: { actual: null, anterior: null, periodo_anterior: null, parcial: false, serie: [] } } });
    render(
      <RolProvider rol={rol}>
        <ProductividadView />
      </RolProvider>
    );
    expect(screen.queryByRole("link", { name: "Ir a Citas" }) !== null).toBe(visible);
  });

  it("con datos muestra todos los visuales", () => {
    render(<ProductividadView />);
    expect(screen.getByRole("heading", { name: "Productividad" })).toBeInTheDocument();
    for (const nombre of [
      "Tendencia del % de inasistencia",
      "A dónde va la agenda",
      "Mapa de calor de inasistencia",
      "Citas perdidas por área y servicio",
    ]) {
      expect(screen.getByRole("img", { name: nombre })).toBeInTheDocument();
    }
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  describe("ficha individual", () => {
    function clicGrafico(etiqueta: string, params: unknown) {
      const g = mockGraficos[etiqueta];
      if (!g?.eventos?.click) throw new Error(`El gráfico ${etiqueta} no tiene manejador de clic`);
      (g.eventos.click as (p: unknown) => void)(params);
    }

    it("los visuales del mes seleccionado llevan el periodo en el título; los de varios meses no", () => {
      render(<ProductividadView />);
      for (const titulo of [
        "A dónde va la agenda",
        "Citas perdidas por área y servicio",
        "Productividad de los profesionales",
        "Pareto de citas perdidas",
        "Detalle por área y servicio",
      ]) {
        expect(screen.getByText(`${titulo} (Oct 2026)`)).toBeInTheDocument();
      }
      expect(screen.getByText("Inasistencia por periodo")).toBeInTheDocument();
      // Las tarjetas comparan contra el mes anterior sin repetir el año
      expect(screen.getAllByText("vs Sep").length).toBeGreaterThan(0);
      expect(screen.queryByText(/vs Sep 2026/)).not.toBeInTheDocument();
      expect(screen.getByText(/^Mapa de calor: % de inasistencia por área y periodo$/)).toBeInTheDocument();
    });

    it("con ficha en la URL abre la ficha de ese profesional", () => {
      mockParams = new URLSearchParams("area=Salud%20oral&ficha=1053");
      render(<ProductividadView />);
      expect(screen.getByRole("dialog", { name: "Ficha 1053" })).toBeInTheDocument();
      // La ficha no es un filtro: no cambia la consulta del tablero
      expect(mockUseSWR.mock.calls[0][0]).toBe("/api/productividad?area=Salud+oral");
    });

    it("cerrar la ficha la quita de la URL y conserva los filtros", () => {
      mockParams = new URLSearchParams("area=Salud%20oral&ficha=1053");
      render(<ProductividadView />);
      fireEvent.click(screen.getByRole("button", { name: "Cerrar ficha" }));
      const q = ultimaUrl();
      expect(q.get("ficha")).toBeNull();
      expect(q.get("area")).toBe("Salud oral");
    });

    it("desde la ficha, un compañero abre su propia ficha y conserva los filtros", () => {
      mockParams = new URLSearchParams("area=Salud%20oral&ficha=1053");
      render(<ProductividadView />);
      fireEvent.click(screen.getByRole("button", { name: "Ficha de un compañero" }));
      const q = ultimaUrl();
      expect(q.get("ficha")).toBe("2077");
      expect(q.get("area")).toBe("Salud oral");
    });

    it("Ver ficha en el chip del profesional abre su ficha", () => {
      mockParams = new URLSearchParams("profesional=1053");
      render(<ProductividadView />);
      fireEvent.click(screen.getByRole("button", { name: /ver ficha/i }));
      const q = ultimaUrl();
      expect(q.get("ficha")).toBe("1053");
      expect(q.get("profesional")).toBe("1053");
    });

    it("un clic en un punto de la dispersión abre la ficha", () => {
      swr({
        data: {
          ...RESPUESTA,
          profesionales: {
            ...RESPUESTA.profesionales,
            lista: [
              {
                documento: "2077",
                nombre: "PROFESIONAL DOS",
                area_principal: "Medicina general",
                ...RESPUESTA.kpis.actual,
              },
            ],
          },
        },
      });
      render(<ProductividadView />);
      const etiqueta = Object.keys(mockGraficos).find((k) => /profesionales/i.test(k) && !/pareto/i.test(k));
      expect(etiqueta).toBeDefined();
      clicGrafico(etiqueta!, { data: { documento: "2077" } });
      expect(ultimaUrl().get("ficha")).toBe("2077");
    });
  });
});
