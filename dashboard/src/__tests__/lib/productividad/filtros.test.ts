import {
  FILTROS_VACIOS,
  MAX_VALORES_FILTRO,
  aQueryString,
  aplicarAreas,
  aplicarServicios,
  esDocumento,
  leerFicha,
  leerFiltros,
  queryConFicha,
  soloArea,
  soloServicio,
  validarParametros,
} from "@/lib/productividad/filtros";

const sp = (s: string) => new URLSearchParams(s);

describe("leerFiltros (cliente, tolerante)", () => {
  it("sin parámetros: mensual y sin filtros (listas vacías = todos)", () => {
    expect(leerFiltros(sp(""))).toEqual(FILTROS_VACIOS);
    expect(FILTROS_VACIOS).toMatchObject({ granularidad: "mensual", areas: [], servicios: [], profesionales: [] });
  });

  it("lee todos los filtros y recorta espacios", () => {
    expect(
      leerFiltros(sp("granularidad=semanal&periodo=2026-10-05&area=Salud%20oral&servicio=%20171%20&profesional=123"))
    ).toEqual({
      granularidad: "semanal",
      periodo: "2026-10-05",
      areas: ["Salud oral"],
      servicios: ["171"],
      profesionales: ["123"],
    });
  });

  it("varios valores por filtro con el parámetro repetido, sin duplicados", () => {
    expect(leerFiltros(sp("area=Salud%20oral&area=Nutrici%C3%B3n&servicio=152&servicio=778&servicio=152"))).toMatchObject({
      areas: ["Salud oral", "Nutrición"],
      servicios: ["152", "778"],
    });
  });

  it("una granularidad desconocida vuelve a mensual y los vacíos se ignoran", () => {
    expect(leerFiltros(sp("granularidad=anual&area="))).toEqual(FILTROS_VACIOS);
  });
});

describe("aQueryString", () => {
  it("omite los valores por defecto", () => {
    expect(aQueryString(FILTROS_VACIOS)).toBe("");
  });

  it("repite el parámetro por cada valor", () => {
    expect(aQueryString({ ...FILTROS_VACIOS, servicios: ["152", "778"] })).toBe("servicio=152&servicio=778");
  });

  it("es inverso de leerFiltros", () => {
    const f = {
      granularidad: "semanal" as const,
      periodo: "2026-10-05",
      areas: ["Enfermería", "Salud oral"],
      servicios: ["11"],
      profesionales: ["99", "100"],
    };
    expect(leerFiltros(sp(aQueryString(f)))).toEqual(f);
  });
});

describe("coherencia área–servicio", () => {
  const servicios = [
    { codigo: "11", nombre: "CONSULTA", area: "Medicina general" },
    { codigo: "152", nombre: "ODONTOLOGIA", area: "Salud oral" },
    { codigo: "300", nombre: "NUTRICION", area: "Nutrición" },
  ];

  describe("aplicarAreas (casillas)", () => {
    it("quitar un área descarta sus servicios y conserva los de las otras", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral", "Nutrición"], servicios: ["152", "300"] };
      expect(aplicarAreas(f, ["Nutrición"], servicios)).toMatchObject({ areas: ["Nutrición"], servicios: ["300"] });
    });

    it("agregar un área conserva los servicios elegidos", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral"], servicios: ["152"] };
      expect(aplicarAreas(f, ["Salud oral", "Nutrición"], servicios)).toMatchObject({ servicios: ["152"] });
    });

    it("sin áreas (todas) conserva los servicios", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral"], servicios: ["152"] };
      expect(aplicarAreas(f, [], servicios)).toMatchObject({ areas: [], servicios: ["152"] });
    });
  });

  it("aplicarServicios (casillas) no cambia las áreas", () => {
    const f = { ...FILTROS_VACIOS, areas: ["Salud oral"] };
    expect(aplicarServicios(f, ["152"])).toMatchObject({ areas: ["Salud oral"], servicios: ["152"] });
  });

  describe("clic en un gráfico: reemplaza la selección", () => {
    it("soloArea deja solo esa área y descarta servicios de otras", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral", "Nutrición"], servicios: ["152", "300"] };
      expect(soloArea(f, "Nutrición", servicios)).toMatchObject({ areas: ["Nutrición"], servicios: ["300"] });
    });

    it("soloArea(null) vuelve a todas las áreas y quita los servicios", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral"], servicios: ["152"] };
      expect(soloArea(f, null, servicios)).toMatchObject({ areas: [], servicios: [] });
    });

    it("soloServicio deja solo ese servicio y fija su área", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Nutrición"], servicios: ["300"] };
      expect(soloServicio(f, "152", servicios)).toMatchObject({ areas: ["Salud oral"], servicios: ["152"] });
    });

    it("soloServicio(null) quita los servicios y conserva las áreas", () => {
      const f = { ...FILTROS_VACIOS, areas: ["Salud oral"], servicios: ["152"] };
      expect(soloServicio(f, null, servicios)).toMatchObject({ areas: ["Salud oral"], servicios: [] });
    });
  });
});

describe("validarParametros (API, estricto)", () => {
  const areas = ["Medicina general", "Salud oral"];

  it("sin parámetros: mensual, periodo por defecto", () => {
    expect(validarParametros(sp(""), areas)).toEqual({ filtros: FILTROS_VACIOS });
  });

  it("acepta una combinación válida", () => {
    expect(validarParametros(sp("periodo=202610&area=Salud%20oral&servicio=152&profesional=1053"), areas)).toEqual({
      filtros: { granularidad: "mensual", periodo: "202610", areas: ["Salud oral"], servicios: ["152"], profesionales: ["1053"] },
    });
  });

  it("acepta varios valores en área, servicio y profesional", () => {
    const r = validarParametros(
      sp("area=Salud%20oral&area=Medicina%20general&servicio=152&servicio=11&profesional=1&profesional=2"),
      areas
    );
    expect(r).toEqual({
      filtros: {
        granularidad: "mensual",
        periodo: null,
        areas: ["Salud oral", "Medicina general"],
        servicios: ["152", "11"],
        profesionales: ["1", "2"],
      },
    });
  });

  it.each([
    ["granularidad desconocida", "granularidad=anual"],
    ["periodo mensual con formato de semana", "periodo=2026-10-01"],
    ["periodo mensual con mes 13", "periodo=202613"],
    ["periodo semanal con formato de mes", "granularidad=semanal&periodo=202610"],
    ["periodo semanal con fecha imposible", "granularidad=semanal&periodo=2026-02-30"],
    ["área que no está en el catálogo", "area=Cardiolog%C3%ADa"],
    ["un área válida y otra que no", "area=Salud%20oral&area=Cardiolog%C3%ADa"],
    ["servicio con caracteres no válidos", "servicio=1%20OR%201%3D1"],
    ["servicio demasiado largo", `servicio=${"9".repeat(21)}`],
    ["profesional con letras", "profesional=12a4"],
    ["profesional demasiado largo", `profesional=${"1".repeat(16)}`],
    ["periodo repetido", "periodo=202610&periodo=202609"],
    ["granularidad repetida", "granularidad=mensual&granularidad=semanal"],
    ["demasiados valores en un filtro", Array.from({ length: MAX_VALORES_FILTRO + 1 }, (_, i) => `servicio=${i}`).join("&")],
  ])("rechaza %s", (_caso, qs) => {
    const r = validarParametros(sp(qs), areas);
    expect(r).toHaveProperty("error");
    expect(typeof (r as { error: string }).error).toBe("string");
  });
});

describe("ficha del profesional en la URL", () => {
  it("esDocumento: solo dígitos, hasta 15", () => {
    expect(esDocumento("1053")).toBe(true);
    expect(esDocumento("CC1053")).toBe(false);
    expect(esDocumento("1".repeat(16))).toBe(false);
  });

  it("leerFicha: el documento de `ficha` o null si no es válido", () => {
    expect(leerFicha(sp("ficha=1053&area=X"))).toBe("1053");
    expect(leerFicha(sp("ficha=abc"))).toBeNull();
    expect(leerFicha(sp(""))).toBeNull();
  });

  it("queryConFicha: los filtros activos más la ficha (o sin ella)", () => {
    const f = { ...FILTROS_VACIOS, areas: ["Salud oral"] };
    expect(queryConFicha(f, "1053")).toBe("area=Salud+oral&ficha=1053");
    expect(queryConFicha(f, null)).toBe("area=Salud+oral");
    expect(queryConFicha(FILTROS_VACIOS, "7")).toBe("ficha=7");
  });

  it("la ficha no es un filtro: no cambia la consulta del tablero", () => {
    expect(aQueryString(leerFiltros(sp("ficha=1053")))).toBe("");
  });
});
