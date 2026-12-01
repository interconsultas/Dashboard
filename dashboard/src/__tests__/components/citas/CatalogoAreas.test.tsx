/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

import { CatalogoAreas } from "@/components/citas/CatalogoAreas";

const AREAS = [
  { nombre: "Medicina general", orden: 1, protegida: false, servicios: 36, color: "#2A5299" },
  { nombre: "Salud oral", orden: 2, protegida: false, servicios: 0, color: "#7DB33F" },
  { nombre: "Sin clasificar", orden: 999, protegida: true, servicios: 2, color: null },
];
const mutate = jest.fn();
const mockFetch = jest.fn();

function renderizar({ editable = true, respuesta = { ok: true, json: async () => ({}) } } = {}) {
  mockUseSWR.mockReturnValue({ data: { areas: AREAS }, error: undefined, isLoading: false, mutate });
  mockFetch.mockResolvedValue(respuesta);
  const onCambio = jest.fn();
  render(<CatalogoAreas editable={editable} onCambio={onCambio} />);
  return { onCambio };
}
const fila = (nombre: string) => screen.getByText(nombre, { selector: "[data-area]" }).closest("li")!;
const llamada = () => mockFetch.mock.calls[0] as [string, RequestInit];

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("CatalogoAreas", () => {
  it("lista las áreas en orden con su cantidad de servicios; la protegida se marca", () => {
    renderizar();
    expect(screen.getAllByRole("listitem").map((li) => li.querySelector("[data-area]")!.textContent)).toEqual([
      "Medicina general",
      "Salud oral",
      "Sin clasificar",
    ]);
    expect(within(fila("Medicina general")).getByText("36 servicios")).toBeInTheDocument();
    expect(within(fila("Sin clasificar")).getByText("Protegida")).toBeInTheDocument();
    expect(within(fila("Sin clasificar")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("agregar crea el área y avisa el cambio", async () => {
    const { onCambio } = renderizar();
    fireEvent.change(screen.getByLabelText("Nueva área"), { target: { value: "Salud mental" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar área" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    const [url, init] = llamada();
    expect(url).toBe("/api/admin/citas/areas/catalogo");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ nombre: "Salud mental" });
    expect(mutate).toHaveBeenCalled();
  });

  it("renombrar edita el nombre en su lugar y lo guarda", async () => {
    const { onCambio } = renderizar();
    fireEvent.click(within(fila("Salud oral")).getByRole("button", { name: "Renombrar" }));
    fireEvent.change(screen.getByLabelText("Nuevo nombre de Salud oral"), { target: { value: "Odontología" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    const [, init] = llamada();
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ nombre: "Salud oral", nuevoNombre: "Odontología" });
  });

  it("subir cambia el orden de las áreas editables", async () => {
    renderizar();
    fireEvent.click(within(fila("Salud oral")).getByRole("button", { name: "Subir" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const [, init] = llamada();
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ orden: ["Salud oral", "Medicina general"] });
    // La primera no sube y la última editable no baja
    expect(within(fila("Medicina general")).getByRole("button", { name: "Subir" })).toBeDisabled();
    expect(within(fila("Salud oral")).getByRole("button", { name: "Bajar" })).toBeDisabled();
  });

  it("eliminar pide confirmación y solo se permite sin servicios", async () => {
    const { onCambio } = renderizar();
    const eliminarMg = within(fila("Medicina general")).getByRole("button", { name: "Eliminar" });
    expect(eliminarMg).toBeDisabled();
    expect(eliminarMg).toHaveAttribute("title", expect.stringMatching(/36 servicios/));

    fireEvent.click(within(fila("Salud oral")).getByRole("button", { name: "Eliminar" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar área" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    const [url, init] = llamada();
    expect(url).toBe("/api/admin/citas/areas/catalogo?nombre=Salud%20oral");
    expect(init.method).toBe("DELETE");
  });

  it("color: la paleta marca el actual, deshabilita los de otras áreas y guarda el elegido", async () => {
    const { onCambio } = renderizar();
    fireEvent.click(within(fila("Salud oral")).getByRole("button", { name: "Color de Salud oral: Verde" }));
    const paleta = screen.getByRole("group", { name: "Colores para Salud oral" });
    expect(within(paleta).getAllByRole("button")).toHaveLength(12);
    expect(within(paleta).getByRole("button", { name: "Verde" })).toHaveAttribute("aria-pressed", "true");
    const azul = within(paleta).getByRole("button", { name: "Azul" });
    expect(azul).toBeDisabled();
    expect(azul).toHaveAttribute("title", "Lo usa Medicina general");
    fireEvent.click(within(paleta).getByRole("button", { name: "Lavanda" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    const [, init] = llamada();
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ nombre: "Salud oral", color: "#8090FD" });
  });

  it("color: la protegida va en gris y sin selector", () => {
    renderizar();
    expect(within(fila("Sin clasificar")).queryByRole("button", { name: /Color de/ })).not.toBeInTheDocument();
  });

  it("muestra el error de la API", async () => {
    renderizar({ respuesta: { ok: false, json: async () => ({ error: "Ya existe el área «Salud oral»" }) } });
    fireEvent.change(screen.getByLabelText("Nueva área"), { target: { value: "salud oral" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar área" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe el área «Salud oral»");
  });

  it("en solo consulta no ofrece acciones", () => {
    renderizar({ editable: false });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nueva área")).not.toBeInTheDocument();
  });
});
