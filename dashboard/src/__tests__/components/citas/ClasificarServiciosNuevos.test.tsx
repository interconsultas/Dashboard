/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

import { ClasificarServiciosNuevos } from "@/components/citas/ClasificarServiciosNuevos";

const AREAS = [
  { nombre: "Medicina general", orden: 1, protegida: false, servicios: 36, color: "#2A5299" },
  { nombre: "Salud oral", orden: 2, protegida: false, servicios: 4, color: "#7DB33F" },
  { nombre: "Sin clasificar", orden: 999, protegida: true, servicios: 2, color: null },
];
const SERVICIOS = [
  { codigo: "50110", nombre: "CONSULTA PRIORITARIA" },
  { codigo: "778", nombre: "TOMA DE MUESTRA" },
];
const mutate = jest.fn();
const mockFetch = jest.fn();

function renderizar(respuesta: { ok: boolean; json: () => Promise<unknown> } = { ok: true, json: async () => ({ actualizados: 1 }) }) {
  mockUseSWR.mockReturnValue({ data: { areas: AREAS }, error: undefined, isLoading: false, mutate });
  mockFetch.mockResolvedValue(respuesta);
  render(<ClasificarServiciosNuevos servicios={SERVICIOS} />);
}
const selector = (nombre: string) => screen.getByLabelText(`Área de ${nombre}`) as HTMLSelectElement;
const opciones = (s: HTMLSelectElement) => within(s).getAllByRole("option").map((o) => o.textContent);

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("ClasificarServiciosNuevos", () => {
  it("cada servicio nuevo tiene su selector, pendiente por defecto, con las áreas y la opción de crear una", () => {
    renderizar();
    expect(screen.getByText(/2 servicios nuevos/)).toBeInTheDocument();
    const s = selector("CONSULTA PRIORITARIA");
    expect(s).toHaveValue("");
    expect(opciones(s)).toEqual(["Sin clasificar (pendiente)", "Medicina general", "Salud oral", "＋ Crear área nueva…"]);
    expect(screen.getByRole("button", { name: "Guardar áreas" })).toBeDisabled();
  });

  it("guarda solo los servicios con área elegida y avisa cuántos siguen pendientes", async () => {
    renderizar();
    fireEvent.change(selector("TOMA DE MUESTRA"), { target: { value: "Salud oral" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar áreas" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1 servicio clasificado; 1 sigue en «Sin clasificar».");
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/citas/areas");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ cambios: [{ codigo_servicio: "778", area: "Salud oral" }] });
  });

  it("crear un área nueva desde la carga la crea y la deja elegida para ese servicio", async () => {
    renderizar({ ok: true, json: async () => ({ nombre: "Laboratorio clínico" }) });
    fireEvent.change(selector("TOMA DE MUESTRA"), { target: { value: "__nueva__" } });
    fireEvent.change(screen.getByLabelText("Nombre de la nueva área para TOMA DE MUESTRA"), { target: { value: "Laboratorio clínico" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear área" }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/citas/areas/catalogo");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ nombre: "Laboratorio clínico" });
    await waitFor(() => expect(selector("TOMA DE MUESTRA")).toHaveValue("Laboratorio clínico"));
  });

  it("muestra el error de la API", async () => {
    renderizar({ ok: false, json: async () => ({ error: "Fila 1 (778): área no válida" }) });
    fireEvent.change(selector("TOMA DE MUESTRA"), { target: { value: "Salud oral" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar áreas" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Fila 1 (778): área no válida");
  });
});
