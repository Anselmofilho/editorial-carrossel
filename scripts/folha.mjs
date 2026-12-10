// Folha de leitura no celular (references/revisao.md): cada slide a 390×488 px, a largura de um
// celular, em folhas de 6 (3 colunas × 2 linhas, para a folha não encolher ao ser aberta), mais a
// mesma folha borrada (raio 3 e 6) para o teste do borrão. Porte do folha.py da revisão de 26/out
// para node + sharp, que já é dependência da skill (roda no macOS e no Linux).
// Uso: node folha.mjs <pasta-do-carrossel> [pasta-de-saida]
// Lê <pasta>/png/slide-NN.png. Grava em <saida> (padrão <pasta>/folha/): slide-NN-390.png e
// folha-390-1.png, folha-390-1-borrao3.png, folha-390-1-borrao6.png (e -2… se houver mais de 6 slides).
// Folha de contato dos candidatos de imagem (buscar_imagens.mjs): node folha.mjs <pasta-do-carrossel> --candidatos
// Lê <pasta>/imagens/candidatos.json e grava <pasta>/imagens/folha-candidatos-N.jpg: grade 4 × 3, miniaturas de
// 360 × 450 (cover centrado, como a capa 4:5 mostraria) e, embaixo de cada uma, "#n · origem · L×A · tipo_estimado",
// na ordem de n, linha por linha. Recusadas e a capa tipográfica (sem arquivo) ficam de fora.
import { readdir, mkdir, readFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const argv = process.argv.slice(2);
const modoCandidatos = argv.includes("--candidatos");
const [dir, saida] = argv.filter((a) => a !== "--candidatos");
if (!dir) {
  console.error("uso: node folha.mjs <pasta-do-carrossel> [pasta-de-saida] | node folha.mjs <pasta-do-carrossel> --candidatos");
  process.exit(2);
}
let sharp;
try {
  sharp = (await import("sharp")).default;
} catch (e) {
  console.error(`folha não rodou: sem sharp (${e.message.split("\n")[0]}); rode npm install em scripts/`);
  process.exit(1);
}
if (modoCandidatos) {
  await folhaCandidatos();
  process.exit(0);
}
const pngDir = join(resolve(dir), "png");
const out = resolve(saida || join(dir, "folha"));
let nomes;
try {
  nomes = (await readdir(pngDir)).filter((f) => /^slide-\d+\.png$/.test(f)).sort();
} catch {
  nomes = [];
}
if (!nomes.length) {
  console.error(`nenhum png/slide-NN.png em ${dir}: rode o render.mjs antes`);
  process.exit(2);
}
await mkdir(out, { recursive: true });

const W = 390, H = 488, GAP = 12, LABEL = 20, COLS = 3, POR_FOLHA = 6;
const miniaturas = [];
for (const f of nomes) {
  const buf = await sharp(join(pngDir, f)).resize(W, H, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  await sharp(buf).toFile(join(out, f.replace(".png", "-390.png")));
  miniaturas.push({ nome: f.replace(".png", ""), buf });
}

// rótulo em SVG; sem fonte no sistema ele pode sair vazio, a folha continua valendo
const rotulo = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${LABEL}"><text x="0" y="15" font-family="sans-serif" font-size="15" fill="#fff">${t}</text></svg>`);

async function folha(itens, arquivo, raio) {
  const linhas = Math.ceil(itens.length / COLS);
  const largura = GAP + COLS * (W + GAP), altura = GAP + linhas * (LABEL + H + GAP);
  const camadas = [];
  for (const [i, m] of itens.entries()) {
    const x = GAP + (i % COLS) * (W + GAP), y = GAP + Math.floor(i / COLS) * (LABEL + H + GAP);
    camadas.push({ input: rotulo(m.nome), left: x, top: y });
    camadas.push({ input: raio ? await sharp(m.buf).blur(raio).toBuffer() : m.buf, left: x, top: y + LABEL });
  }
  await sharp({ create: { width: largura, height: altura, channels: 3, background: "#787878" } }).composite(camadas).png().toFile(join(out, arquivo));
  console.log(`ok: ${join(out, arquivo)} (${largura}×${altura})`);
}

for (let p = 0; p * POR_FOLHA < miniaturas.length; p++) {
  const itens = miniaturas.slice(p * POR_FOLHA, (p + 1) * POR_FOLHA);
  await folha(itens, `folha-390-${p + 1}.png`, 0);
  await folha(itens, `folha-390-${p + 1}-borrao3.png`, 3);
  await folha(itens, `folha-390-${p + 1}-borrao6.png`, 6);
}

async function folhaCandidatos() {
  const imgDir = join(resolve(dir), "imagens");
  let lista;
  try {
    lista = JSON.parse(await readFile(join(imgDir, "candidatos.json"), "utf8")).candidatos || [];
  } catch (e) {
    console.error(`sem imagens/candidatos.json legível em ${dir}: rode o buscar_imagens.mjs antes (${e.message.split("\n")[0]})`);
    process.exit(2);
  }
  for (const f of await readdir(imgDir)) if (/^folha-candidatos-\d+\.jpg$/.test(f)) await unlink(join(imgDir, f));
  const itens = lista.filter((c) => c.arquivo && !c.recusada);
  if (!itens.length) {
    console.log("folha de candidatos: nenhum candidato com arquivo (só a capa tipográfica)");
    return;
  }
  const TW = 360, TH = 450, G = 12, FAIXA = 30, COLS_C = 4, POR = 12;
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const faixa = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${FAIXA}"><rect width="100%" height="100%" fill="#30332c"/><text x="8" y="21" font-family="sans-serif" font-size="17" fill="#f8f9f0">${esc(t)}</text></svg>`);
  for (let p = 0; p * POR < itens.length; p++) {
    const pagina = itens.slice(p * POR, (p + 1) * POR);
    const linhas = Math.ceil(pagina.length / COLS_C);
    const camadas = [];
    for (const [i, c] of pagina.entries()) {
      const x = G + (i % COLS_C) * (TW + G), y = G + Math.floor(i / COLS_C) * (TH + FAIXA + G);
      let mini;
      try {
        mini = await sharp(join(resolve(dir), c.arquivo)).rotate().resize(TW, TH, { fit: "cover", position: "centre" }).jpeg().toBuffer();
      } catch {
        mini = await sharp({ create: { width: TW, height: TH, channels: 3, background: "#5b664b" } }).jpeg().toBuffer();
      }
      camadas.push({ input: mini, left: x, top: y });
      camadas.push({ input: faixa(`#${c.n} · ${c.origem} · ${c.largura ?? "?"}×${c.altura ?? "?"} · ${c.tipo_estimado ?? "?"}`), left: x, top: y + TH });
    }
    const arquivo = join(imgDir, `folha-candidatos-${p + 1}.jpg`);
    await sharp({ create: { width: G + COLS_C * (TW + G), height: G + linhas * (TH + FAIXA + G), channels: 3, background: "#787878" } }).composite(camadas).jpeg({ quality: 85 }).toFile(arquivo);
    console.log(`ok: ${arquivo}`);
  }
}
