/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

import { MetaInasistencia } from "@/components/metas/MetaInasistencia";

const mutate = jest.fn();
const mockFetch = jest.fn();
const METAS = [{ anio: 2026, valor: 0.1 }];

function renderizar(anio: number, editable = true, respuesta: { ok: boolean; json: () => Promise<unknown> } = { ok: true, json: async () => ({}) }) {
  mockUseSWR.mockReturnValue({ data: { inasistencia: METAS }, error: undefined, isLoading: false, mutate });
  mockFetch.mockResolvedValue(respuesta);
  render(<MetaInasistencia anio={anio} editable={editable} />);
}
const campo = () => screen.getByLabelText(/Meta de inasistencia/) as HTMLInputElement;

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("MetaInasistencia", () => {
  it("muestra la meta propia del año en porcentaje", () => {
    renderizar(2026);
    expect(campo()).toHaveValue(10);
    expect(screen.queryByText(/Usa la meta de/)).not.toBeInTheDocument();
  });

  it("un año sin meta propia muestra la heredada y lo avisa", () => {
    renderizar(2027);
    expect(campo()).toHaveValue(10);
    expect(screen.getByText("Usa la meta de 2026 hasta que guarde una para 2027.")).toBeInTheDocument();
  });

  it("sin ninguna meta anterior avisa que usa el 10 % por defecto", () => {
    renderizar(2025);
    expect(screen.getByText("Usa el valor por defecto (10 %) hasta que guarde una para 2025.")).toBeInTheDocument();
  });

  it("guarda la meta del año como fracción", async () => {
    renderizar(2027);
    fireEvent.change(campo(), { target: { value: "8.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar meta" }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/metas/indicadores");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ anio: 2027, valor: 0.085 });
    expect(await screen.findByRole("status")).toHaveTextContent("Meta de 2027 guardada: 8,5 %");
  });

  it("no guarda un valor fuera de rango", () => {
    renderizar(2026);
    fireEvent.change(campo(), { target: { value: "0" } });
    expect(screen.getByRole("button", { name: "Guardar meta" })).toBeDisabled();
  });

  it("muestra el error de la API", async () => {
    renderizar(2026, true, { ok: false, json: async () => ({ error: "La meta debe estar entre 0 % y 100 %" }) });
    fireEvent.change(campo(), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar meta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La meta debe estar entre 0 % y 100 %");
  });

  it("en solo consulta muestra la meta sin poder editarla", () => {
    renderizar(2026, false);
    expect(campo()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar meta" })).not.toBeInTheDocument();
  });
});
