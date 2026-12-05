import {
  claveCarga,
  esCargaParcial,
  esClavePeriodo,
  etiquetaCarga,
  etiquetaConCorte,
  etiquetaCorte,
  etiquetaLargaCarga,
} from "@/lib/productividad/periodos";

const mes = { periodo: 202610, fecha_inicial: "2026-10-01", fecha_final: "2026-10-31" };
const enCurso = { periodo: 202612, fecha_inicial: "2026-12-01", fecha_final: "2026-12-12" };

describe("claveCarga", () => {
  it("es el periodo YYYYMM, también para un mes en curso", () => {
    expect(claveCarga(mes)).toBe("202610");
    expect(claveCarga(enCurso)).toBe("202612");
  });
});

describe("esClavePeriodo", () => {
  it.each([
    ["202610", true],
    ["202613", false],
    ["2026-10-01", false],
    ["20261", false],
    ["202610'; DROP TABLE x", false],
  ] as const)("%s → %s", (clave, esperado) => {
    expect(esClavePeriodo(clave)).toBe(esperado);
  });
});

describe("etiquetas", () => {
  it("corta y larga del mes", () => {
    expect(etiquetaCarga(mes)).toBe("Oct 2026");
    expect(etiquetaLargaCarga(mes)).toBe("Octubre 2026");
    expect(etiquetaLargaCarga(enCurso)).toBe("Diciembre 2026");
  });
});

describe("mes en curso (carga parcial)", () => {
  it.each([
    [mes, false],
    [enCurso, true],
    [{ periodo: 202602, fecha_inicial: "2026-02-01", fecha_final: "2026-02-28" }, false],
    [{ periodo: 202802, fecha_inicial: "2028-02-01", fecha_final: "2028-02-28" }, true],
    [{ periodo: 202802, fecha_inicial: "2028-02-01", fecha_final: "2028-02-29" }, false],
  ])("%o → parcial %s", (carga, esperado) => {
    expect(esCargaParcial(carga)).toBe(esperado);
  });

  it("la marca de corte solo existe si el mes está incompleto", () => {
    expect(etiquetaCorte(enCurso)).toBe("acumulado al 12 dic");
    expect(etiquetaCorte({ ...enCurso, fecha_final: "2026-12-05" })).toBe("acumulado al 5 dic");
    expect(etiquetaCorte(mes)).toBeNull();
  });

  it("une la etiqueta del mes y la marca de corte", () => {
    expect(etiquetaConCorte({ etiqueta_larga: "Diciembre 2026", corte: "acumulado al 12 dic" })).toBe(
      "Diciembre 2026 · acumulado al 12 dic"
    );
    expect(etiquetaConCorte({ etiqueta_larga: "Octubre 2026", corte: null })).toBe("Octubre 2026");
  });
});
