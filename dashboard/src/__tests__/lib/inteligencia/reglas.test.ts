import {
  CLAVES_REGLAS,
  MAX_NOMBRE_REGLA,
  PARAMETROS_REGLA,
  REGLAS_POR_DEFECTO,
  describirCondicion,
  esPersonalizada,
  filaAPersonalizada,
  filaARegla,
  parametrosDe,
  validarCambiosReglas,
  validarNuevaRegla,
  type ReglaAlerta,
  type ReglaPersonalizada,
} from "@/lib/inteligencia/reglas";

const valido = (extra: Record<string, unknown> = {}) => ({
  clave: "inasistencia_servicio",
  activa: true,
  umbral: 0.2,
  periodos: 2,
  minimo: 30,
  ...extra,
});

function error(cuerpo: unknown): string {
  const r = validarCambiosReglas(cuerpo);
  if (!("error" in r)) throw new Error("se esperaba un error");
  return r.error;
}

describe("catálogo de reglas", () => {
  it("cuatro reglas del sistema con sus valores por defecto", () => {
    expect(CLAVES_REGLAS).toEqual([
      "inasistencia_servicio",
      "disponibilidad_servicio",
      "inasistencia_profesional",
      "proyeccion_sobre_meta",
    ]);
    expect(REGLAS_POR_DEFECTO.inasistencia_servicio).toMatchObject({ umbral: 0.2, periodos: 2, minimo: 30, gravedad: "alta" });
    expect(REGLAS_POR_DEFECTO.disponibilidad_servicio).toMatchObject({ umbral: 0.15, periodos: null, minimo: 30, gravedad: "media" });
    expect(REGLAS_POR_DEFECTO.inasistencia_profesional).toMatchObject({ umbral: 0.3, periodos: null, minimo: 50, gravedad: "media" });
    expect(REGLAS_POR_DEFECTO.proyeccion_sobre_meta).toMatchObject({ umbral: null, periodos: null, minimo: null, gravedad: "alta" });
    for (const c of CLAVES_REGLAS) expect(REGLAS_POR_DEFECTO[c].tipo).toBe("sistema");
  });

  it("solo la inasistencia por servicio usa periodos y solo la proyección admite umbral vacío", () => {
    expect(CLAVES_REGLAS.filter((c) => PARAMETROS_REGLA[c].periodos)).toEqual(["inasistencia_servicio"]);
    expect(CLAVES_REGLAS.filter((c) => PARAMETROS_REGLA[c].umbralOpcional)).toEqual(["proyeccion_sobre_meta"]);
    expect(CLAVES_REGLAS.filter((c) => !PARAMETROS_REGLA[c].minimo)).toEqual(["proyeccion_sobre_meta"]);
  });
});

describe("filaARegla", () => {
  it("convierte NUMERIC (texto) a número y conserva los nulos", () => {
    const r = filaARegla({
      clave: "proyeccion_sobre_meta",
      nombre: "N",
      descripcion: "D",
      activa: true,
      umbral: null,
      periodos: null,
      minimo: null,
      gravedad: "alta",
      actualizado_en: "2026-11-18T10:00:00Z",
      actualizado_por: null,
    });
    expect(r.umbral).toBeNull();
    expect(r.tipo).toBe("sistema");
    const s = filaARegla({ ...r, clave: "inasistencia_servicio", umbral: "0.2000", periodos: "2", minimo: 30 });
    expect(s).toMatchObject({ umbral: 0.2, periodos: 2, minimo: 30 });
  });

  it("TIMESTAMPTZ (Date de pg) se entrega en ISO", () => {
    const r = filaARegla({ clave: "inasistencia_servicio", nombre: "N", descripcion: "D", activa: true, umbral: "0.2", periodos: 2, minimo: 30, gravedad: "alta", actualizado_en: new Date("2026-11-18T15:00:00Z"), actualizado_por: "admin@ips.local" });
    expect(r.actualizado_en).toBe("2026-11-18T15:00:00.000Z");
  });
});

describe("validarCambiosReglas", () => {
  it("acepta cambios válidos", () => {
    const r = validarCambiosReglas({
      reglas: [
        valido(),
        { clave: "proyeccion_sobre_meta", activa: false, umbral: null, periodos: null, minimo: null },
        { clave: "disponibilidad_servicio", activa: true, umbral: 0, minimo: 0 },
      ],
    });
    expect(r).toEqual({
      cambios: [
        { clave: "inasistencia_servicio", activa: true, umbral: 0.2, periodos: 2, minimo: 30 },
        { clave: "proyeccion_sobre_meta", activa: false, umbral: null, periodos: null, minimo: null },
        { clave: "disponibilidad_servicio", activa: true, umbral: 0, periodos: null, minimo: 0 },
      ],
    });
  });

  it("exige al menos un cambio", () => {
    expect(error(null)).toBe("Debe enviar al menos una regla");
    expect(error({ reglas: [] })).toBe("Debe enviar al menos una regla");
  });

  it("regla desconocida o repetida", () => {
    expect(error({ reglas: [valido({ clave: "otra" })] })).toBe("Fila 1: la regla no existe");
    expect(error({ reglas: [valido(), valido()] })).toBe("Fila 2: la regla está repetida");
  });

  it("activa debe ser booleano", () => {
    expect(error({ reglas: [valido({ activa: "sí" })] })).toBe("Fila 1: indique si la regla está activa");
  });

  it.each([-0.01, 1.01, "0.2", null, Number.NaN])("umbral %p fuera de rango", (umbral) => {
    expect(error({ reglas: [valido({ umbral })] })).toBe("Fila 1: el umbral debe estar entre 0 % y 100 %");
  });

  it.each([0, 7, 1.5, null])("periodos %p fuera de rango", (periodos) => {
    expect(error({ reglas: [valido({ periodos })] })).toBe("Fila 1: los periodos deben ser un entero entre 1 y 6");
  });

  it.each([-1, 2.5, null, 1_000_001])("mínimo %p no válido", (minimo) => {
    expect(error({ reglas: [valido({ minimo })] })).toBe("Fila 1: el mínimo debe ser un entero mayor o igual que 0");
  });

  it("una regla que no usa periodos o mínimo no los acepta", () => {
    expect(error({ reglas: [{ clave: "disponibilidad_servicio", activa: true, umbral: 0.1, minimo: 30, periodos: 2 }] })).toBe(
      "Fila 1: esta regla no usa periodos"
    );
    expect(error({ reglas: [{ clave: "proyeccion_sobre_meta", activa: true, umbral: null, minimo: 5 }] })).toBe(
      "Fila 1: esta regla no usa mínimo"
    );
  });
});

/* ── Reglas personalizadas ─────────────────────── */

const AREAS = ["Medicina general", "Salud oral"];

const nueva = (extra: Record<string, unknown> = {}) => ({
  nombre: "  Higiene con oferta ociosa ",
  indicador: "disponibilidad",
  nivel: "servicio",
  area: "Salud oral",
  operador: "mayor",
  umbral: 0.2,
  periodos: 2,
  minimo: 30,
  gravedad: "media",
  ...extra,
});

function errorNueva(cuerpo: unknown): string {
  const r = validarNuevaRegla(cuerpo, AREAS);
  if (!("error" in r)) throw new Error("se esperaba un error");
  return r.error;
}

const PERSONALIZADA: ReglaPersonalizada = {
  tipo: "personalizada",
  clave: "usr_0123456789abcdef0123456789abcdef",
  nombre: "Higiene con oferta ociosa",
  descripcion: "",
  activa: true,
  indicador: "disponibilidad",
  nivel: "servicio",
  area: "Salud oral",
  operador: "mayor",
  umbral: 0.2,
  periodos: 2,
  minimo: 30,
  gravedad: "media",
  creado_en: null,
  creado_por: null,
  actualizado_en: null,
  actualizado_por: null,
};

describe("validarNuevaRegla", () => {
  it("acepta una regla válida, recorta el nombre y queda activa por defecto", () => {
    expect(validarNuevaRegla(nueva(), AREAS)).toEqual({
      regla: {
        nombre: "Higiene con oferta ociosa",
        indicador: "disponibilidad",
        nivel: "servicio",
        area: "Salud oral",
        operador: "mayor",
        umbral: 0.2,
        periodos: 2,
        minimo: 30,
        gravedad: "media",
        activa: true,
      },
    });
  });

  it("área vacía o ausente = todas las áreas; activa se respeta", () => {
    expect(validarNuevaRegla(nueva({ area: null, activa: false }), AREAS)).toMatchObject({ regla: { area: null, activa: false } });
    expect(validarNuevaRegla(nueva({ area: "" }), AREAS)).toMatchObject({ regla: { area: null } });
    const { area: _omitida, ...sinArea } = nueva();
    expect(validarNuevaRegla(sinArea, AREAS)).toMatchObject({ regla: { area: null } });
  });

  it("cada indicador y nivel admitido", () => {
    for (const indicador of ["inasistencia", "disponibilidad", "asignacion"]) {
      for (const nivel of ["area", "servicio"]) {
        expect(validarNuevaRegla(nueva({ indicador, nivel }), AREAS)).toHaveProperty("regla");
      }
    }
    expect(validarNuevaRegla(nueva({ indicador: "inasistencia", nivel: "profesional", periodos: 1 }), AREAS)).toHaveProperty("regla");
    expect(validarNuevaRegla(nueva({ operador: "menor" }), AREAS)).toMatchObject({ regla: { operador: "menor" } });
  });

  it("formato no válido", () => {
    expect(errorNueva(null)).toBe("Formato no válido");
    expect(errorNueva("x")).toBe("Formato no válido");
  });

  it.each([
    ["vacío", "   "],
    ["no es texto", 5],
    ["con saltos de línea", "a\nb"],
  ])("nombre %s", (_caso, nombre) => {
    expect(errorNueva(nueva({ nombre }))).toBe("Indique el nombre de la regla (una línea)");
  });

  it("nombre demasiado largo", () => {
    expect(validarNuevaRegla(nueva({ nombre: "x".repeat(MAX_NOMBRE_REGLA) }), AREAS)).toHaveProperty("regla");
    expect(errorNueva(nueva({ nombre: "x".repeat(MAX_NOMBRE_REGLA + 1) }))).toBe(`El nombre admite hasta ${MAX_NOMBRE_REGLA} caracteres`);
  });

  it("indicador, nivel, operador y gravedad del catálogo", () => {
    expect(errorNueva(nueva({ indicador: "otro" }))).toBe("Indicador no válido");
    expect(errorNueva(nueva({ nivel: "regional" }))).toBe("Nivel no válido");
    expect(errorNueva(nueva({ operador: "igual" }))).toBe("Indique si la condición es mayor que o menor que el umbral");
    expect(errorNueva(nueva({ gravedad: "baja" }))).toBe("Indique la gravedad (alta o media)");
    expect(errorNueva(nueva({ activa: "sí" }))).toBe("Indique si la regla está activa");
  });

  it("el área debe existir en el catálogo", () => {
    expect(errorNueva(nueva({ area: "Cardiología" }))).toBe("El área no existe");
    expect(errorNueva(nueva({ area: 3 }))).toBe("El área no existe");
  });

  it.each([-0.01, 1.01, "0.2", null, Number.NaN])("umbral %p fuera de rango (obligatorio)", (umbral) => {
    expect(errorNueva(nueva({ umbral }))).toBe("El umbral debe estar entre 0 % y 100 %");
  });

  it.each([0, 7, 1.5, null])("periodos %p fuera de rango", (periodos) => {
    expect(errorNueva(nueva({ periodos }))).toBe("Los meses seguidos deben ser un entero entre 1 y 6");
  });

  it.each([-1, 2.5, null, 1_000_001])("mínimo %p no válido", (minimo) => {
    expect(errorNueva(nueva({ minimo }))).toBe("El mínimo debe ser un entero mayor o igual que 0");
  });

  it("por profesional solo inasistencia del último mes", () => {
    expect(errorNueva(nueva({ nivel: "profesional", indicador: "disponibilidad", periodos: 1 }))).toBe(
      "Por profesional solo se evalúa la inasistencia"
    );
    expect(errorNueva(nueva({ nivel: "profesional", indicador: "inasistencia", periodos: 2 }))).toBe(
      "Por profesional solo se evalúa el último mes"
    );
  });
});

describe("describirCondicion", () => {
  it("indicador, condición, nivel, ámbito, meses y mínimo", () => {
    expect(describirCondicion(PERSONALIZADA)).toBe(
      "Disponibilidad mayor que 20 % por servicio en Salud oral, 2 meses seguidos, con un mínimo de 30 citas ofertadas en cada mes."
    );
    expect(describirCondicion({ ...PERSONALIZADA, indicador: "inasistencia", nivel: "profesional", area: null, operador: "menor", umbral: 0.125, periodos: 1, minimo: 1500 })).toBe(
      "Inasistencia menor que 12,5 % por profesional en todas las áreas, en el último mes, con un mínimo de 1.500 citas asignadas."
    );
    expect(describirCondicion({ ...PERSONALIZADA, indicador: "asignacion", nivel: "area", periodos: 1 })).toBe(
      "Asignación mayor que 20 % por área en Salud oral, en el último mes, con un mínimo de 30 citas ofertadas."
    );
  });
});

describe("filaAPersonalizada y parámetros", () => {
  const fila = {
    clave: PERSONALIZADA.clave,
    tipo: "personalizada",
    nombre: "Higiene con oferta ociosa",
    descripcion: "texto guardado",
    activa: true,
    indicador: "disponibilidad",
    nivel: "servicio",
    area: "Salud oral",
    operador: "mayor",
    umbral: "0.2000",
    periodos: 2,
    minimo: 30,
    gravedad: "media",
    creado_en: new Date("2026-12-01T10:00:00Z"),
    creado_por: "admin@ips.local",
    actualizado_en: "2026-12-01T10:00:00Z",
    actualizado_por: "admin@ips.local",
  };

  it("convierte la fila y deriva la descripción de la condición", () => {
    const r = filaAPersonalizada(fila)!;
    expect(r).toMatchObject({ tipo: "personalizada", umbral: 0.2, periodos: 2, minimo: 30, area: "Salud oral", creado_por: "admin@ips.local" });
    expect(r.creado_en).toBe("2026-12-01T10:00:00.000Z");
    expect(r.descripcion).toBe(describirCondicion(r));
    expect(esPersonalizada(r)).toBe(true);
  });

  it("filas incoherentes se descartan (null)", () => {
    expect(filaAPersonalizada({ ...fila, indicador: "otro" })).toBeNull();
    expect(filaAPersonalizada({ ...fila, nivel: null })).toBeNull();
    expect(filaAPersonalizada({ ...fila, operador: "igual" })).toBeNull();
    expect(filaAPersonalizada({ ...fila, umbral: null })).toBeNull();
    expect(filaAPersonalizada({ ...fila, periodos: null })).toBeNull();
    expect(filaAPersonalizada({ ...fila, minimo: null })).toBeNull();
    expect(filaAPersonalizada({ ...fila, nivel: "profesional", indicador: "disponibilidad", periodos: 1 })).toBeNull();
  });

  it("parámetros por tipo: profesional no edita periodos (siempre 1)", () => {
    const sistema = { clave: "proyeccion_sobre_meta", ...REGLAS_POR_DEFECTO.proyeccion_sobre_meta, actualizado_en: null, actualizado_por: null } as ReglaAlerta;
    expect(parametrosDe(sistema)).toEqual(PARAMETROS_REGLA.proyeccion_sobre_meta);
    expect(parametrosDe(PERSONALIZADA)).toEqual({ umbralOpcional: false, periodos: true, minimo: true });
    expect(parametrosDe({ ...PERSONALIZADA, nivel: "profesional", indicador: "inasistencia", periodos: 1 })).toEqual({
      umbralOpcional: false,
      periodos: false,
      minimo: true,
    });
    expect(esPersonalizada(sistema)).toBe(false);
  });
});

describe("validarCambiosReglas con personalizadas", () => {
  const PROF: ReglaPersonalizada = { ...PERSONALIZADA, clave: "usr_prof", nivel: "profesional", indicador: "inasistencia", periodos: 1 };
  const existentes: ReglaAlerta[] = [PERSONALIZADA, PROF];

  it("acepta cambios de una personalizada conocida", () => {
    expect(
      validarCambiosReglas({ reglas: [{ clave: PERSONALIZADA.clave, activa: false, umbral: 0.3, periodos: 3, minimo: 10 }] }, existentes)
    ).toEqual({ cambios: [{ clave: PERSONALIZADA.clave, activa: false, umbral: 0.3, periodos: 3, minimo: 10 }] });
  });

  it("una personalizada desconocida no existe", () => {
    expect(validarCambiosReglas({ reglas: [{ clave: "usr_x", activa: true, umbral: 0.3, periodos: 1, minimo: 1 }] }, existentes)).toEqual({
      error: "Fila 1: la regla no existe",
    });
  });

  it("umbral obligatorio y periodos 1..6", () => {
    const base = { clave: PERSONALIZADA.clave, activa: true, umbral: 0.2, periodos: 2, minimo: 30 };
    expect(validarCambiosReglas({ reglas: [{ ...base, umbral: null }] }, existentes)).toEqual({ error: "Fila 1: el umbral debe estar entre 0 % y 100 %" });
    expect(validarCambiosReglas({ reglas: [{ ...base, periodos: 7 }] }, existentes)).toEqual({
      error: "Fila 1: los periodos deben ser un entero entre 1 y 6",
    });
  });

  it("por profesional los periodos se quedan en 1", () => {
    const base = { clave: PROF.clave, activa: true, umbral: 0.4, minimo: 30 };
    expect(validarCambiosReglas({ reglas: [{ ...base, periodos: 1 }] }, existentes)).toEqual({ cambios: [{ ...base, periodos: 1 }] });
    expect(validarCambiosReglas({ reglas: [{ ...base, periodos: 2 }] }, existentes)).toEqual({
      error: "Fila 1: por profesional solo se evalúa el último mes",
    });
  });
});
