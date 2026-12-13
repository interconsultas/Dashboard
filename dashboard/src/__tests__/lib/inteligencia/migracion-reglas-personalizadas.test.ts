import { readFileSync } from "fs";
import { join } from "path";
import { INDICADORES, MAX_NOMBRE_REGLA, MAX_PERIODOS_REGLA, NIVELES, OPERADORES } from "@/lib/inteligencia/reglas";

const RAIZ = join(__dirname, "../../../../..");
const SQL = readFileSync(join(RAIZ, "etl/sql/024_reglas_personalizadas.sql"), "utf8");
const PLANO = SQL.replace(/--.*$/gm, "").replace(/\s+/g, " ");
const INIT = readFileSync(join(RAIZ, "docker/init-db.sh"), "utf8");

const lista = (valores: readonly string[]) => valores.map((v) => `'${v}'`).join(", ");

describe("024_reglas_personalizadas.sql", () => {
  it("agrega las columnas de forma idempotente; las filas existentes quedan como del sistema", () => {
    for (const col of [
      "tipo VARCHAR(15) NOT NULL DEFAULT 'sistema'",
      "indicador VARCHAR(20)",
      "nivel VARCHAR(15)",
      "operador VARCHAR(10)",
      "area VARCHAR(50)",
      "creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()",
      "creado_por VARCHAR(255)",
    ]) {
      expect(PLANO).toContain(`ALTER TABLE reglas_alerta ADD COLUMN IF NOT EXISTS ${col}`);
    }
  });

  it("los catálogos del código coinciden con los CHECK", () => {
    expect(PLANO).toContain(`CHECK (tipo IN ('sistema', 'personalizada'))`);
    expect(PLANO).toContain(`CHECK (indicador IS NULL OR indicador IN (${lista(INDICADORES)}))`);
    expect(PLANO).toContain(`CHECK (nivel IS NULL OR nivel IN (${lista(NIVELES)}))`);
    expect(PLANO).toContain(`CHECK (operador IS NULL OR operador IN (${lista(OPERADORES)}))`);
    // La columna nombre ya es VARCHAR(120) (020): el límite del código no la excede
    expect(MAX_NOMBRE_REGLA).toBe(120);
    expect(MAX_PERIODOS_REGLA).toBe(6);
  });

  it("las del sistema no llevan condición; las personalizadas la exigen completa", () => {
    expect(PLANO).toContain(
      "(tipo = 'sistema' AND indicador IS NULL AND nivel IS NULL AND operador IS NULL AND area IS NULL)"
    );
    expect(PLANO).toContain(
      "(tipo = 'personalizada' AND indicador IS NOT NULL AND nivel IS NOT NULL AND operador IS NOT NULL AND umbral IS NOT NULL AND periodos IS NOT NULL AND minimo IS NOT NULL)"
    );
  });

  it("por profesional solo inasistencia del último mes", () => {
    expect(PLANO).toContain("CHECK (nivel IS DISTINCT FROM 'profesional' OR (indicador = 'inasistencia' AND periodos = 1))");
  });

  it("el área sigue los renombres y no se puede eliminar mientras una regla la use", () => {
    expect(PLANO).toMatch(
      /FOREIGN KEY \(area\) REFERENCES areas_servicio \(nombre\) ON UPDATE CASCADE ON DELETE RESTRICT/
    );
  });

  it("nombres únicos sin distinguir mayúsculas", () => {
    expect(PLANO).toContain("CREATE UNIQUE INDEX IF NOT EXISTS ux_reglas_alerta_nombre ON reglas_alerta (lower(nombre))");
  });

  it("cada restricción se crea una sola vez (idempotente)", () => {
    const restricciones = PLANO.match(/ADD CONSTRAINT (\w+)/g) ?? [];
    expect(restricciones.length).toBeGreaterThanOrEqual(6);
    for (const r of restricciones) {
      const nombre = r.replace("ADD CONSTRAINT ", "");
      expect(PLANO).toContain(`WHERE conname = '${nombre}'`);
    }
  });

  it("no cambia permisos ni borra objetos o datos", () => {
    expect(PLANO).not.toMatch(/permisos_rol/);
    expect(PLANO).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b|\bDELETE\s+FROM\b|\bTRUNCATE\b|\bUPDATE\s+reglas_alerta\b/i);
  });

  it("init-db.sh la ejecuta justo después de 023", () => {
    expect(INIT).toMatch(/023_citas_carga_mensual\.sql \\\s*\n\s*\/sql\/024_reglas_personalizadas\.sql\b/);
  });
});
