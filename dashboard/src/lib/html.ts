/**
 * Escapa texto para insertarlo en HTML (p. ej. los tooltips de ECharts, que
 * se arman como HTML): nombres de profesionales, servicios y áreas vienen de
 * archivos cargados o se escriben en la app, y deben verse como texto.
 */
export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
