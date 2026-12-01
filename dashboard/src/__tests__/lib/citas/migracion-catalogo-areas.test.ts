import { readFileSync } from "fs";
import { join } from "path";
import { PALETA_AREAS, PALETA_CATEGORICA } from "@/lib/tema/tokens";

const SQL = readFileSync(join(__dirname, "../../../../../etl/sql/021_catalogo_areas.sql"), "utf8");

describe("021_catalogo_areas.sql", () => {
  it("la carga inicial usa la misma paleta de áreas que el tablero, en el mismo orden", () => {
    const arreglo = SQL.match(/ARRAY\[([^\]]+)\]/);
    expect(arreglo).not.toBeNull();
    const colores = arreglo![1].match(/#[0-9A-F]{6}/gi)!;
    expect(colores).toEqual([...PALETA_AREAS]);
  });

  it("la paleta de áreas conserva los 8 colores actuales primero y agrega 4", () => {
    expect(PALETA_AREAS.slice(0, 8)).toEqual([...PALETA_CATEGORICA]);
    expect(PALETA_AREAS).toHaveLength(12);
    expect(new Set(PALETA_AREAS).size).toBe(12);
  });
});
