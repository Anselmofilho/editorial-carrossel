// Checks what the skill needs: Node >= 18, scripts/node_modules, Chrome (as render.mjs launches it) and the
// ffmpeg, ffprobe, yt-dlp and tesseract binaries.
// Usage: node scripts/check_deps.mjs   Exit: 0 all present · 1 something missing.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const mac = process.platform === "darwin";
let falta = 0;
const linha = (ok, nome, detalhe = "") => {
  if (!ok) falta++;
  console.log(`${ok ? "ok     " : "MISSING"} ${nome}${detalhe ? `: ${detalhe}` : ""}`);
};

const major = Number(process.versions.node.split(".")[0]);
linha(major >= 18, "node", major >= 18 ? process.version : `${process.version}, needs 18 or newer`);

const modulos = existsSync(join(AQUI, "node_modules", "playwright-core")) && existsSync(join(AQUI, "node_modules", "sharp"));
linha(modulos, "node_modules", modulos ? "" : `run: cd ${AQUI} && npm install`);

// same lookup as render.mjs and capturar_pagina.mjs: CHROME_PATH, else playwright-core channel "chrome"
if (modulos) {
  try {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), headless: true });
    linha(true, "chrome", process.env.CHROME_PATH || "Google Chrome");
    await browser.close();
  } catch (e) {
    linha(false, "chrome", `${e.message.split("\n")[0]} (install Google Chrome or set CHROME_PATH to a Chromium)`);
  }
} else linha(false, "chrome", "not checked: node_modules missing");

const BREW = { ffmpeg: "ffmpeg", ffprobe: "ffmpeg", "yt-dlp": "yt-dlp", tesseract: "tesseract" };
for (const [bin, pacote] of Object.entries(BREW)) {
  const r = spawnSync(bin, [bin === "ffmpeg" || bin === "ffprobe" ? "-version" : "--version"], { encoding: "utf8" });
  const ok = !r.error && r.status === 0;
  linha(ok, bin, ok ? (r.stdout || r.stderr).split("\n")[0].trim() : mac ? `brew install ${pacote}` : `install ${pacote} with your package manager`);
}

console.log(falta ? `\n${falta} missing` : "\nall dependencies present");
process.exit(falta ? 1 : 0);
