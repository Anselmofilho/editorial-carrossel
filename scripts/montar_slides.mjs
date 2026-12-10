// Gera slide-NN.html a partir de roteiro.json + brand.json.
// Roteiro com "visual": "editorial" → sistema editorial (assets/slide.css, fontes_editorial).
// Uso: node montar_slides.mjs <pasta-do-carrossel> [brand.json]
// Imagens e fontes são embutidas em base64: o render não depende de caminho nem de rede.
// Sai com 2 em uso errado ou roteiro inválido (tipo desconhecido, sem formato, sem fontes_editorial).
import { readFile, writeFile, readdir, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const AQUI = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const sair = (msg) => {
  console.error(msg);
  process.exit(2);
};
if (!args[0]) sair("uso: node montar_slides.mjs <pasta-do-carrossel> [brand.json]");
const dir = resolve(args[0]);
let roteiro;
try {
  roteiro = JSON.parse(await readFile(join(dir, "roteiro.json"), "utf8"));
} catch (e) {
  sair(`roteiro.json ilegível em ${dir}: ${e.message}`);
}

if (roteiro?.visual !== "editorial") sair(`roteiro.json sem "visual": "editorial" (${dir})`);

const brandPath = resolve(args[1] || join(AQUI, "..", "brand.json"));
let brand;
try {
  brand = JSON.parse(await readFile(brandPath, "utf8"));
} catch (e) {
  sair(`brand.json ilegível (${brandPath}): ${e.message}`);
}
const DIR_MARCA = dirname(brandPath);
const IDIOMA = (typeof brand.idioma === "string" && brand.idioma.trim()) || "pt-BR"; // <html lang>
const FE = brand.fontes_editorial;
if (!FE?.titulo?.familia || !FE?.titulo?.arquivo || !FE?.corpo?.familia || !FE?.corpo?.arquivo)
  sair(`brand.json (${brandPath}) sem "fontes_editorial" completo: o visual editorial precisa de titulo e corpo, cada um com familia e arquivo. Exemplo em assets/brand.exemplo.json.`);

// ---------- validação do roteiro ----------
const FORMATOS = ["noticia", "dossie", "tese", "lista", "zine"];
const TIPOS = ["capa", "fato", "numero", "tese", "item", "resumo", "aplicacao", "cta"];
const PROVAS = ["imagem", "print", "video", "funil", "barras", "comparativo", "colagem"];
const FUNDOS = ["papel", "tinta", "respiro", "lime"];
const MARCAS_OK = ["x", "v", "seta"];
const ELEMENTOS_ZINE = ["fita", "estrelas", "circulo"];
const formato = roteiro.formato;
const zine = formato === "zine";
const erros = [];
const arquivo = (rel, onde) => {
  if (typeof rel !== "string" || !rel) erros.push(`${onde}: caminho vazio`);
  else if (!/^(https?:|data:)/.test(rel) && !existsSync(resolve(dir, rel))) erros.push(`${onde}: arquivo não encontrado (${rel})`);
};
if (!FORMATOS.includes(formato)) erros.push(`"formato" precisa ser um de: ${FORMATOS.join(", ")} (veio ${JSON.stringify(formato)})`);
if (!Array.isArray(roteiro.slides) || !roteiro.slides.length) erros.push(`"slides" vazio ou ausente`);
const Z = roteiro.zine || {};
if (zine) {
  for (const k of ["fundo", "tinta", "destaque"]) if (!/^#[0-9a-f]{3,8}$/i.test(Z[k] || "")) erros.push(`zine.${k} precisa ser uma cor #hex (veio ${JSON.stringify(Z[k])})`);
  for (const el of Z.elementos || []) if (!ELEMENTOS_ZINE.includes(el)) erros.push(`zine.elementos: "${el}" desconhecido (use ${ELEMENTOS_ZINE.join(", ")})`);
}
for (const [i, s] of (roteiro.slides || []).entries()) {
  const onde = `slide ${i + 1}`;
  if (!TIPOS.includes(s?.tipo)) {
    erros.push(`${onde}: tipo desconhecido ${JSON.stringify(s?.tipo)} (use ${TIPOS.join(", ")})`);
    continue;
  }
  if (s.fundo !== undefined && !FUNDOS.includes(s.fundo)) erros.push(`${onde}: fundo ${JSON.stringify(s.fundo)} inválido (use ${FUNDOS.join(", ")})`);
  if (s.tipo === "capa" && s.imagem) arquivo(s.imagem, `${onde} (capa)`);
  const ajuste = (a, campo) => {
    if (a !== undefined && !["cover", "contain"].includes(a)) erros.push(`${onde}: ${campo} "${a}" inválido (cover ou contain)`);
  };
  if (s.tipo === "capa") ajuste(s.ajuste, "ajuste"); // só o zine usa: screenshot na capa sai colado e inteiro
  for (const it of s.lista || []) if (typeof it === "object" && it.marca && !MARCAS_OK.includes(it.marca)) erros.push(`${onde}: marca de lista "${it.marca}" inválida (use ${MARCAS_OK.join(", ")})`);
  const p = s.prova;
  if (!p) continue;
  if (!PROVAS.includes(p.tipo)) erros.push(`${onde}: prova.tipo desconhecido ${JSON.stringify(p.tipo)} (use ${PROVAS.join(", ")})`);
  // a fonte do dado é campo do slide (é o que o QA confere); na prova ela sumiria do contrato
  if (p.fonte !== undefined) erros.push(`${onde}: "fonte" vai no slide, não na prova (mova prova.fonte para "fonte" do slide)`);
  if (p.tipo === "imagem" || p.tipo === "print") arquivo(p.imagem, `${onde} (prova ${p.tipo})`);
  if (p.tipo === "video") arquivo(p.video, `${onde} (prova video)`);
  if (p.tipo === "funil" && p.escala !== undefined && !["linear", "abrupta"].includes(p.escala)) erros.push(`${onde}: funil com escala "${p.escala}" inválida (linear ou abrupta)`);
  // teto de largura (px na tela de 1080) da imagem em contain: recorte de poucas linhas não vira letra maior que a abertura
  if (p.largura_max !== undefined && !(Number(p.largura_max) >= 200 && Number(p.largura_max) <= 976)) erros.push(`${onde}: largura_max ${JSON.stringify(p.largura_max)} inválida (número de 200 a 976, px na tela de 1080)`);
  if (p.de_texto !== undefined && typeof p.de_texto !== "boolean") erros.push(`${onde}: de_texto ${JSON.stringify(p.de_texto)} inválido (true ou false)`);
  // grifo: faixa lime sobre a frase que prova, em px do arquivo; só em captura de página (imagem em contain)
  if (p.grifo !== undefined) {
    if (p.tipo === "print") erros.push(`${onde}: grifo não vale em print de tweet (o embed vai sem alteração); use em captura de página ("tipo": "imagem", "ajuste": "contain")`);
    else if (p.tipo !== "imagem" || p.ajuste !== "contain" || zine) erros.push(`${onde}: grifo só vale em prova "imagem" com "ajuste": "contain", fora do zine`);
    else if (!Array.isArray(p.grifo) || !p.grifo.length || p.grifo.some((g) => !["x", "y", "w", "h"].every((k) => Number.isFinite(g?.[k]) && g[k] >= 0)))
      erros.push(`${onde}: grifo precisa ser uma lista de {x, y, w, h} em px do arquivo da imagem`);
  }
  if (p.tipo === "colagem") {
    if (!zine) erros.push(`${onde}: prova colagem só vale no formato zine`);
    const ims = p.imagens || [];
    if (ims.length < 2 || ims.length > 4) erros.push(`${onde}: colagem precisa de 2 a 4 imagens (veio ${ims.length})`);
    ims.forEach((im, k) => {
      arquivo(im?.imagem, `${onde} (colagem ${k + 1})`);
      ajuste(im?.ajuste, `colagem ${k + 1}: ajuste`);
    });
  }
  ajuste(p.ajuste, "prova.ajuste");
}
for (const [papel, f] of Object.entries({ titulo: FE.titulo, corpo: FE.corpo }))
  if (!existsSync(resolve(DIR_MARCA, f.arquivo))) erros.push(`fontes_editorial.${papel}: arquivo não encontrado (${resolve(DIR_MARCA, f.arquivo)})`);
if (erros.length) sair(`roteiro inválido (${join(dir, "roteiro.json")}):\n- ${erros.join("\n- ")}`);

// ---------- fundos (spec 6.2) ----------
const slides = roteiro.slides;
const N = slides.length;
function resolverFundos() {
  if (zine) return slides.map(() => "zine");
  // respiro ou lime explícito numa posição de tinta (índice ímpar) inverte a alternância a partir do slide
  // seguinte; sem isso ficavam 3 claros seguidos (papel, respiro, papel)
  let inverte = 0;
  const f = slides.map((s, i) => {
    const n = i + 1;
    if (n === 1 && s.tipo === "capa") return s.imagem ? "foto" : "tinta";
    if (formato === "lista") {
      const fixo = { item: "tinta", resumo: "respiro", aplicacao: "papel", cta: "tinta" }[s.tipo];
      if (fixo) return fixo;
    }
    if (n === N) return "tinta";
    const x = (n + inverte) % 2 === 0 ? "papel" : "tinta";
    if ((s.fundo === "respiro" || s.fundo === "lime") && x === "tinta") {
      inverte ^= 1;
      if (n < N - 1) console.log(`nota: ${s.fundo} explícito no slide ${n}, posição de tinta: a alternância inverte a partir do ${n + 1}`);
    }
    return x;
  });
  // um respiro na posição de papel (índice par) mais perto de 0,6 × N, entre 3 e N−2 e fora da capa, do
  // aplicacao e do cta (N=8 → 4, N=9 → 6). Em posição de tinta ele fazia papel, sage, papel. Carrossel curto
  // sem posição de papel livre volta à regra antiga, round(0,6 × N), que cai em posição de tinta: aí a alternância
  // inverte a partir do slide seguinte, como no respiro explícito (N=5: papel, respiro, tinta). Na lista o respiro
  // é o resumo
  if (formato !== "lista" && !slides.some((s) => s.fundo === "respiro" || s.fundo === "lime")) {
    const pode = (r) => r >= 3 && r <= N - 2 && !["capa", "aplicacao", "cta"].includes(slides[r - 1].tipo);
    const alvo = 0.6 * N;
    let r = 0;
    for (let k = 4; k <= N - 2; k += 2) if (pode(k) && (!r || Math.abs(k - alvo) < Math.abs(r - alvo))) r = k;
    if (!r) {
      r = Math.min(Math.round(alvo), N - 2);
      while (r >= 3 && !pode(r)) r--;
      // "fundo" explícito no slide tira o respiro dele (vale só para ele): aí a alternância fica como está
      if (r >= 3 && f[r - 1] === "tinta" && !slides[r - 1].fundo)
        for (let k = r + 1; k < N; k++) f[k - 1] = f[k - 1] === "papel" ? "tinta" : "papel";
    }
    if (r >= 3) f[r - 1] = "respiro";
  }
  // fundo explícito vale só para o slide dele (a capa com foto fica com a foto)
  return f.map((x, i) => (slides[i].fundo && x !== "foto" ? slides[i].fundo : x));
}
const fundos = resolverFundos();

// ---------- recursos embutidos ----------
let sharp = null;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.log("aviso: sharp não carregou; imagens com ajuste contain saem sem ampliar além do tamanho natural, sem grifo e sem teto de largura, e a colagem com screenshot volta ao arranjo sobreposto");
}
const MIME = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };
const cache = new Map();
// devolve o data URI, a proporção largura/altura e o tamanho do arquivo (null quando não deu para medir)
async function embutir(p, rel) {
  if (/^(https?:|data:)/.test(p)) return { src: p, ar: null, w: null, h: null };
  const abs = resolve(rel, p);
  if (cache.has(abs)) return cache.get(abs);
  const buf = await readFile(abs);
  let ar = null, w = null, h = null;
  if (sharp)
    try {
      const m = await sharp(buf).metadata();
      if (m.width && m.height) [w, h] = m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height];
      if (w) ar = w / h;
    } catch {}
  const r = { src: `data:${MIME[extname(abs).toLowerCase()] || "image/png"};base64,${buf.toString("base64")}`, ar: ar && Number(ar.toFixed(4)), w, h };
  cache.set(abs, r);
  return r;
}
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// tipografia do texto do roteiro (as duas fontes têm esses glifos): aspas retas viram curvas (no Impact a reta
// parece tracinho); hífen entre letras não quebra ("e-mail" partia no fim da linha); espaço que não quebra depois
// de palavra de uma letra, entre número e "de <mês>", entre número e unidade e depois do símbolo de moeda
const MESES = "janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez";
const UNIDADES = "%|h|min|s|x|×|mil|mi|bi|tri|milhão|milhões|bilhão|bilhões|trilhão|trilhões|anos?|dias?|horas?|semanas?|meses|minutos?|segundos?|pontos?";
const tipografia = (s) =>
  String(s)
    .replace(/(^|[\s(\[{–—])"/g, "$1“").replace(/"/g, "”")
    .replace(/(^|[\s(\[{–—])'/g, "$1‘").replace(/'/g, "’")
    .replace(/(?<=\p{L})-(?=\p{L})/gu, "‑")
    .replace(/(?<![\p{L}\p{N}])([aeoàéAEOÀÉ]) /gu, "$1 ")
    .replace(new RegExp(`(\\d) de (${MESES})(?![\\p{L}])`, "giu"), "$1 de $2")
    .replace(new RegExp(`(\\d) (${UNIDADES})(?![\\p{L}\\p{N}])`, "gu"), "$1 $2")
    .replace(/(R\$|US\$|€|£) (?=\d)/g, "$1 ");
// valor numérico do comparativo: número com unidade, faixa ("1–2 bi") ou moeda; DATA: "21/out", "8/9", "out/2026"
const NUMERICO = /^[~≈<>±+\-−–]?\s*(R\$|US\$|\$|€|£)?\s*\d[\d.,]*(\s*[–-]\s*\d[\d.,]*)?\s*(%|x|×|h|min|s|k|mil|mi|bi|tri|milhão|milhões|bilhão|bilhões|trilhão|trilhões|anos?|dias?|horas?|semanas?|meses|vezes|pp)?$/iu;
const DATA = /^(\d{1,2}\/(\d{1,2}|[a-zç]{3})(\/\d{2,4})?|[a-zç]{3}\/\d{2,4})$/iu;
// **negrito**, ==destaque==, quebra de linha. A pontuação colada ao fim do destaque entra nele ("==x==." vira
// <mark>x.</mark>): fora, o respiro de 0,1 em da faixa descolava o ponto. Na capa sem faixa (texto lime) não precisa
const fmt = (s = "", semFaixa = false) =>
  esc(tipografia(s))
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(semFaixa ? /==(.+?)==()/g : /==(.+?)==([.,;:!?…]*)/g, "<mark>$1$2</mark>")
    .replace(/\n/g, "<br>");

const MIMEF = { ".woff2": ["font/woff2", "woff2"], ".woff": ["font/woff", "woff"], ".ttf": ["font/ttf", "truetype"], ".otf": ["font/otf", "opentype"] };
let cssFontes = "";
for (const f of [FE.titulo, FE.corpo]) {
  const abs = resolve(DIR_MARCA, f.arquivo);
  const [mime, tipo] = MIMEF[extname(abs).toLowerCase()] || MIMEF[".woff2"];
  // fonte variável precisa do intervalo de pesos (ex. "100 900"), senão o Chrome trava na instância padrão
  cssFontes += `@font-face{font-family:'${f.familia}';src:url(data:${mime};base64,${(await readFile(abs)).toString("base64")}) format('${tipo}');${f.pesos ? `font-weight:${f.pesos};` : ""}font-display:block}`;
}
let cssVars = `:root{--fonte-titulo:'${FE.titulo.familia}';--fonte-corpo:'${FE.corpo.familia}'${FE.titulo.caixa_alta === false ? ";--caixa-titulo:none" : ""}`;
for (const k of ["tinta", "papel", "sage", "oliva", "lime", "respiro"]) if (brand.cores?.[k]) cssVars += `;--${k}:${brand.cores[k]}`;
if (zine) cssVars += `;--zine-fundo:${Z.fundo};--zine-tinta:${Z.tinta};--zine-destaque:${Z.destaque}`;
cssVars += "}";
const css = await readFile(join(AQUI, "..", "assets", "slide.css"), "utf8");
const simbolo = brand.simbolo && existsSync(resolve(DIR_MARCA, brand.simbolo)) ? (await embutir(brand.simbolo, DIR_MARCA)).src : "";

// ---------- peças ----------
let cssSlide = ""; // CSS só deste slide (a quebra linha/coluna da colagem com screenshot)
const elementos = new Set(zine ? Z.elementos || [] : []);
let colados = 0;
const giro = () => (colados++ % 2 ? 2.5 : -2.5); // foto colada do zine: −2,5° e +2,5° alternados
const fitas = () => (elementos.has("fita") ? `<i class="fita fita-a"></i><i class="fita fita-b"></i>` : "");
const foco = (f) => (f ? ` style="object-position:${esc(f)}"` : "");
// marcadores da lista (no lugar dos quadradinhos de ✓/✕): traço de marca-texto inclinado, como o do destaque.
// "v" = traço na cor do destaque com o visto por cima; "x" = traço apagado com o xis; "seta" = seta solta
const TRACO_MT = `<path class="faixa" d="M7 9.5 43 6 39.5 27.5 3 30.5Z"/>`;
const MARCAS = {
  x: `<svg class="marca x" viewBox="0 0 46 36" aria-hidden="true">${TRACO_MT}<path class="traco" d="M16.5 11.5l13 13M29.5 11.5l-13 13"/></svg>`,
  v: `<svg class="marca v" viewBox="0 0 46 36" aria-hidden="true">${TRACO_MT}<path class="traco" d="M14 18.5l5.5 5.5 12.5-13"/></svg>`,
  seta: `<svg class="marca seta" viewBox="0 0 46 36" aria-hidden="true"><path class="traco" d="M12 18h21M26 11l7 7-7 7"/></svg>`,
};
const SETA = `<svg class="seta-inline" viewBox="0 0 34 34" aria-hidden="true"><path class="traco" d="M4 17h24M20 9l8 8-8 8"/></svg>`;
const ESTRELA = `<path d="M12 1.5l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 8.7l7.1-.6z"/>`;
const estrela = (cls, estilo) => `<svg class="estrela${cls}" viewBox="0 0 24 24" style="${estilo}" aria-hidden="true">${ESTRELA}</svg>`;
// estrelas onde nunca há texto, três arranjos que alternam por slide: na faixa do topo (y < 64) e, quando a
// prova é imagem, nas margens ao lado dela (nessa altura a coluna de texto só tem a prova)
const ESTRELAS_TOPO = [[[96, 14], [742, 22], [1036, 12]], [[22, 18], [418, 10], [880, 24]], [[1030, 20], [596, 12], [214, 22]]];
const ESTRELAS_LADO = [[["esq", "top:8%"], ["dir", "bottom:14%"]], [["dir", "top:22%"], ["esq", "bottom:6%"]], [["esq", "top:40%"], ["dir", "top:4%"]]];
const estrelasLado = (i) => (elementos.has("estrelas") ? ESTRELAS_LADO[i % 3].map(([lado, y]) => estrela(` ${lado}`, y)).join("") : "");

// prova de texto (print de tweet, imagem com .json de captura, "de_texto": true): os dados do .json ao lado da
// imagem vão para a <img> em data-* (o render.mjs grava a letra no slide em medidas.json para o QA) e, sem
// "largura_max", o teto de largura sai da letra da página: 37,5 px no slide no máximo (print: 20 px em 400 → 750)
async function provaDeTexto(p) {
  let j = null;
  if (!/^(https?:|data:)/.test(p.imagem))
    try {
      j = JSON.parse(await readFile(resolve(dir, p.imagem.replace(/\.[^./]+$/, ".json")), "utf8"));
    } catch {}
  // .json antigo do capturar_pagina.mjs: a letra da página está em fonte_css
  let letra = Number(j?.letra_pagina_px ?? j?.fonte_css), largura = Number(j?.largura_css);
  // captura: .json com a letra da página ou, nos antigos sem ela, a pista "captura" (como no qa_slides.mjs)
  const captura = (letra > 0 && largura > 0) || (Array.isArray(j?.pistas) && j.pistas.some((x) => x?.tipo === "captura"));
  const origem = p.tipo === "print" ? "print" : captura ? "captura" : p.de_texto === true ? "roteiro" : null;
  if (!origem) return null;
  if (!(letra > 0 && largura > 0) && origem === "print") [letra, largura] = [20, 400]; // print sem .json: o print_tweet.mjs tira sempre a 400 px
  const tem = letra > 0 && largura > 0;
  const d = { texto: origem, "letra-pagina": tem ? letra : null, "largura-css": tem ? largura : null, palavras: j?.palavras_visiveis, idioma: j?.idioma, cortada: j?.cortada };
  return {
    fig: ` data-texto="${origem}"`,
    img: Object.entries(d).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${esc(v)}"`).join(""),
    lmax: tem ? Math.min(976, Math.floor((37.5 * largura) / letra)) : null,
  };
}

async function prova(p, s, i) {
  if (!p) return "";
  const selo = zine && s.selo ? `<div class="selo-zine"><span>${fmt(s.selo)}</span></div>` : "";
  const titulo = p.titulo ? `<div class="titulo-grafico">${fmt(p.titulo)}</div>` : "";
  switch (p.tipo) {
    case "imagem":
    case "print": {
      const ajuste = p.ajuste || (p.tipo === "print" ? "contain" : "cover");
      const { src, ar, w, h } = await embutir(p.imagem, dir);
      // a imagem da capa (o zine monta a capa por aqui) nunca é prova de texto
      const tx = s.tipo === "capa" ? null : await provaDeTexto(p);
      const [ft, it] = [tx?.fig || "", tx?.img || ""];
      // --lmax: teto de largura da imagem em contain, no zine também (o print de tweet já tem 750 px no slide.css)
      const lmax = p.largura_max ?? tx?.lmax;
      const estilo = `--ar:${ar}${lmax ? `;--lmax:${Number(lmax)}px` : ""}`;
      if (zine) {
        const extra = selo + estrelasLado(i);
        // vinil só em foto (cover): print e screenshot (contain) perderiam texto no recorte redondo
        if (p.tipo === "imagem" && ajuste === "cover" && elementos.has("circulo") && !tx)
          return `<figure class="prova" data-tipo="${p.tipo}"><div class="vinil" style="--giro:${giro()}deg"><img src="${src}"${foco(p.foco)} alt=""></div>${extra}</figure>`;
        if (ajuste === "contain" && ar)
          return `<figure class="prova" data-tipo="${p.tipo}"${ft} style="${estilo}"><div class="colado contem" style="--giro:${giro()}deg"><img src="${src}"${it} alt="">${fitas()}</div>${extra}</figure>`;
        return `<figure class="prova" data-tipo="${p.tipo}"${ft}><div class="colado" style="--giro:${giro()}deg"><img src="${src}"${ajuste === "contain" ? ` class="inteira"` : foco(p.foco)}${it} alt="">${fitas()}</div>${extra}</figure>`;
      }
      if (ajuste === "contain") {
        if (!ar) return `<figure class="prova sem-ar" data-tipo="${p.tipo}"${ft}><img src="${src}"${it} alt="">${selo}</figure>`;
        if (!p.grifo) return `<figure class="prova contem" data-tipo="${p.tipo}"${ft} style="${estilo}"><img src="${src}"${it} alt="">${selo}</figure>`;
        // grifo: faixa lime em multiply sobre a frase que prova, em % do arquivo (a caixa .foto segue a imagem)
        const pc = (v, t) => ((100 * v) / t).toFixed(2);
        const grifos = p.grifo.map((g) => `<i class="grifo" style="left:${pc(g.x, w)}%;top:${pc(g.y, h)}%;width:${pc(g.w, w)}%;height:${pc(g.h, h)}%"></i>`).join("");
        return `<figure class="prova contem" data-tipo="${p.tipo}"${ft} style="${estilo}"><div class="foto grifada"><img src="${src}"${it} alt="">${grifos}</div>${selo}</figure>`;
      }
      return `<figure class="prova cobre" data-tipo="${p.tipo}"${ft}><img src="${src}"${foco(p.foco)}${it} alt="">${selo}</figure>`;
    }
    case "video": {
      // o slide guarda o caminho do vídeo; o render.mjs troca a capa (poster) pelo vídeo e gera o MP4.
      // Padrão contain (o vídeo inteiro). "ajuste": "cover" (com "foco") enche a caixa como a foto, e o render
      // recorta o vídeo com o mesmo foco: um trecho 16:9 em contain ficava com ~41% da altura num fato
      const abs = resolve(dir, p.video);
      const poster = join(dir, `${p.video.replace(/\.[^.]+$/, "")}-poster.jpg`);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(p.poster_em ?? 1), "-i", abs, "-frames:v", "1", "-q:v", "2", poster]);
      let { src, ar } = await embutir(poster, dir);
      const video = (img) => `<div class="foto video" data-video="${esc(abs)}">${img}</div>${selo}${estrelasLado(i)}`;
      if (p.ajuste === "cover") return `<figure class="prova cobre" data-tipo="video">${video(`<img src="${src}"${foco(p.foco)} alt="">`)}</figure>`;
      if (!ar) {
        const [w, h] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", abs]).toString().trim().split(",").map(Number);
        ar = w && h ? Number((w / h).toFixed(4)) : 16 / 9;
      }
      return `<figure class="prova contem" data-tipo="video" style="--ar:${ar}">${video(`<img src="${src}" alt="">`)}</figure>`;
    }
    case "barras": {
      // barras horizontais com comprimento proporcional ao valor (mínimo visível de 4%)
      const it = p.itens || [];
      const max = Math.max(...it.map((x) => Number(x.valor) || 0), 1);
      const n = Math.min(5, Math.max(2, it.length));
      return `<div class="prova grafico" data-tipo="barras">${titulo}<div class="barras n${n}">${it
        .map((x) => `<div class="barra${x.destaque ? " alvo" : ""}"><div class="topo"><b>${esc(x.exibir ?? String(x.valor))}</b><span>${fmt(x.rotulo || "")}</span></div><div class="trilho"><i style="width:${Math.max(4, (100 * (Number(x.valor) || 0)) / max).toFixed(1)}%"></i></div></div>`)
        .join("")}</div>${selo}</div>`;
    }
    case "funil": {
      // degraus com largura decrescente (não proporcional: a diferença de escala é o próprio número). Linear:
      // 100% a 60%, alinhado à esquerda. "escala": "abrupta": cada degrau com 55% do anterior (100, 55, 30, 17%),
      // centralizado e com o texto embaixo da faixa, para o abismo entre os degraus aparecer
      const d = p.degraus || [];
      const alvo = p.destaque ?? d.length - 1;
      const abrupta = p.escala === "abrupta";
      const col = Math.max(3, ...d.map((g) => String(g.valor || "").length)) * 0.5;
      const largura = (k) => (abrupta ? 100 * 0.55 ** k : d.length > 1 ? 100 - (k * 40) / (d.length - 1) : 100).toFixed(1);
      return `<div class="prova grafico" data-tipo="funil">${titulo}<div class="funil${abrupta ? " abrupta" : ""}" style="--col:${col.toFixed(2)}em">${d
        .map((g, k) => `<div class="degrau${k === alvo ? " alvo" : ""}" style="${abrupta ? "--w" : "width"}:${largura(k)}%"><b>${esc(g.valor)}</b><span>${fmt(g.texto || "")}</span></div>`)
        .join("")}</div>${selo}</div>`;
    }
    case "comparativo": {
      const c = p.colunas || [];
      // valor com letras ("estáveis", "Só EUA") sai a 60% do numérico (.valor.palavra), para não pesar como "−13%";
      // número com unidade, faixa, moeda e data ("21/out") contam como número. Na conta de largura, o valor em
      // palavra pesa 0,6 por caractere
      const palavra = (v) => !NUMERICO.test(v) && !DATA.test(v);
      const peso = (x) => (palavra(String(x.valor || "").trim()) ? 0.6 : 1);
      const l = Math.max(3, ...c.map((x) => peso(x) * Math.max(0, ...String(x.valor || "").split(/\s+/).map((w) => w.length))));
      // --c: caracteres do maior valor inteiro (empilhado, o valor fica numa linha só)
      const cc = Math.max(3, ...c.map((x) => peso(x) * String(x.valor || "").length));
      return `<div class="prova grafico" data-tipo="comparativo">${titulo}<div class="colunas n${c.length}" style="--cols:${Math.max(1, c.length)};--l:${+l.toFixed(2)};--c:${+cc.toFixed(2)}">${c
        .map((x) => `<div class="coluna${x.vence ? " vence" : ""}">${x.titulo ? `<h3>${fmt(x.titulo)}</h3>` : ""}${x.valor ? `<div class="caixa-valor"><b class="valor${peso(x) < 1 ? " palavra" : ""}">${esc(tipografia(x.valor))}</b></div>` : ""}${x.texto ? `<p>${fmt(x.texto)}</p>` : ""}</div>`)
        .join("")}</div>${selo}</div>`;
    }
    case "colagem": {
      const ims = (p.imagens || []).slice(0, 4);
      const emb = [];
      for (const im of ims) emb.push(await embutir(im.imagem, dir));
      // screenshot ("ajuste": "contain") nunca vira o vinil
      const vinil = (k) => k === 0 && elementos.has("circulo") && ims[k].ajuste !== "contain";
      if (ims.some((im) => im.ajuste === "contain") && emb.every((e) => e.ar)) {
        // com screenshot, papéis na proporção de cada imagem e sem sobrepor (.mural no slide.css): no arranjo
        // sobreposto o papel de cima cortava o fim das linhas do screenshot. Três ou quatro vão em grade 2×2
        const ars = emb.map((e, k) => (vinil(k) ? 1 : e.ar));
        let mural = `<div class="mural grade">`;
        if (ars.length === 2) {
          // dois: a coluna vale a partir da altura de prova em que dá mais área de imagem que a linha (mesmas
          // contas do .mural no slide.css, com a prova na largura útil de 976 px)
          const S = ars[0] + ars[1];
          const T = 1 / ars[0] + 1 / ars[1];
          const linha = (H) => Math.max(0, Math.min(H - 80, (976 - 136) / S)) ** 2 * S;
          const coluna = (H) => Math.max(0, Math.min(976 - 80, (H - 160) / T)) ** 2 * T;
          let quebra = 0;
          for (let H = 200; H <= 1400 && !quebra; H++) if (coluna(H) > linha(H)) quebra = H;
          if (quebra) cssSlide += `@container prova (min-height:${quebra}px){.mural{--col:1;flex-direction:column}}`;
          mural = `<div class="mural" style="--s:${S.toFixed(4)};--t:${T.toFixed(4)}">`;
        }
        const h = ims
          .map((im, k) =>
            vinil(k)
              ? `<div class="vinil" style="--giro:${giro()}deg;--ar:1"><img src="${emb[k].src}"${foco(im.foco)} alt=""></div>`
              : `<div class="colado" style="--giro:${giro()}deg;--ar:${ars[k]}"><img src="${emb[k].src}" alt="">${fitas()}</div>`
          )
          .join("");
        return `<figure class="prova colagem inteira n${ars.length}" data-tipo="colagem">${mural}${h}</div>${selo}${estrelasLado(i)}</figure>`;
      }
      // só fotos (ou sem a medida do sharp): arranjo sobreposto
      let h = "";
      for (const [k, im] of ims.entries()) {
        const { src } = emb[k];
        const inteira = im.ajuste === "contain";
        h += vinil(k)
          ? `<div class="vinil c1" style="--giro:${giro()}deg"><img src="${src}"${foco(im.foco)} alt=""></div>`
          : `<div class="colado c${k + 1}" style="--giro:${giro()}deg"><img src="${src}"${inteira ? ` class="inteira"` : foco(im.foco)} alt="">${fitas()}</div>`;
      }
      return `<figure class="prova colagem n${ims.length}" data-tipo="colagem">${h}${selo}${estrelasLado(i)}</figure>`;
    }
  }
  return "";
}

// crédito(s) da prova e fonte do dado, impressos como vieram ("Foto: …", "Fonte: …")
function rodape(s) {
  const p = s.prova || {};
  const c = p.tipo === "colagem" ? (p.imagens || []).map((im) => im.credito) : [p.credito];
  if (zine && s.tipo === "capa") c.push(s.credito);
  return [...new Set([...c, s.fonte].filter(Boolean))].map(esc).join(" · ");
}

async function slide(s, i) {
  cssSlide = "";
  const n = i + 1;
  const fundo = fundos[i];
  const classes = [`fundo-${fundo}`];
  let fora = "";
  let miolo = "";
  let rod = rodape(s);
  if (s.tipo === "capa") {
    // o @ fica no pé da capa, ao lado do símbolo da marca (não numa pílula acima do título).
    // No zine o símbolo vira máscara na tinta do tema (o lime some no fundo claro)
    const marca = !simbolo ? "" : zine ? `<i class="simbolo" style="-webkit-mask-image:url(${simbolo});mask-image:url(${simbolo})"></i>` : `<img class="simbolo" src="${simbolo}" alt="">`;
    const assinatura = `<div class="assinatura">${marca}<span>@${esc(brand.handle || "")}</span></div>`;
    const titulo = `<div class="titulo-capa">${fmt(s.texto, !zine)}</div>`; // div: o título de 104 px é do slide, não de página web
    if (!s.imagem) classes.push("capa-tipografica");
    if (zine) {
      // capa do zine: imagem colada (vinil se "circulo"), título na tinta do tema, sem degradê; crédito no pé
      miolo = `${s.imagem ? await prova({ tipo: "imagem", imagem: s.imagem, foco: s.foco, ajuste: s.ajuste }, s, i) : ""}${titulo}`;
      if (s.selo && !s.imagem) miolo += `<div class="selo-zine solto"><span>${fmt(s.selo)}</span></div>`;
      rod = `${assinatura}${rod ? `<span class="credito">${rod}</span>` : ""}`;
    } else {
      if (s.imagem) {
        const { src } = await embutir(s.imagem, dir);
        fora = `<img class="capa-foto" src="${src}" style="object-position:${esc(s.foco || "50% 30%")}" alt=""><div class="capa-degrade"></div>`;
        if (s.credito) fora += `<div class="credito-capa">${esc(s.credito)}</div>`;
      }
      miolo = titulo;
      rod = assinatura;
    }
  } else {
    const pr = await prova(s.prova, s, i);
    const p = (cls, t) => (t ? `<p class="${cls}">${fmt(t)}</p>` : "");
    switch (s.tipo) {
      case "fato":
      case "aplicacao":
        miolo = `${p("abertura", s.abertura)}${pr}${p("corpo", s.corpo)}`;
        break;
      case "numero":
        miolo = `<div class="marco"><div class="numero">${esc(s.numero)}</div>${p("subtitulo", s.subtitulo)}</div>${p("corpo", s.corpo)}${pr}`;
        break;
      case "tese": {
        const lista = (s.lista || []).map((it) => (typeof it === "string" ? { marca: "seta", texto: it } : it));
        miolo = `<h2 class="manchete">${fmt(s.manchete)}</h2>${p("corpo", s.corpo)}${lista.length ? `<ul class="lista">${lista.map((it) => `<li>${MARCAS[it.marca || "seta"]}<span>${fmt(it.texto)}</span></li>`).join("")}</ul>` : ""}${pr}`;
        break;
      }
      case "item":
        miolo = `<h2 class="titulo-item">${fmt(s.titulo)}</h2>${pr}${p("licao", s.licao)}`;
        break;
      case "resumo": {
        // grade de 3 colunas (nome, seta, lição): a 2ª linha da lição recua até o começo dela, não volta para
        // baixo do nome; item sem lição ocupa a linha toda
        const itens = (s.itens || []).map((it) => (typeof it === "string" ? { nome: it } : it));
        miolo = `<h2 class="manchete">${fmt(s.titulo || "Resumindo")}</h2><ul class="resumo">${itens.map((it) => (it.licao ? `<li><strong>${fmt(it.nome)}</strong>${SETA}<span>${fmt(it.licao)}</span></li>` : `<li><strong class="so">${fmt(it.nome)}</strong></li>`)).join("")}</ul>${pr}`;
        break;
      }
      case "cta":
        miolo = `<h2 class="manchete">${fmt(s.texto)}</h2>${p("apoio", s.apoio)}`;
        break;
    }
    if (zine && s.selo && !pr) miolo += `<div class="selo-zine solto"><span>${fmt(s.selo)}</span></div>`;
  }
  // 2 no topo quando a prova de imagem já levou 2 nas margens; 3 quando não há
  const comLado = miolo.includes(`class="estrela`);
  const estrelas = elementos.has("estrelas")
    ? ESTRELAS_TOPO[i % 3].slice(0, comLado ? 2 : 3).map(([x, y]) => estrela("", `left:${x}px;top:${y}px`)).join("")
    : "";
  const progresso = `<div class="progresso" aria-hidden="true"><div class="trilho"><i style="width:${((100 * n) / N).toFixed(2)}%"></i></div><span class="n">${n}/${N}</span></div>`;
  return `<!doctype html><html lang="${esc(IDIOMA)}"><head><meta charset="utf-8">
<style>${cssFontes}${css}${cssVars}${cssSlide}</style></head>
<body class="${classes.join(" ")} tipo-${s.tipo} formato-${formato}">
<main class="slide" data-n="${n}" data-total="${N}">${fora}<section class="conteudo">${miolo}</section><footer class="rodape">${rod}</footer>${progresso}${estrelas}</main></body></html>`;
}

// limpa slides de uma rodada anterior com mais slides
for (const f of await readdir(dir)) if (/^slide-\d+\.html$/.test(f)) await unlink(join(dir, f));
for (const [i, s] of slides.entries()) await writeFile(join(dir, `slide-${String(i + 1).padStart(2, "0")}.html`), await slide(s, i));
if (roteiro.legenda) await writeFile(join(dir, "legenda.txt"), roteiro.legenda);
console.log(`ok: ${N} slides em ${dir} (editorial, formato ${formato}; fundos: ${fundos.join(",")})`);
