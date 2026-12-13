import { TIPOS_INFORME } from "@/lib/informes/modelo";
import { CATALOGO_INFORMES, INFORMES, LIMITE_PROFESIONALES, MENSAJE_TIPO_INFORME, esTipoInforme } from "@/lib/informes/registro";

describe("registro de informes", () => {
  it("cada tipo se registra una vez, en el orden del catálogo", () => {
    expect(TIPOS_INFORME).toEqual(["vista", "mensual", "ficha", "comparacion"]);
    expect(CATALOGO_INFORMES.map((d) => d.tipo)).toEqual(TIPOS_INFORME);
    for (const t of TIPOS_INFORME) expect(INFORMES[t].tipo).toBe(t);
  });

  it("título, descripción y parámetros que pide cada informe antes de descargarlo", () => {
    expect(CATALOGO_INFORMES.map((d) => [d.titulo, d.parametros])).toEqual([
      ["Productividad", ["mes", "area", "servicio", "profesional"]],
      ["Informe mensual", ["mes"]],
      ["Ficha de profesional", ["mes", "profesional"]],
      ["Comparación de servicios", ["rango", "grupos"]],
    ]);
    for (const d of CATALOGO_INFORMES) expect(d.descripcion.length).toBeGreaterThan(20);
  });

  it("el mensual avisa que no aplica filtros", () => {
    expect(INFORMES.mensual.aviso).toBe("Incluye todas las áreas; no aplica filtros de área, servicio ni profesional.");
    expect(INFORMES.vista.aviso).toBeUndefined();
  });

  it("cada tarjeta avisa qué recorta el PDF frente al Excel", () => {
    const tope = `El PDF muestra los ${LIMITE_PROFESIONALES} profesionales con más citas; el Excel incluye el listado completo.`;
    expect(INFORMES.vista.notaPdf).toBe(tope);
    expect(INFORMES.comparacion.notaPdf).toBe("El PDF resume en gráficas; el Excel incluye todas las tablas.");
    expect(INFORMES.mensual.notaPdf).toBe(`El PDF muestra los ${LIMITE_PROFESIONALES} profesionales con más inasistencias; el Excel incluye el listado completo.`);
    expect(INFORMES.ficha.notaPdf).toBeUndefined();
  });

  it("tablas del PDF de cada tipo", () => {
    const ids = (t: keyof typeof INFORMES) => INFORMES[t].tablasPdf.map((x) => x.id);
    expect(ids("vista")).toEqual(["areas", "servicios", "profesionales"]);
    expect(ids("mensual")).toEqual(["prioridades", "proyeccion", "areas", "servicios", "profesionales"]);
    expect(ids("ficha")).toEqual(["servicios", "tendencia"]);
    // La comparación va solo en gráficas: las tablas quedan en el Excel
    expect(ids("comparacion")).toEqual([]);
  });

  it("esTipoInforme y el mensaje de tipo inválido salen del registro", () => {
    expect(esTipoInforme("comparacion")).toBe(true);
    expect(esTipoInforme("otro")).toBe(false);
    expect(MENSAJE_TIPO_INFORME).toBe("El tipo de informe debe ser vista, mensual, ficha o comparacion");
  });
});
