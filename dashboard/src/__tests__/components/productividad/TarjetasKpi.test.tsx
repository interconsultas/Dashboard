/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("@/components/productividad/Grafico", () => ({
  Grafico: ({ etiqueta }: { etiqueta: string }) => <div role="img" aria-label={etiqueta} />,
}));

import { TarjetasKpi } from "@/components/productividad/TarjetasKpi";
import { indicadores } from "@/lib/productividad/metricas";
import { RESPUESTA, RESPUESTA_PARCIAL, met } from "@/test-utils/productividad-fixtures";

function tile(nombre: string) {
  return screen.getByRole("group", { name: nombre });
}

describe("TarjetasKpi", () => {
  beforeEach(() => {
    render(<TarjetasKpi kpis={RESPUESTA.kpis} profesionales={RESPUESTA.profesionales} etiquetaAnterior="Sep" meta={0.1} />);
  });

  it("muestra los seis indicadores con el número como valor principal", () => {
    expect(screen.getAllByRole("group")).toHaveLength(6);
    expect(within(tile("Citas ofertadas")).getByText("280")).toBeInTheDocument();
    expect(within(tile("Citas asignadas")).getByText("250")).toBeInTheDocument();
    expect(within(tile("Citas inasistidas")).getByText("53")).toBeInTheDocument();
    expect(within(tile("Citas disponibles")).getByText("30")).toBeInTheDocument();
    expect(within(tile("Citas perdidas")).getByText("83")).toBeInTheDocument();
    expect(within(tile("Profesionales con agenda")).getByText("12")).toBeInTheDocument();
  });

  it.each([
    ["Citas ofertadas", "Total de citas ofertadas en el informe de Agenda Web: la capacidad de la agenda."],
    ["Citas asignadas", "Citas ofertadas que se asignaron a un paciente. % de lo ofertado = asignadas ÷ ofertadas."],
    ["Citas inasistidas", "Citas asignadas a las que el paciente no asistió. % inasistencia = inasistidas ÷ asignadas; la meta es menos del 10 %."],
    ["Citas disponibles", "Citas ofertadas que no se asignaron. % de lo ofertado = disponibles ÷ ofertadas."],
    ["Citas perdidas", "Citas perdidas = inasistidas + disponibles."],
    ["Profesionales con agenda", "Profesionales con citas en el periodo. En meta: 50 o más citas asignadas e inasistencia menor al 10 %."],
  ])("el ícono de %s explica cómo se calcula", (nombre, formula) => {
    const icono = within(tile(nombre)).getByRole("button", { name: `Cómo se calcula: ${nombre}` });
    expect(icono).toHaveAccessibleDescription(formula);
    expect(within(tile(nombre)).getByRole("tooltip")).toHaveTextContent(formula);
  });

  it("asignadas muestra la proporción de lo ofertado", () => {
    expect(within(tile("Citas asignadas")).getByText(/89,3 % de lo ofertado/)).toBeInTheDocument();
  });

  it("inasistidas: porcentaje de inasistencia, insignia de meta y variación en puntos", () => {
    const t = tile("Citas inasistidas");
    expect(t.querySelector("[data-fila='detalle']")).toHaveTextContent("21,2 % inasistencia");
    // El porcentaje es la insignia de meta: ícono y texto accesible, no solo color
    expect(within(t).getByText(/Sobre la meta del 10 %/).closest("[data-tono]")).toHaveAttribute("data-tono", "atencion");
    // Nada junto al valor: la insignia no compite por ancho con el número
    expect(t.querySelector("[data-fila='valor'] [data-tono]")).not.toBeInTheDocument();
    expect(within(t).getByText("▼ 1 pp")).toBeInTheDocument();
    expect(within(t).getByText("vs Sep")).toBeInTheDocument();
  });

  it("disponibles: porcentaje de lo ofertado y variación en puntos", () => {
    const t = tile("Citas disponibles");
    expect(within(t).getByText("10,7 % de lo ofertado")).toBeInTheDocument();
    expect(within(t).getByText(/ pp$/)).toBeInTheDocument();
  });

  it("perdidas explica su composición", () => {
    expect(within(tile("Citas perdidas")).getByText("Inasistidas + disponibles")).toBeInTheDocument();
  });

  it("ofertadas: detalle de capacidad y variación relativa", () => {
    expect(within(tile("Citas ofertadas")).getByText("Capacidad de la agenda")).toBeInTheDocument();
    expect(within(tile("Citas ofertadas")).getByText("▲ 154,5 %")).toBeInTheDocument();
  });

  it("profesionales: destacados con meta", () => {
    expect(within(tile("Profesionales con agenda")).getByText(/3 en meta \(< 10 %\)/)).toBeInTheDocument();
  });

  it("todas las tarjetas con variación tienen detalle: el comparativo queda en la misma fila", () => {
    for (const t of screen.getAllByRole("group")) {
      const variacion = t.querySelector("[data-fila='variacion']")!;
      if (variacion.textContent) expect(t.querySelector("[data-fila='detalle']")!.textContent).not.toBe("");
    }
  });

  it("todas las tarjetas tienen las mismas filas: valor, detalle y variación", () => {
    for (const t of screen.getAllByRole("group")) {
      expect(t.querySelector("[data-fila='valor']")).toBeInTheDocument();
      expect(t.querySelector("[data-fila='detalle']")).toBeInTheDocument();
      expect(t.querySelector("[data-fila='variacion']")).toBeInTheDocument();
    }
  });

  it("las cinco métricas llevan sparkline", () => {
    expect(screen.getAllByRole("img")).toHaveLength(5);
  });
});

describe("TarjetasKpi — mes en curso", () => {
  beforeEach(() => {
    render(<TarjetasKpi kpis={RESPUESTA_PARCIAL.kpis} profesionales={RESPUESTA.profesionales} etiquetaAnterior="Sep" meta={0.1} />);
  });

  it.each(["Citas ofertadas", "Citas perdidas"])("%s: sin variación contra el mes anterior, con la nota de mes en curso", (nombre) => {
    const t = tile(nombre);
    expect(within(t).queryByText(/vs Sep/)).not.toBeInTheDocument();
    expect(within(t).queryByText(/[▲▼]/)).not.toBeInTheDocument();
    expect(within(t).getByText(/mes en curso/i)).toBeInTheDocument();
  });

  it.each(["Citas inasistidas", "Citas disponibles"])("%s: conserva la variación en puntos", (nombre) => {
    const t = tile(nombre);
    expect(within(t).getByText(/ pp$/)).toBeInTheDocument();
    expect(within(t).getByText("vs Sep")).toBeInTheDocument();
  });
});

describe("TarjetasKpi — top positivo", () => {
  const prof = (documento: string, asignadas: number, inasistidas: number) => ({
    documento,
    nombre: `PROFESIONAL ${documento}`,
    area_principal: "Medicina general",
    ...indicadores(met(asignadas, asignadas, inasistidas, 0)),
  });
  const profesionales = { con_agenda: 3, destacados: 2, lista: [prof("1", 100, 5), prof("2", 80, 40), prof("3", 60, 3)] };

  it("el texto de destacados filtra el tablero por esos profesionales", () => {
    const onFiltrar = jest.fn();
    render(<TarjetasKpi kpis={RESPUESTA.kpis} profesionales={profesionales} etiquetaAnterior="Sep" meta={0.1} onFiltrarProfesionales={onFiltrar} />);
    fireEvent.click(within(tile("Profesionales con agenda")).getByRole("button", { name: /2 en meta/ }));
    expect(onFiltrar).toHaveBeenCalledWith(["1", "3"]);
  });

  it("sin destacados no hay botón", () => {
    render(
      <TarjetasKpi
        kpis={RESPUESTA.kpis}
        profesionales={{ con_agenda: 1, destacados: 0, lista: [prof("2", 80, 40)] }}
        etiquetaAnterior="Sep" meta={0.1}
        onFiltrarProfesionales={jest.fn()}
      />
    );
    expect(within(tile("Profesionales con agenda")).queryByRole("button", { name: /en meta/ })).not.toBeInTheDocument();
    expect(within(tile("Profesionales con agenda")).getByText(/0 en meta/)).toBeInTheDocument();
  });
});

describe("TarjetasKpi — meta del año", () => {
  it("evalúa la inasistencia y los textos con la meta que recibe", () => {
    // 21,2 % de inasistencia: sobre una meta de 10 %, en meta si la meta es 25 %
    render(<TarjetasKpi kpis={RESPUESTA.kpis} profesionales={RESPUESTA.profesionales} etiquetaAnterior="Sep" meta={0.25} />);
    expect(within(tile("Citas inasistidas")).getByText(/En meta \(menos del 25 %\)/).closest("[data-tono]")).toHaveAttribute("data-tono", "bien");
    expect(within(tile("Profesionales con agenda")).getByText(/en meta \(< 25 %\)/)).toBeInTheDocument();
  });
});

describe("TarjetasKpi — casos borde", () => {
  it("bajo la meta muestra la insignia de cumplimiento; sin anterior no hay variación", () => {
    const actual = indicadores(met(100, 100, 5, 0));
    render(
      <TarjetasKpi
        kpis={{ actual, anterior: null, periodo_anterior: null, parcial: false, serie: [{ clave: "1", etiqueta: "Oct", ...actual }] }}
        profesionales={{ con_agenda: 0, destacados: 0, lista: [] }}
        etiquetaAnterior={null}
        meta={0.1}
      />
    );
    expect(within(tile("Citas inasistidas")).getByText(/En meta/).closest("[data-tono]")).toHaveAttribute("data-tono", "bien");
    expect(screen.queryByText(/vs /)).not.toBeInTheDocument();
  });
});
