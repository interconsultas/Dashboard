/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockUseSWR = jest.fn();
jest.mock("swr", () => ({ __esModule: true, default: (...args: unknown[]) => mockUseSWR(...args) }));

import AreasServicioPage from "@/app/admin/citas/areas/page";
import { RolProvider } from "@/components/layout/RolContext";
import { PERMISOS_POR_DEFECTO } from "@/lib/acceso";
import type { AreasServicio } from "@/lib/citas/areas";

const DATOS: AreasServicio = {
  areas: ["Medicina general", "Salud oral", "Enfermería", "Sin clasificar"],
  periodo: 202610,
  servicios: [
    {
      codigo_servicio: "62574", nombre_servicio: "ELECTROCARDIOGRAMA", area: "Medicina general",
      area_editada: true, ultimo_periodo: 202610, asignadas: 1470,
    },
    {
      codigo_servicio: "19", nombre_servicio: "CONSULTA ODONTOLOGICA TRATAMIENTO", area: "Salud oral",
      area_editada: false, ultimo_periodo: 202610, asignadas: 3312,
    },
    {
      codigo_servicio: "990", nombre_servicio: "SERVICIO NUEVO", area: "Sin clasificar",
      area_editada: false, ultimo_periodo: 202610, asignadas: 12,
    },
  ],
};

const fila = (nombre: string) => screen.getByText(nombre).closest("tr") as HTMLElement;

const CATALOGO = [
  { nombre: "Medicina general", orden: 1, protegida: false, servicios: 2 },
  { nombre: "Salud oral", orden: 2, protegida: false, servicios: 0 },
  { nombre: "Sin clasificar", orden: 999, protegida: true, servicios: 0 },
];

describe("/admin/citas/areas", () => {
  const mutate = jest.fn();
  const mutateCatalogo = jest.fn();
  const mockFetch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    // La página consulta los servicios y el catálogo de áreas
    mockUseSWR.mockImplementation((clave: string) =>
      clave === "/api/admin/citas/areas/catalogo"
        ? { data: { areas: CATALOGO }, error: undefined, isLoading: false, mutate: mutateCatalogo }
        : { data: DATOS, error: undefined, isLoading: false, mutate }
    );
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ actualizados: 1 }) });
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  it("consulta el catálogo de áreas y enlaza de vuelta a Citas", () => {
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);

    expect(mockUseSWR.mock.calls[0][0]).toBe("/api/admin/citas/areas");
    expect(screen.getByRole("heading", { level: 1, name: "Áreas de servicio" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Ruta" })).getByRole("link", { name: "Citas" })).toHaveAttribute("href", "/admin/citas");
  });

  it("muestra el catálogo de áreas y, tras un cambio, recarga los servicios", async () => {
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);
    expect(screen.getByRole("heading", { name: "Catálogo de áreas" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nueva área"), { target: { value: "Salud mental" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar área" }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
  });

  it("muestra cada servicio con su código, área y asignadas del último mes", () => {
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);

    const ecg = fila("ELECTROCARDIOGRAMA");
    expect(within(ecg).getByText("62574")).toBeInTheDocument();
    expect(within(ecg).getByText("1.470")).toBeInTheDocument();
    expect(within(ecg).getByLabelText("Área de ELECTROCARDIOGRAMA")).toHaveValue("Medicina general");
    // Sin regla de palabras clave: ni «regla» ni «Restablecer»
    expect(screen.queryByText(/regla/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Restablecer/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Oct 2026/)).toBeInTheDocument();
  });

  it("al elegir un área la guarda al instante y lo confirma en la fila, sin botón Guardar", async () => {
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Área de CONSULTA ODONTOLOGICA TRATAMIENTO"), {
      target: { value: "Enfermería" },
    });

    await waitFor(() => expect(mutate).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/admin/citas/areas");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ cambios: [{ codigo_servicio: "19", area: "Enfermería" }] });
    expect(await within(fila("CONSULTA ODONTOLOGICA TRATAMIENTO")).findByText("Guardado en Enfermería")).toBeInTheDocument();
    // El catálogo recarga sus conteos de servicios
    expect(mutateCatalogo).toHaveBeenCalled();
  });

  it("marca como pendientes los servicios en «Sin clasificar»", () => {
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);
    expect(within(fila("SERVICIO NUEVO")).getByText("Pendiente de clasificar")).toBeInTheDocument();
    expect(within(fila("ELECTROCARDIOGRAMA")).queryByText("Pendiente de clasificar")).not.toBeInTheDocument();
  });

  it("si el servidor rechaza el cambio muestra el error y la fila vuelve a su área", async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({ error: "Fila 1 (19): área no válida" }) });
    render(<RolProvider rol="admin"><AreasServicioPage /></RolProvider>);

    const selector = screen.getByLabelText("Área de CONSULTA ODONTOLOGICA TRATAMIENTO");
    fireEvent.change(selector, { target: { value: "Enfermería" } });

    expect(await screen.findByText("Fila 1 (19): área no válida")).toBeInTheDocument();
    expect(selector).toHaveValue("Salud oral");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("con Citas en ver queda en solo consulta: áreas bloqueadas", () => {
    const permisos = { ...PERMISOS_POR_DEFECTO.direccion_medica, citas: "ver" as const };
    render(<RolProvider rol="direccion_medica" permisos={permisos}><AreasServicioPage /></RolProvider>);

    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Área de ELECTROCARDIOGRAMA")).toBeDisabled();
    expect(screen.getByText(/solo consulta/i)).toBeInTheDocument();
  });
});
