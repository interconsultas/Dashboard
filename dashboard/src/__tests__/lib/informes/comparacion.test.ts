import {
  MAX_GRUPOS,
  MAX_MESES_COMPARACION,
  PRESETS_COMPARACION,
  codificarGrupo,
  leerComparacion,
  mesesEntre,
  paramsComparacion,
  rangoPorDefecto,
  validarComparacion,
  validarMesesCargados,
  type ParametrosComparacion,
} from "@/lib/informes/comparacion";

const BASE: ParametrosComparacion = {
  desde: "202606",
  hasta: "202611",
  grupos: [
    { nombre: "Programadas", servicios: ["50110", "7000026"] },
    { nombre: "No programadas", servicios: ["50114"] },
  ],
};

const leer = (qs: string) => leerComparacion(new URLSearchParams(qs));

describe("presets de la comparación", () => {
  it("Programadas vs no programadas: 50110 + 7000026 frente a 50114", () => {
    expect(PRESETS_COMPARACION[0]).toEqual({
      id: "programadas",
      nombre: "Programadas vs no programadas",
      grupos: [
        { nombre: "Programadas", servicios: ["50110", "7000026"] },
        { nombre: "No programadas", servicios: ["50114"] },
      ],
    });
  });

  it("todos los presets son válidos", () => {
    for (const p of PRESETS_COMPARACION) {
      expect(validarComparacion({ desde: "202601", hasta: "202601", grupos: p.grupos })).toBeNull();
    }
  });
});

describe("query string de la comparación", () => {
  it("cada grupo viaja como grupo=<nombre>:<código>,<código> y se lee de vuelta igual", () => {
    const qs = paramsComparacion(BASE).toString();
    expect(qs).toBe("desde=202606&hasta=202611&grupo=Programadas%3A50110%2C7000026&grupo=No+programadas%3A50114");
    expect(leer(qs)).toEqual({ parametros: BASE });
  });

  it("el nombre puede llevar dos puntos: el código empieza tras los últimos", () => {
    expect(codificarGrupo({ nombre: "Sede: norte", servicios: ["1"] })).toBe("Sede: norte:1");
    const r = leer("desde=202606&hasta=202606&grupo=Sede: norte:1&grupo=Otros:2");
    expect(r).toEqual({ parametros: { desde: "202606", hasta: "202606", grupos: [{ nombre: "Sede: norte", servicios: ["1"] }, { nombre: "Otros", servicios: ["2"] }] } });
  });

  it("recorta espacios y quita códigos repetidos dentro de un grupo", () => {
    const r = leer("desde=202606&hasta=202606&grupo= A : 1, 2 ,1&grupo=B:3");
    expect(r).toEqual({ parametros: { desde: "202606", hasta: "202606", grupos: [{ nombre: "A", servicios: ["1", "2"] }, { nombre: "B", servicios: ["3"] }] } });
  });
});

describe("validación de la comparación", () => {
  const G = "&grupo=A:1&grupo=B:2";

  it.each([
    ["hasta=202606" + G, "Elija el mes inicial (desde) con el formato AAAAMM"],
    ["desde=2026&hasta=202606" + G, "Elija el mes inicial (desde) con el formato AAAAMM"],
    ["desde=202606" + G, "Elija el mes final (hasta) con el formato AAAAMM"],
    ["desde=202606&desde=202607&hasta=202607" + G, "El parámetro desde está repetido"],
    ["desde=202606&hasta=202606&hasta=202607" + G, "El parámetro hasta está repetido"],
    ["desde=202607&hasta=202606" + G, "El mes inicial no puede ser posterior al mes final"],
    ["desde=202401&hasta=202601" + G, `El rango admite como máximo ${MAX_MESES_COMPARACION} meses`],
    ["desde=202606&hasta=202606&grupo=A:1", `Compare entre 2 y ${MAX_GRUPOS} grupos de servicios`],
    ["desde=202606&hasta=202606&grupo=A:1&grupo=B:2&grupo=C:3&grupo=D:4&grupo=E:5", `Compare entre 2 y ${MAX_GRUPOS} grupos de servicios`],
    ["desde=202606&hasta=202606&grupo=A&grupo=B:2", "Cada grupo debe tener la forma nombre:código1,código2"],
    ["desde=202606&hasta=202606&grupo=:1&grupo=B:2", "Cada grupo necesita un nombre"],
    [`desde=202606&hasta=202606&grupo=${"x".repeat(41)}:1&grupo=B:2`, "El nombre del grupo admite como máximo 40 caracteres"],
    ["desde=202606&hasta=202606&grupo=A:&grupo=B:2", "El grupo «A» necesita al menos un servicio"],
    ["desde=202606&hasta=202606&grupo=A:1;DROP&grupo=B:2", "El código de servicio no es válido"],
    ["desde=202606&hasta=202606&grupo=A:1,2&grupo=B:2", "El servicio 2 está en más de un grupo"],
    ["desde=202606&hasta=202606&grupo=A:1&grupo=a:2", "Los nombres de los grupos no se pueden repetir"],
  ])("%s → %s", (qs, error) => {
    expect(leer(qs)).toEqual({ error });
  });

  it("24 meses exactos sí se admiten", () => {
    expect(mesesEntre("202501", "202612")).toBe(24);
    expect(leer("desde=202501&hasta=202612" + G)).toHaveProperty("parametros");
  });

  it("validarComparacion sirve al formulario: mensaje o null", () => {
    expect(validarComparacion(BASE)).toBeNull();
    expect(validarComparacion({ ...BASE, grupos: [BASE.grupos[0], { nombre: " ", servicios: ["1"] }] })).toBe("Cada grupo necesita un nombre");
    expect(validarComparacion({ ...BASE, desde: "" })).toBe("Elija el mes inicial (desde) con el formato AAAAMM");
  });

  it("los meses deben estar cargados", () => {
    const cargados = ["202606", "202607", "202611"];
    expect(validarMesesCargados(BASE, cargados)).toBeNull();
    expect(validarMesesCargados({ ...BASE, desde: "202605" }, cargados)).toBe("El mes inicial (desde) no está entre los periodos cargados");
    expect(validarMesesCargados({ ...BASE, hasta: "202612" }, cargados)).toBe("El mes final (hasta) no está entre los periodos cargados");
  });
});

describe("rangoPorDefecto", () => {
  const p = (clave: string, parcial = false) => ({ clave, parcial });

  it("termina en el último mes completo y abarca hasta 6 meses cargados", () => {
    const periodos = ["202604", "202605", "202606", "202607", "202608", "202609", "202610"].map((c) => p(c)).concat(p("202611", true));
    expect(rangoPorDefecto(periodos)).toEqual({ desde: "202605", hasta: "202610" });
  });

  it("con pocos meses empieza en el primero; si ninguno está completo termina en el último", () => {
    expect(rangoPorDefecto([p("202609"), p("202610")])).toEqual({ desde: "202609", hasta: "202610" });
    expect(rangoPorDefecto([p("202611", true)])).toEqual({ desde: "202611", hasta: "202611" });
    expect(rangoPorDefecto([])).toBeNull();
  });
});
