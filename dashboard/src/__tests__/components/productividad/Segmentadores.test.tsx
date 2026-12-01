/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Segmentadores, type PropsSegmentadores } from "@/components/productividad/Segmentadores";
import { FILTROS_VACIOS } from "@/lib/productividad/filtros";
import { RESPUESTA } from "@/test-utils/productividad-fixtures";

function renderizar(props: Partial<PropsSegmentadores> = {}) {
  const handlers = {
    onGranularidad: jest.fn(),
    onPeriodo: jest.fn(),
    onAreas: jest.fn(),
    onServicios: jest.fn(),
    onProfesionales: jest.fn(),
    onLimpiar: jest.fn(),
  };
  render(
    <Segmentadores
      filtros={FILTROS_VACIOS}
      periodo="202610"
      periodos={RESPUESTA.periodos}
      opciones={RESPUESTA.opciones}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

describe("Segmentadores", () => {
  it("granularidad: Semanal deshabilitado con explicación cuando no hay cargas semanales", () => {
    renderizar();
    expect(screen.getByRole("button", { name: "Mensual" })).toHaveAttribute("aria-pressed", "true");
    const semanal = screen.getByRole("button", { name: "Semanal" });
    expect(semanal).toBeDisabled();
    expect(semanal).toHaveAttribute("title", expect.stringMatching(/semanal/i));
  });

  it("granularidad: Semanal habilitado y clicable cuando hay semanas", () => {
    const h = renderizar({
      periodos: { ...RESPUESTA.periodos, semanal: [{ clave: "2026-10-05", etiqueta: "5–11 oct", etiqueta_larga: "5–11 oct 2026", fecha_inicial: "2026-10-05", fecha_final: "2026-10-11" }] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Semanal" }));
    expect(h.onGranularidad).toHaveBeenCalledWith("semanal");
  });

  it("mes: lista los periodos del más reciente al más antiguo y selecciona el vigente", () => {
    const h = renderizar();
    const mes = screen.getByLabelText("Mes") as HTMLSelectElement;
    expect(within(mes).getAllByRole("option").map((o) => o.textContent)).toEqual(["Octubre 2026", "Septiembre 2026"]);
    expect(mes.value).toBe("202610");
    fireEvent.change(mes, { target: { value: "202609" } });
    expect(h.onPeriodo).toHaveBeenCalledWith("202609");
  });

  /** Abre el selector de casillas con esa etiqueta y devuelve sus casillas. */
  function abrir(etiqueta: string) {
    fireEvent.click(screen.getByLabelText(etiqueta));
    return screen.getAllByRole("checkbox");
  }
  const nombres = (casillas: HTMLElement[]) => casillas.map((c) => c.closest("label")!.textContent);

  it("área: sin filtro todas las casillas aparecen marcadas y dice Todas", () => {
    renderizar();
    expect(screen.getByLabelText("Área de servicio")).toHaveTextContent("Todas");
    const casillas = abrir("Área de servicio");
    expect(nombres(casillas)).toEqual(RESPUESTA.opciones.areas);
    casillas.forEach((c) => expect(c).toBeChecked());
  });

  it("área: con todas marcadas, desmarcar una filtra por las demás", () => {
    const h = renderizar();
    abrir("Área de servicio");
    fireEvent.click(screen.getByRole("checkbox", { name: "Salud oral" }));
    expect(h.onAreas).toHaveBeenLastCalledWith(["Medicina general", "Enfermería"]);
  });

  it("área: Quitar todos desmarca todo sin filtrar; marcar una filtra solo por esa", () => {
    const h = renderizar();
    abrir("Área de servicio");
    fireEvent.click(screen.getByRole("button", { name: "Quitar todos" }));
    screen.getAllByRole("checkbox").forEach((c) => expect(c).not.toBeChecked());
    expect(h.onAreas).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Salud oral" }));
    expect(h.onAreas).toHaveBeenLastCalledWith(["Salud oral"]);
  });

  it("área: cerrar sin elegir ninguna vuelve a todas", () => {
    const h = renderizar();
    abrir("Área de servicio");
    fireEvent.click(screen.getByRole("button", { name: "Quitar todos" }));
    fireEvent.click(screen.getByLabelText("Área de servicio"));
    expect(h.onAreas).not.toHaveBeenCalled();
    abrir("Área de servicio").forEach((c) => expect(c).toBeChecked());
  });

  it("área: con varias elegidas, marcar otra la agrega y desmarcar una la quita", () => {
    const h = renderizar({ filtros: { ...FILTROS_VACIOS, areas: ["Salud oral", "Medicina general"] } });
    abrir("Área de servicio");
    expect(screen.getByRole("checkbox", { name: "Enfermería" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Salud oral" }));
    expect(h.onAreas).toHaveBeenLastCalledWith(["Medicina general"]);
  });

  it("área: marcar la que falta equivale a no filtrar", () => {
    const [ultima, ...resto] = [...RESPUESTA.opciones.areas].reverse();
    const h = renderizar({ filtros: { ...FILTROS_VACIOS, areas: resto } });
    abrir("Área de servicio");
    fireEvent.click(screen.getByRole("checkbox", { name: ultima }));
    expect(h.onAreas).toHaveBeenLastCalledWith([]);
  });

  it("servicio: las opciones son las de las áreas elegidas", () => {
    renderizar({ filtros: { ...FILTROS_VACIOS, areas: ["Salud oral"] } });
    expect(nombres(abrir("Servicio"))).toEqual(["152 · ODONTOLOGIA"]);
  });

  it("servicio: sin áreas muestra todos; Quitar todos y marcar uno filtra por su código", () => {
    const h = renderizar();
    expect(abrir("Servicio")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Quitar todos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "152 · ODONTOLOGIA" }));
    expect(h.onServicios).toHaveBeenLastCalledWith(["152"]);
  });

  it("profesional: casillas con nombre y cédula; Quitar todos y marcar uno filtra por su documento", () => {
    const h = renderizar();
    expect(abrir("Profesional")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Quitar todos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "PROFESIONAL DOS · 2077" }));
    expect(h.onProfesionales).toHaveBeenLastCalledWith(["2077"]);
  });

  it("chips: periodo fijo y un chip con × por cada valor elegido", () => {
    const h = renderizar({
      filtros: { ...FILTROS_VACIOS, areas: ["Medicina general", "Salud oral"], servicios: ["11"], profesionales: ["1053"] },
    });
    const chips = screen.getByRole("list", { name: "Filtros activos" });
    expect(within(chips).getByText("Octubre 2026")).toBeInTheDocument();
    expect(within(chips).getByText("Medicina general")).toBeInTheDocument();
    expect(within(chips).getByText("Salud oral")).toBeInTheDocument();
    expect(within(chips).getByText("11 · CONSULTA MEDICINA GENERAL")).toBeInTheDocument();
    expect(within(chips).getByText("PROFESIONAL UNO")).toBeInTheDocument();
    expect(within(chips).getAllByRole("button", { name: /^Quitar/ })).toHaveLength(4);

    fireEvent.click(within(chips).getByRole("button", { name: "Quitar Salud oral" }));
    expect(h.onAreas).toHaveBeenCalledWith(["Medicina general"]);
    fireEvent.click(within(chips).getByRole("button", { name: "Quitar 11 · CONSULTA MEDICINA GENERAL" }));
    expect(h.onServicios).toHaveBeenCalledWith([]);
    fireEvent.click(within(chips).getByRole("button", { name: "Quitar PROFESIONAL UNO" }));
    expect(h.onProfesionales).toHaveBeenCalledWith([]);
  });

  describe("chips con muchos filtros", () => {
    const muchos = {
      ...FILTROS_VACIOS,
      areas: ["Medicina general", "Salud oral", "Enfermería"],
      servicios: ["11", "12"],
      profesionales: ["1053"],
    };

    it("más de 5 valores: resume cada filtro en un chip y ofrece ver el detalle", () => {
      renderizar({ filtros: muchos });
      const chips = screen.getByRole("list", { name: "Filtros activos" });
      expect(within(chips).getByText("3 áreas")).toBeInTheDocument();
      expect(within(chips).getByText("2 servicios")).toBeInTheDocument();
      expect(within(chips).queryByText("Salud oral")).not.toBeInTheDocument();
      // Un filtro con un solo valor no se resume
      expect(within(chips).getByText("PROFESIONAL UNO")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Ver detalle (6)" })).toHaveAttribute("aria-expanded", "false");
    });

    it("la × del resumen quita todo ese filtro", () => {
      const h = renderizar({ filtros: muchos });
      fireEvent.click(screen.getByRole("button", { name: "Quitar 3 áreas" }));
      expect(h.onAreas).toHaveBeenCalledWith([]);
    });

    it("Ver detalle despliega los chips individuales y Ocultar detalle los vuelve a resumir", () => {
      renderizar({ filtros: muchos });
      fireEvent.click(screen.getByRole("button", { name: "Ver detalle (6)" }));
      const chips = screen.getByRole("list", { name: "Filtros activos" });
      expect(within(chips).getByText("Salud oral")).toBeInTheDocument();
      expect(within(chips).queryByText("3 áreas")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Ocultar detalle" }));
      expect(within(chips).getByText("3 áreas")).toBeInTheDocument();
    });

    it("con 5 valores o menos no hay resumen ni botón de detalle", () => {
      renderizar({ filtros: { ...FILTROS_VACIOS, areas: ["Medicina general", "Salud oral"] } });
      expect(screen.queryByRole("button", { name: /Ver detalle/ })).not.toBeInTheDocument();
    });
  });

  it("Limpiar filtros", () => {
    const h = renderizar({ filtros: { ...FILTROS_VACIOS, areas: ["Salud oral"] } });
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(h.onLimpiar).toHaveBeenCalled();
  });

  it("profesional: el chip ofrece Ver ficha sin abrirla al elegirlo", () => {
    const documento = RESPUESTA.opciones.profesionales[0].documento;
    const onVerFicha = jest.fn();
    renderizar({ filtros: { ...FILTROS_VACIOS, profesionales: [documento] }, onVerFicha });
    expect(onVerFicha).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /ver ficha/i }));
    expect(onVerFicha).toHaveBeenCalledWith(documento);
  });

  it("sin profesional filtrado no hay botón Ver ficha", () => {
    renderizar({ onVerFicha: jest.fn() });
    expect(screen.queryByRole("button", { name: /ver ficha/i })).not.toBeInTheDocument();
  });
});
