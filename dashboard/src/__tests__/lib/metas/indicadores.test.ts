import {
  META_INASISTENCIA_POR_DEFECTO,
  anioDePeriodo,
  metaVigente,
  validarMetaInasistencia,
} from "@/lib/metas/indicadores";

describe("metaVigente", () => {
  const metas = [
    { anio: 2025, valor: 0.12 },
    { anio: 2026, valor: 0.1 },
    { anio: 2028, valor: 0.08 },
  ];

  it("un año con meta propia usa la suya", () => {
    expect(metaVigente(metas, 2026)).toEqual({ valor: 0.1, anio_origen: 2026 });
  });

  it("un año sin meta usa la del año anterior más reciente", () => {
    expect(metaVigente(metas, 2027)).toEqual({ valor: 0.1, anio_origen: 2026 });
  });

  it("sin ninguna meta anterior usa el 10 % por defecto", () => {
    expect(META_INASISTENCIA_POR_DEFECTO).toBe(0.1);
    expect(metaVigente(metas, 2024)).toEqual({ valor: 0.1, anio_origen: null });
    expect(metaVigente([], 2026)).toEqual({ valor: 0.1, anio_origen: null });
  });

  it("no depende del orden de las filas", () => {
    expect(metaVigente([...metas].reverse(), 2029)).toEqual({ valor: 0.08, anio_origen: 2028 });
  });
});

describe("anioDePeriodo", () => {
  it("toma el año de un periodo AAAAMM", () => {
    expect(anioDePeriodo(202610)).toBe(2026);
    expect(anioDePeriodo(202701)).toBe(2027);
  });
});

describe("validarMetaInasistencia", () => {
  it("acepta una fracción entre 0 y 1 con hasta 4 decimales", () => {
    expect(validarMetaInasistencia(0.095)).toEqual({ valor: 0.095 });
  });

  it.each([
    ["cero", 0],
    ["el 100 %", 1],
    ["negativa", -0.1],
    ["texto", "0.1"],
    ["más de 4 decimales", 0.12345],
  ])("rechaza %s", (_caso, v) => {
    expect(validarMetaInasistencia(v)).toHaveProperty("error");
  });
});
