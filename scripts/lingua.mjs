// Carousel language: brand.json "idioma" at the skill root (pt-BR when absent), its 2-letter code, and the
// credit/source prefixes the scripts suggest in that language. Tested languages: pt-BR and English.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const brand = (() => {
  try {
    return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "brand.json"), "utf8"));
  } catch {
    return {};
  }
})();
export const IDIOMA = typeof brand.idioma === "string" && brand.idioma.trim() ? brand.idioma.trim() : "pt-BR";
export const LINGUA = IDIOMA.slice(0, 2).toLowerCase();

const EN = { "Foto:": "Photo:", "Imagem:": "Image:", "Print:": "Screenshot:", "Vídeo:": "Video:", "Arte:": "Art:", "Fonte:": "Source:" };
// prefixo("Foto:") → "Foto:" in pt, "Photo:" in en
export const prefixo = (pt) => (LINGUA === "en" ? EN[pt] ?? pt : pt);
