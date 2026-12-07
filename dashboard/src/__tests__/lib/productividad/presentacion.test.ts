import {
  COLORES_AREA,
  ESCALA_SECUENCIAL,
  celdaCalor,
  colorArea,
  colorDeArea,
  etiquetaProfesional,
  etiquetaServicio,
  fmtNumero,
  fmtPct,
  fmtVariacion,
  filasVisiblesPares,
  puestoEnGrupo,
  rankingPares,
  sinAnio,
} from "@/lib/productividad/presentacion";

describe("formatos", () => {
  it("números con separador de miles es-CO", () => {
    expect(fmtNumero(63616)).toBe("63.616");
  });

  it("porcentajes con coma decimal y espacio; null es guion", () => {
    expect(fmtPct(9739 / 56867)).toBe("17,1 %");
    expect(fmtPct(0.5, 0)).toBe("50 %");
    expect(fmtPct(null)).toBe("—");
  });

  it("variaciones con flecha y unidad", () => {
    expect(fmtVariacion(2.14, "puntos")).toBe("▲ 2,1 pp");
    expect(fmtVariacion(-10, "relativa")).toBe("▼ 10 %");
    expect(fmtVariacion(0, "relativa")).toBe("= 0 %");
  });
});

describe("colorArea", () => {
  const areas = ["Medicina general", "Salud oral", "Enfermería"];

  it("el color sigue a la entidad: posición del área en el catálogo", () => {
    expect(colorArea("Medicina general", areas)).toBe(COLORES_AREA[0]);
    expect(colorArea("Enfermería", areas)).toBe(COLORES_AREA[2]);
  });

  it("filtrar áreas no repinta las demás", () => {
    expect(colorArea("Enfermería", areas)).toBe(colorArea("Enfermería", areas.slice()));
  });

  it("«Sin clasificar» va siempre en gris, aunque esté entre las primeras ocho", () => {
    const pocas = ["Medicina general", "Sin clasificar"];
    expect(COLORES_AREA).not.toContain(colorArea("Sin clasificar", pocas));
    expect(colorArea("Sin clasificar", pocas)).toBe(colorArea("Otra", pocas));
  });

  it("un área desconocida usa gris neutro", () => {
    expect(colorArea("Otra", areas)).toMatch(/^#/);
    expect(COLORES_AREA).not.toContain(colorArea("Otra", areas));
  });
});

describe("celdaCalor (formato condicional)", () => {
  it("el mínimo usa el tono más claro con tinta oscura y el máximo el más oscuro con tinta blanca", () => {
    expect(celdaCalor(0.05, 0.05, 0.3)).toEqual({ fondo: ESCALA_SECUENCIAL[0], tinta: expect.not.stringMatching(/#fff/i) });
    expect(celdaCalor(0.3, 0.05, 0.3)).toEqual({ fondo: ESCALA_SECUENCIAL[ESCALA_SECUENCIAL.length - 1], tinta: "#fff" });
  });

  it("satura fuera de rango y tolera rango vacío o null", () => {
    expect(celdaCalor(0.9, 0.05, 0.3)?.fondo).toBe(ESCALA_SECUENCIAL[ESCALA_SECUENCIAL.length - 1]);
    expect(celdaCalor(0.1, 0.1, 0.1)?.fondo).toBe(ESCALA_SECUENCIAL[0]);
    expect(celdaCalor(null, 0, 1)).toBeNull();
  });
});

describe("sinAnio", () => {
  it("quita el año final de la etiqueta del periodo", () => {
    expect(sinAnio("Sep 2026")).toBe("Sep");
    expect(sinAnio("5–11 oct")).toBe("5–11 oct");
  });
});

describe("etiquetaServicio", () => {
  it("antepone el código al nombre del servicio", () => {
    expect(etiquetaServicio({ codigo: "778", nombre: "TOMA DE MUESTRAS" })).toBe("778 · TOMA DE MUESTRAS");
  });
});

describe("colorDeArea", () => {
  it("usa el color guardado del área; sin color, gris", () => {
    const colores = { "Salud oral": "#7DB33F" };
    expect(colorDeArea("Salud oral", colores)).toBe("#7DB33F");
    expect(colorDeArea("Sin clasificar", colores)).toBe(colorArea("Otra", []));
  });
});

describe("puestoEnGrupo", () => {
  it("puesto, total y grupo de comparación", () => {
    expect(puestoEnGrupo(9, 9, { tipo: "servicio", nombre: "LABORATORIO TOMA DE MUESTRA" })).toBe(
      "Puesto 9 de 9 en LABORATORIO TOMA DE MUESTRA"
    );
    expect(puestoEnGrupo(2, 1200, { tipo: "area", nombre: "Laboratorio" })).toBe("Puesto 2 de 1.200 en el área Laboratorio");
    expect(puestoEnGrupo(1, 3, null)).toBe("Puesto 1 de 3");
  });
});

describe("rankingPares", () => {
  const par = (documento: string, nombre: string, pct_inasistencia: number, asignadas = 100) => ({
    documento,
    nombre,
    pct_inasistencia,
    asignadas,
  });
  const EL = { documento: "1", nombre: "PROFESIONAL UNO", asignadas: 150 };

  it("compañeros y el profesional de menor a mayor inasistencia, con su puesto (1 = menor)", () => {
    const filas = rankingPares(
      { companeros: [par("2", "ANA", 0.05), par("3", "LUIS", 0.3, 80)], propio: 0.2, puesto: 2, total: 3, mediana: 0.2 },
      EL
    );
    expect(filas).toEqual([
      { documento: "2", nombre: "ANA", pct_inasistencia: 0.05, asignadas: 100, puesto: 1, propio: false },
      { documento: "1", nombre: "PROFESIONAL UNO", pct_inasistencia: 0.2, asignadas: 150, puesto: 2, propio: true },
      { documento: "3", nombre: "LUIS", pct_inasistencia: 0.3, asignadas: 80, puesto: 3, propio: false },
    ]);
  });

  it("los empates comparten puesto", () => {
    const filas = rankingPares(
      {
        companeros: [par("2", "ANA", 0.1), par("3", "LUIS", 0.1), par("4", "SARA", 0.2)],
        propio: 0.1,
        puesto: 1,
        total: 4,
        mediana: 0.1,
      },
      EL
    );
    expect(filas.map((f) => [f.documento, f.puesto])).toEqual([
      ["1", 1],
      ["2", 1],
      ["3", 1],
      ["4", 4],
    ]);
  });

  it("sin valor propio solo van los compañeros", () => {
    const filas = rankingPares({ companeros: [par("2", "ANA", 0.1)], propio: null, puesto: null, total: 1, mediana: 0.1 }, EL);
    expect(filas.map((f) => f.documento)).toEqual(["2"]);
  });
});

describe("filasVisiblesPares", () => {
  const filas = Array.from({ length: 13 }, (_, i) => ({ documento: String(i), propio: i === 11 }));

  it("hasta 10 filas: todas", () => {
    expect(filasVisiblesPares(filas.slice(0, 10), false)).toHaveLength(10);
  });

  it("con más de 10: las 10 primeras y siempre la del profesional", () => {
    expect(filasVisiblesPares(filas, false).map((f) => f.documento)).toEqual([
      "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "11",
    ]);
  });

  it("si el profesional está entre las 10 primeras no se repite", () => {
    const conEl = filas.map((f, i) => ({ ...f, propio: i === 3 }));
    expect(filasVisiblesPares(conEl, false)).toHaveLength(10);
  });

  it("expandida: todas", () => {
    expect(filasVisiblesPares(filas, true)).toHaveLength(13);
  });
});
