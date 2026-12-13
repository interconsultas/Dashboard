/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { PropsGrafico } from "@/components/productividad/Grafico";

const mockGraficos: Record<string, PropsGrafico> = {};
jest.mock("@/components/productividad/Grafico", () => ({
  Grafico: (props: PropsGrafico) => {
    mockGraficos[props.etiqueta] = props;
    return <div role="img" aria-label={props.etiqueta} />;
  },
}));

import { SimuladorDondeActuar } from "@/components/inteligencia/SimuladorDondeActuar";
import { SimuladorObjetivos } from "@/components/inteligencia/SimuladorObjetivos";
import { SimuladorPalancas } from "@/components/inteligencia/SimuladorPalancas";
import { SimuladorPlan } from "@/components/inteligencia/SimuladorPlan";
import { planAtender, planInasistencia, type TasaMes } from "@/lib/inteligencia/objetivos";
import type { DondeActuar } from "@/lib/inteligencia/dondeActuar";
import { SimuladorResultados } from "@/components/inteligencia/SimuladorResultados";
import { limitesPalancas, palancasBase, resultadoBase, simular, type Palancas } from "@/lib/inteligencia/simulador";

const BASE = { ofertadas: 1000, disponibles: 100, asignadas: 900, inasistidas: 180, profesionales: 10, meta: 0.1 };
const REAL = palancasBase(BASE);

function renderPalancas(palancas: Palancas = REAL, extra: { referencia?: Palancas; guia?: string | null; abierto?: boolean } = {}) {
  const props = { onCambiar: jest.fn(), onRestablecer: jest.fn(), onAlternar: jest.fn() };
  render(
    <SimuladorPalancas
      palancas={palancas}
      real={REAL}
      referencia={extra.referencia ?? REAL}
      limites={limitesPalancas(BASE)}
      profesionalesBase={10}
      meta={0.1}
      abierto={extra.abierto ?? true}
      guia={extra.guia ?? null}
      {...props}
    />
  );
  return props;
}

describe("SimuladorPalancas", () => {
  it("es un panel desplegable «Ajustar el escenario»", () => {
    const { onAlternar } = renderPalancas(REAL, { abierto: false });
    const boton = screen.getByRole("button", { name: /Ajustar el escenario/ });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    fireEvent.click(boton);
    expect(onAlternar).toHaveBeenCalled();
  });

  it("abierto, anuncia la guía del objetivo", () => {
    renderPalancas(REAL, { guia: "Con estos ajustes aún faltan 37 inasistencias por evitar para la meta." });
    expect(screen.getByRole("button", { name: /Ajustar el escenario/ })).toHaveAttribute("aria-expanded", "true");
    const guia = screen.getByText("Con estos ajustes aún faltan 37 inasistencias por evitar para la meta.");
    expect(guia).toHaveAttribute("aria-live", "polite");
  });

  it("cada palanca tiene un deslizador y un campo numérico con nombre accesible", () => {
    renderPalancas();
    for (const nombre of ["Δ profesionales", "Δ oferta por profesional", "% disponibilidad objetivo", "% inasistencia objetivo"]) {
      expect(screen.getByRole("slider", { name: nombre })).toBeInTheDocument();
      expect(screen.getByRole("spinbutton", { name: `${nombre} (valor)` })).toBeInTheDocument();
    }
    const prof = screen.getByRole("slider", { name: "Δ profesionales" });
    expect(prof).toHaveAttribute("min", "-9");
    expect(prof).toHaveAttribute("max", "5");
  });

  it("muestra el valor real de cada palanca", () => {
    renderPalancas();
    expect(screen.getByText("Real: 10 profesionales")).toBeInTheDocument();
    expect(screen.getByText("Real: 20,0 %")).toBeInTheDocument();
    expect(screen.getByText("Real: 10,0 %")).toBeInTheDocument();
  });

  it("no repite debajo el valor que ya muestra el campo; con profesionales movidos dice el total", () => {
    renderPalancas({ ...REAL, deltaProfesionales: 3, deltaOferta: 0.11 });
    expect(screen.queryByText(/\+3 \(13 en total\)/)).not.toBeInTheDocument();
    expect(screen.queryByText("+11 %")).not.toBeInTheDocument();
    expect(screen.getByText("Real: 10 profesionales · escenario: 13")).toBeInTheDocument();
  });

  it("marca el valor del plan en las palancas que el plan mueve", () => {
    const plan = { ...REAL, pctInasistencia: 0.099 };
    renderPalancas(plan, { referencia: plan });
    expect(screen.getByText("Real: 20,0 % · plan: 9,9 %")).toBeInTheDocument();
    expect(screen.getAllByTitle("Valor del plan")).toHaveLength(1);
  });

  it("el deslizador y el campo cambian la palanca (porcentajes en fracción)", () => {
    const { onCambiar } = renderPalancas();
    fireEvent.change(screen.getByRole("slider", { name: "Δ profesionales" }), { target: { value: "3" } });
    expect(onCambiar).toHaveBeenLastCalledWith("deltaProfesionales", 3);
    fireEvent.change(screen.getByRole("spinbutton", { name: "% inasistencia objetivo (valor)" }), { target: { value: "12.5" } });
    expect(onCambiar).toHaveBeenLastCalledWith("pctInasistencia", 0.125);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Δ oferta por profesional (valor)" }), { target: { value: "" } });
    expect(onCambiar).toHaveBeenCalledTimes(2);
  });

  it("Restablecer por palanca solo se activa si se apartó del plan; Restablecer todo; sin «Llevar a la meta»", () => {
    const plan = { ...REAL, pctInasistencia: 0.099 };
    const { onRestablecer } = renderPalancas({ ...plan, deltaProfesionales: 2 }, { referencia: plan });
    expect(screen.getByRole("button", { name: "Restablecer % inasistencia objetivo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Restablecer Δ profesionales" }));
    expect(onRestablecer).toHaveBeenLastCalledWith("deltaProfesionales");
    fireEvent.click(screen.getByRole("button", { name: "Restablecer todo" }));
    expect(onRestablecer).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("button", { name: /Llevar a la meta/ })).not.toBeInTheDocument();
  });

  it("sin cambios, Restablecer todo está inactivo", () => {
    renderPalancas();
    expect(screen.getByRole("button", { name: "Restablecer todo" })).toBeDisabled();
  });
});

describe("SimuladorResultados", () => {
  const base = resultadoBase(BASE);
  const escenario = simular(BASE, { ...REAL, deltaProfesionales: 5, pctInasistencia: 0.1 });

  beforeEach(() => {
    for (const k of Object.keys(mockGraficos)) delete mockGraficos[k];
  });

  function renderResultados() {
    return render(<SimuladorResultados base={base} escenario={escenario} resumen="Resumen del escenario." />);
  }

  it("cada tarjeta muestra base → escenario y la diferencia con su sentido", () => {
    renderResultados();
    const atendidas = screen.getByRole("group", { name: "Confirmadas" });
    expect(within(atendidas).getByText("720")).toBeInTheDocument();
    expect(within(atendidas).getByText("1.215")).toBeInTheDocument();
    expect(within(atendidas).getByText(/▲ 495/)).toHaveAttribute("data-sentido", "bueno");
    expect(within(atendidas).getByText("(mejora)")).toBeInTheDocument();

    const inasistidas = screen.getByRole("group", { name: "Inasistidas" });
    expect(within(inasistidas).getByText(/▼ 45/)).toHaveAttribute("data-sentido", "bueno");

    const disponibles = screen.getByRole("group", { name: "Disponibles" });
    expect(within(disponibles).getByText(/▲ 50/)).toHaveAttribute("data-sentido", "malo");
    expect(within(disponibles).getByText("(empeora)")).toBeInTheDocument();
  });

  it("muestra el estado frente a la meta con ícono y texto", () => {
    const enMeta = simular(BASE, { ...REAL, deltaProfesionales: 5, pctInasistencia: 0.099 });
    render(<SimuladorResultados base={base} escenario={enMeta} resumen="Resumen del escenario." />);
    const meta = screen.getByRole("group", { name: "Meta de inasistencia" });
    expect(within(meta).getByText("✕ Fuera de la meta")).toBeInTheDocument();
    expect(within(meta).getByText("✓ En la meta")).toBeInTheDocument();
    expect(within(meta).getByText(/91 inasistencias por evitar/)).toBeInTheDocument();
  });

  it("muestra los profesionales equivalentes perdidos", () => {
    renderResultados();
    const perdidas = screen.getByRole("group", { name: "Citas perdidas" });
    expect(within(perdidas).getByText(/2,8 → 2,\d profesionales equivalentes/)).toBeInTheDocument();
  });

  it("grafica Actual vs Escenario y muestra el resumen", () => {
    renderResultados();
    const g = mockGraficos["Actual vs escenario en el periodo"];
    expect(g).toBeDefined();
    expect((g.opcion as any).series).toHaveLength(2);
    expect(screen.getByText("Resumen del escenario.")).toBeInTheDocument();
  });

  it("con un objetivo el resumen va en el plan: sin resumen no hay párrafo de estado", () => {
    render(<SimuladorResultados base={base} escenario={escenario} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

/* ── Simulador por objetivos ── */

const FIGURAS = {
  inasistencia: "Hoy 20,0 % · meta 10 %",
  disponibilidad: "Hoy 10,0 % sin asignar · mejor mes 6,0 %",
  atender: "Hoy 720 confirmadas",
};

describe("SimuladorObjetivos", () => {
  function renderObjetivos(objetivo: "inasistencia" | "disponibilidad" | "atender" | null = null) {
    const props = { onElegir: jest.fn(), onCitas: jest.fn() };
    render(<SimuladorObjetivos objetivo={objetivo} etiquetaPeriodo="Noviembre 2026" figuras={FIGURAS} citas={40} {...props} />);
    return props;
  }

  it("sin objetivo pregunta qué quiere lograr en el periodo", () => {
    renderObjetivos();
    expect(screen.getByRole("heading", { name: "¿Qué quiere lograr en Noviembre 2026?" })).toBeInTheDocument();
    const grupo = screen.getByRole("radiogroup");
    expect(within(grupo).getAllByRole("radio")).toHaveLength(3);
    expect(within(grupo).getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("cada tarjeta muestra su cifra de hoy y al elegirla avisa el objetivo", () => {
    const { onElegir } = renderObjetivos();
    const tarjeta = screen.getByRole("radio", { name: /Llevar la inasistencia a la meta/ });
    expect(tarjeta).toHaveTextContent("Hoy 20,0 % · meta 10 %");
    fireEvent.click(tarjeta);
    expect(onElegir).toHaveBeenCalledWith("inasistencia");
  });

  it("marca el elegido (aria-checked) y se recorre con las flechas", () => {
    const { onElegir } = renderObjetivos("disponibilidad");
    const elegido = screen.getByRole("radio", { name: /Aprovechar la agenda disponible/ });
    expect(elegido).toHaveAttribute("aria-checked", "true");
    expect(elegido).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: /Llevar la inasistencia/ })).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(elegido, { key: "ArrowRight" });
    expect(onElegir).toHaveBeenLastCalledWith("atender");
    fireEvent.keyDown(elegido, { key: "ArrowLeft" });
    expect(onElegir).toHaveBeenLastCalledWith("inasistencia");
  });

  it("atender lleva el campo de N citas", () => {
    const { onCitas } = renderObjetivos("atender");
    const campo = screen.getByRole("spinbutton", { name: "Citas confirmadas más" });
    expect(campo).toHaveValue(40);
    fireEvent.change(campo, { target: { value: "120" } });
    expect(onCitas).toHaveBeenLastCalledWith(120);
    fireEvent.change(campo, { target: { value: "0" } });
    expect(onCitas).toHaveBeenCalledTimes(1);
  });
});

const HISTORIAL: TasaMes[] = [
  { clave: "202608", etiqueta: "Ago 2026", inasistencia: 0.15, disponibilidad: 0.08 },
  { clave: "202609", etiqueta: "Sep 2026", inasistencia: 0.09, disponibilidad: 0.06 },
];

describe("SimuladorPlan", () => {
  const actual = resultadoBase(BASE);

  it("muestra el realismo, los pasos numerados con su ganancia y la implicación", () => {
    const plan = planAtender(BASE, HISTORIAL, 100);
    render(<SimuladorPlan plan={plan} actual={actual} escenario={plan.escenario} personalizado={false} corte={null} onVolver={jest.fn()} />);
    expect(screen.getByRole("heading", { name: "Plan sugerido" })).toBeInTheDocument();
    expect(screen.getByText("Realista: ya lo logró en Sep 2026")).toHaveAttribute("data-tono", "bien");
    const pasos = within(screen.getByRole("list", { name: "Pasos del plan" })).getAllByRole("listitem");
    expect(pasos).toHaveLength(2);
    expect(pasos[0]).toHaveTextContent("1");
    expect(pasos[0]).toHaveTextContent("Bajar la inasistencia de 20,0 % a 9,9 %");
    expect(within(pasos[0]).getByText("+91 citas confirmadas")).toHaveClass("text-bien");
    expect(screen.getByText(/\+127 citas confirmadas en el periodo — equivale a la agenda de ~1,3 profesionales promedio/)).toBeInTheDocument();
    expect(screen.queryByText("Escenario personalizado")).not.toBeInTheDocument();
  });

  it("con el mes en curso aclara que la agenda es acumulada", () => {
    const plan = planInasistencia(BASE, HISTORIAL);
    render(<SimuladorPlan plan={plan} actual={actual} escenario={plan.escenario} personalizado={false} corte="acumulado al 15 nov" onVolver={jest.fn()} />);
    expect(screen.getByText(/\(agenda acumulada al 15 nov, no de un mes completo\)/)).toBeInTheDocument();
  });

  it("si ya cumple lo dice sin pasos", () => {
    const b = { ...BASE, inasistidas: 45 };
    const plan = planInasistencia(b, HISTORIAL);
    render(<SimuladorPlan plan={plan} actual={resultadoBase(b)} escenario={plan.escenario} personalizado={false} corte={null} onVolver={jest.fn()} />);
    expect(screen.getByText(/Ya cumple la meta/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Pasos del plan" })).not.toBeInTheDocument();
  });

  it("si no es alcanzable dice hasta dónde se llega", () => {
    const plan = planAtender(BASE, HISTORIAL, 1000);
    render(<SimuladorPlan plan={plan} actual={actual} escenario={plan.escenario} personalizado={false} corte={null} onVolver={jest.fn()} />);
    expect(screen.getByText(/Con el máximo de profesionales se llega a \+550 citas confirmadas, no a \+1.000/)).toBeInTheDocument();
    expect(screen.getByText(/Sin precedente/)).toHaveAttribute("data-tono", "critico");
  });

  it("escenario personalizado: chip y volver al plan sugerido", () => {
    const plan = planInasistencia(BASE, HISTORIAL);
    const onVolver = jest.fn();
    const propio = simular(BASE, { ...REAL, pctInasistencia: 0.14 });
    render(<SimuladorPlan plan={plan} actual={actual} escenario={propio} personalizado corte={null} onVolver={onVolver} />);
    expect(screen.getByText("Escenario personalizado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver al plan sugerido" }));
    expect(onVolver).toHaveBeenCalled();
    // La implicación sigue al escenario que se ve
    expect(screen.getByText(/\+54 citas confirmadas en el periodo/)).toBeInTheDocument();
  });
});

describe("SimuladorDondeActuar", () => {
  const DONDE: DondeActuar = {
    nivel: "areas",
    grupos: [
      { id: "Medicina general", nombre: "Medicina general", citas: 51, aporta: 0.554, detalle: "15,6 % de inasistencia", enlace: "/dashboard/productividad?area=Medicina+general" },
      { id: "Salud oral", nombre: "Salud oral", citas: 41, aporta: 0.446, detalle: "30,0 % de inasistencia", enlace: "/dashboard/productividad?area=Salud+oral" },
    ],
    profesionales: [
      { id: "1003", nombre: "CARLA", citas: 26, aporta: 0.553, detalle: "22,5 % de inasistencia", enlace: "/dashboard/productividad?ficha=1003" },
    ],
  };

  it("lista dónde actuar con su aporte y enlaces a Productividad", () => {
    render(<SimuladorDondeActuar donde={DONDE} objetivo="inasistencia" />);
    expect(screen.getByRole("heading", { name: "Dónde actuar" })).toBeInTheDocument();
    const areas = within(screen.getByRole("list", { name: "Áreas" })).getAllByRole("listitem");
    expect(areas).toHaveLength(2);
    expect(areas[0]).toHaveTextContent("Medicina general");
    expect(areas[0]).toHaveTextContent("51 inasistencias sobre la meta");
    expect(areas[0]).toHaveTextContent("aporta 55 %");
    expect(within(areas[0]).getByRole("link", { name: "Ver Medicina general en Productividad" })).toHaveAttribute(
      "href",
      "/dashboard/productividad?area=Medicina+general"
    );
    const profesionales = within(screen.getByRole("list", { name: "Profesionales" })).getAllByRole("listitem");
    expect(within(profesionales[0]).getByRole("link", { name: "Ver CARLA en Productividad" })).toHaveAttribute(
      "href",
      "/dashboard/productividad?ficha=1003"
    );
  });

  it("disponibilidad habla de citas sin asignar", () => {
    render(<SimuladorDondeActuar donde={{ ...DONDE, nivel: "servicios" }} objetivo="disponibilidad" />);
    expect(screen.getByRole("list", { name: "Servicios" })).toHaveTextContent("51 citas sin asignar");
  });

  it("sin filas muestra un estado vacío", () => {
    render(<SimuladorDondeActuar donde={{ nivel: "profesionales", grupos: [], profesionales: [] }} objetivo="inasistencia" />);
    expect(screen.getByRole("status")).toHaveTextContent("Nada por encima del objetivo con este filtro");
  });
});
