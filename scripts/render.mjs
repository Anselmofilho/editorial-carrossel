// Renderiza cada slide-NN.html de uma pasta em PNG (mestre) e JPEG (para postar).
// Layout desenhado em 1080×1350 (4:5), exportado com device scale factor 2 → 2160×2700.
// Uso: node render.mjs <pasta-dos-slides> [só-estes: 01,03]
// Saída: <pasta>/png/slide-NN.png e <pasta>/jpg/slide-NN.jpg
// Slide do tipo "video": além do JPG (capa), gera <pasta>/mp4/slide-NN.mp4 (1080×1350, o vídeo
// tocando dentro do card) e <pasta>/mp4/sequencia.mp4: o carrossel todo em vídeo vertical 9:16, para
// o TikTok, que não mistura foto e vídeo no mesmo post (refeita também no render filtrado).
// Sem filtro, apaga png/jpg/mp4 de slides que não existem mais. A pasta mp4/ só existe quando há vídeo.
// Roteiro editorial: grava <pasta>/png/medidas.json (caixa e peça da prova de cada slide, em px da tela
// de 1080×1350; na prova de texto, também a letra dela no slide em "texto") e no fim roda o qa_slides.mjs que fica ao lado deste script (se existir), que grava
// <pasta>/qa.json.
import { chromium } from "playwright-core";
import { readdir, mkdir, rm, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { IDIOMA } from "./lingua.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const [dir, so] = process.argv.slice(2);
if (!dir) {
  console.error("uso: node render.mjs <pasta-dos-slides> [01,03]");
  process.exit(2);
}
const base = resolve(dir);
const filtro = so ? new Set(so.split(",").map((s) => s.padStart(2, "0"))) : null;
const todosHtml = (await readdir(base)).filter((f) => /^slide-\d+\.html$/.test(f));
const slides = todosHtml.filter((f) => !filtro || filtro.has(f.match(/\d+/)[0].padStart(2, "0"))).sort();
if (!slides.length) {
  console.error("nenhum slide-NN.html na pasta");
  process.exit(2);
}
let roteiro = null;
try {
  roteiro = JSON.parse(await readFile(join(base, "roteiro.json"), "utf8"));
} catch {}
const editorial = roteiro?.visual === "editorial";
await mkdir(join(base, "png"), { recursive: true });
await mkdir(join(base, "jpg"), { recursive: true });
// mp4/ nasce no primeiro slide de vídeo; vazia, some no fim
const MP4 = join(base, "mp4");

// alvo da prova por tipo de slide (fração da altura): verificacao.prova_altura_por_tipo do dom-digital.json,
// com estes valores quando a chave falta. Tipo sem alvo (item, resumo): piso de 40%
const ALVO = { fato: [0.55, 0.62], aplicacao: [0.55, 0.62], numero: [0.45, 0.55], tese: [0.45, 0.55] };
try {
  Object.assign(ALVO, JSON.parse(await readFile(join(AQUI, "..", "references", "formatos", "dom-digital.json"), "utf8")).verificacao?.prova_altura_por_tipo);
} catch {}

// lote inteiro: some o png/jpg/mp4 de slide que não existe mais (o carrossel encolheu)
if (!filtro) {
  const vivos = new Set(todosHtml.map((f) => Number(f.match(/\d+/)[0])));
  for (const sub of ["png", "jpg", "mp4"].filter((s) => existsSync(join(base, s))))
    for (const f of await readdir(join(base, sub))) {
      const m = f.match(new RegExp(`^slide-(\\d+)\\.${sub}$`));
      if (m && !vivos.has(Number(m[1]))) {
        await rm(join(base, sub, f));
        console.log(`apagado: ${sub}/${f} (não há mais slide-${m[1]}.html)`);
      }
    }
}

// sharp (opcional) só para a guarda contra a falha de pintura
let sharp = null;
try {
  sharp = (await import("sharp")).default;
} catch (e) {
  console.log(`aviso: sharp não carregou (${e.message.split("\n")[0]}); a guarda contra falha de pintura fica desligada`);
}
// Falha rara do Chrome sem janela (22/out): pinta o topo no lugar da base. Compara a faixa y 1290–1345
// com a faixa y 0–55: iguais e não lisas = captura ruim. No editorial a base sempre tem a barra de
// progresso, então base lisa também é captura ruim. JPEG compara com tolerância.
async function pinturaRuim(buf, jpeg) {
  if (!sharp) return false;
  const { width, height } = await sharp(buf).metadata();
  const k = height / 1350;
  const faixa = (y) => sharp(buf).extract({ left: 0, top: Math.round(y * k), width, height: Math.round(55 * k) }).removeAlpha().raw().toBuffer();
  const [topo, baixo] = await Promise.all([faixa(0), faixa(1290)]);
  const tol = jpeg ? 12 : 0;
  const lisa = (b) => {
    for (let i = 3; i < b.length; i++) if (Math.abs(b[i] - b[i % 3]) > tol) return false;
    return true;
  };
  let dif = 0;
  for (let i = 0; i < topo.length; i += 3)
    if (Math.abs(topo[i] - baixo[i]) > tol || Math.abs(topo[i + 1] - baixo[i + 1]) > tol || Math.abs(topo[i + 2] - baixo[i + 2]) > tol) dif++;
  const iguais = dif <= (jpeg ? (topo.length / 3) * 0.002 : 0);
  return (iguais && !lisa(topo)) || (editorial && lisa(baixo));
}
async function capturar(page, opcoes, jpeg) {
  let buf = await page.screenshot(opcoes);
  for (let t = 0; t < 2 && (await pinturaRuim(buf, jpeg)); t++) {
    await page.waitForTimeout(300);
    buf = await page.screenshot(opcoes);
  }
  return { buf, ruim: await pinturaRuim(buf, jpeg) };
}

// CHROME_PATH points to a Chromium (e.g. Playwright's, on a server); without it, the installed Google Chrome is used
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), headless: true });
const problemas = [];
const avisos = [];
const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a], { stdio: ["ignore", "ignore", "inherit"] });
const duracao = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim());
let fundoCor = "#000000";
const cores = {};
const corDoSlide = (page) =>
  page.evaluate(() => {
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = getComputedStyle(document.querySelector(".slide")).backgroundColor;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  });
const temVideo = async () => existsSync(MP4) && (await readdir(MP4)).some((f) => /^slide-\d+\.mp4$/.test(f));
// porcentagem com uma casa no formato do idioma do carrossel (39,8% em pt-BR, 39.8% em en)
const PCT = new Intl.NumberFormat(IDIOMA, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const medidas = {}; // png/medidas.json (editorial), por número do slide
try {
  for (const f of slides) {
    // contexto novo por slide: nada de estado vazando entre slides
    const ctx = await browser.newContext({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(join(base, f)).href, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    // texto que estoura a área do slide = slide quebrado
    const estouro = await page.evaluate(() =>
      [...document.querySelectorAll("body *")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.width && (r.right > 1081 || r.bottom > 1351 || el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow === "hidden");
      })
    );
    // mede os descendentes visíveis (não a caixa, que fica no lugar enquanto o texto vaza):
    // editorial = área 52–1028 × 64–1278 e nada na zona da barra; v1 = nada por cima do cabeçalho
    const m = await page.evaluate(() => {
      const vis = (el) => {
        const cs = getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
      };
      const nome = (el) => (el.classList.length ? "." + [...el.classList].join(".") : el.tagName.toLowerCase());
      // texto e elemento inline contam pela linha, não pela caixa da fonte: com entrelinha apertada
      // (Impact a 0,9) a caixa da fonte passa ~16% acima e abaixo da linha sem ter tinta ali
      const linha = (el, r) => {
        const d = Math.max(0, (r.height - (parseFloat(getComputedStyle(el).lineHeight) || r.height)) / 2);
        return { top: r.top + d, bottom: r.bottom - d, left: r.left, right: r.right, width: r.width, height: r.height - 2 * d };
      };
      const rects = (raiz) => {
        const out = [];
        for (const el of raiz.querySelectorAll("*")) {
          // estrela do zine fica na margem de propósito (ao lado da prova, onde não há texto)
          if (!vis(el) || el.closest(".estrela")) continue;
          const cs = getComputedStyle(el);
          if (cs.display === "inline") {
            // conta o conteúdo, sem o padding: a faixa do destaque passa 0,1 em do texto dos dois lados
            // (com box-decoration-break: clone, em cada pedaço; sem ele, só no primeiro e no último)
            const clone = (cs.getPropertyValue("box-decoration-break") || cs.getPropertyValue("-webkit-box-decoration-break")) === "clone";
            const pe = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
            const pd = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
            const rs = [...el.getClientRects()].filter((r) => r.width && r.height);
            rs.forEach((r, k) => {
              const left = r.left + (clone || k === 0 ? pe : 0);
              const right = r.right - (clone || k === rs.length - 1 ? pd : 0);
              out.push([el, linha(el, { top: r.top, bottom: r.bottom, left, right, width: right - left, height: r.height })]);
            });
            continue;
          }
          const r = el.getBoundingClientRect();
          if (r.width && r.height) out.push([el, r]);
        }
        const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const t = w.currentNode;
          if (!t.textContent.trim() || !vis(t.parentElement)) continue;
          const rg = document.createRange();
          rg.selectNodeContents(t);
          for (const r of rg.getClientRects()) if (r.width && r.height) out.push([t.parentElement, linha(t.parentElement, r)]);
        }
        return out;
      };
      const fora = [];
      const perfil = document.querySelector(".perfil");
      if (perfil) {
        const topo = perfil.getBoundingClientRect().bottom;
        for (const raiz of document.querySelectorAll(".conteudo"))
          for (const [el, r] of rects(raiz)) if (r.top < topo + 8) fora.push(`${nome(el)} invade o cabeçalho (topo ${Math.round(r.top)}, cabeçalho até ${Math.round(topo)})`);
        return { fora: [...new Set(fora)] };
      }
      const L = { topo: 64, base: 1278, esq: 52, dir: 1028 };
      const rod = document.querySelector(".rodape");
      const rr = rod && vis(rod) ? rod.getBoundingClientRect() : null;
      const baseConteudo = rr && rr.height ? rr.top : L.base;
      for (const raiz of document.querySelectorAll(".conteudo, .rodape")) {
        const limite = raiz.classList.contains("conteudo") ? baseConteudo : L.base;
        for (const [el, r] of rects(raiz)) {
          const q = [];
          // 1,5 px de folga: o Chrome arredonda ascendente e descendente da fonte para pixel inteiro
          if (r.top < L.topo - 1.5) q.push(`topo ${Math.round(r.top)} < ${L.topo}`);
          if (r.bottom > limite + 1.5) q.push(`base ${Math.round(r.bottom)} > ${Math.round(limite)}${limite === L.base ? "" : " (encosta no rodapé)"}`);
          if (r.right > L.dir + 1.5) q.push(`direita ${Math.round(r.right)} > ${L.dir}`);
          if (r.left < L.esq - 1.5) q.push(`esquerda ${Math.round(r.left)} < ${L.esq}`);
          if (q.length) fora.push(`${nome(el)} ${q.join(", ")}`);
        }
      }
      // o que está dentro da prova tem de caber nela (a fita do zine pode passar um pouco)
      for (const pv of document.querySelectorAll(".prova")) {
        const P = pv.getBoundingClientRect();
        const r = rects(pv).find(([el, r]) => !el.closest(".fita") && (r.top < P.top - 2 || r.bottom > P.bottom + 2 || r.left < P.left - 2 || r.right > P.right + 2));
        if (r) fora.push(`${nome(r[0])} não cabe na prova (${Math.round(P.height)} px de altura)`);
      }
      // altura da prova = da primeira à última peça visível dela, não a caixa: a .prova pega todo o espaço
      // entre os textos (flex:1), e imagem em contain, comparativo e gráfico no tamanho máximo ficam no meio
      // dela com faixas vazias em volta. No gráfico, título + bloco do gráfico, sem o vão entre os dois (um
      // título no topo e 2 barras no meio mediam 50% com 37% de barra). Sem peça conhecida, vale a caixa
      const R = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
      const pv = document.querySelector(".prova");
      let prova = null, caixa = null, caixaR = null, pecaR = null, capada = false;
      if (pv) {
        const P = pv.getBoundingClientRect();
        const grafico = pv.classList.contains("grafico");
        let topo = Infinity, base = -Infinity, esq = Infinity, dir = -Infinity, titulo = null;
        for (const el of pv.querySelectorAll(":scope > img, :scope > .foto, :scope > .colado, :scope > .vinil, .mural > .colado, .mural > .vinil, :scope > .titulo-grafico, :scope > .colunas, .barras .topo, .barras .trilho, .funil:not(.abrupta) > .degrau, .funil.abrupta .degrau > *")) {
          const r = el.getBoundingClientRect();
          if (!vis(el) || !r.width || !r.height) continue;
          [esq, dir] = [Math.min(esq, r.left), Math.max(dir, r.right)];
          if (grafico && el.matches(".titulo-grafico")) titulo = r;
          else [topo, base] = [Math.min(topo, r.top), Math.max(base, r.bottom)];
        }
        caixa = P.height / 1350;
        caixaR = R(P);
        const bloco = topo < base ? Math.max(0, Math.min(base, P.bottom) - Math.max(topo, P.top)) : titulo ? 0 : P.height;
        prova = (bloco + (titulo ? titulo.height : 0)) / 1350;
        const [t0, b0] = [Math.min(topo, titulo?.top ?? Infinity), Math.max(base, titulo?.bottom ?? -Infinity)];
        if (t0 < b0) pecaR = R({ left: esq, top: t0, width: dir - esq, height: b0 - t0 });
        // imagem parada no teto de largura (print de tweet a 750 px, "largura_max"): está no maior tamanho legível.
        // No zine é a imagem do papel colado; vale a largura de layout (a computada), sem o giro de ±2,5° do papel,
        // que alarga a caixa do getBoundingClientRect
        const im = pv.querySelector(":scope.contem > img, :scope.contem > .foto, :scope > .colado.contem > img");
        const lmax = im ? parseFloat(getComputedStyle(im).getPropertyValue("--lmax")) : NaN;
        capada = lmax < P.width - 2 && Math.abs(parseFloat(getComputedStyle(im).width) - lmax) < 1.5;
      }
      const t = document.querySelector(".titulo-capa");
      const linhas = t ? Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) : 0;
      const imagens = [...document.querySelectorAll(".prova img, .capa-foto")].filter((el) => vis(el) && el.getBoundingClientRect().width).map((el) => R(el.getBoundingClientRect()));
      // prova de texto (data-* do montar_slides.mjs, vindos do .json da captura): letra no slide = letra da página ×
      // largura com que a imagem aparece ÷ largura css da captura. Conta exata, sem OCR. A largura que aparece é a
      // de layout (sem o giro do zine) e, em cover ou contain dentro da caixa, a do conteúdo, não a da caixa
      let texto = null;
      const ti = document.querySelector(".prova img[data-texto]");
      const lp = parseFloat(ti?.dataset.letraPagina), lc = parseFloat(ti?.dataset.larguraCss);
      if (ti && lp > 0 && lc > 0 && ti.naturalWidth) {
        const [w, h, nw, nh] = [ti.clientWidth, ti.clientHeight, ti.naturalWidth, ti.naturalHeight];
        const fit = getComputedStyle(ti).objectFit;
        const k = fit === "cover" ? Math.max(w / nw, h / nh) : fit === "contain" ? Math.min(w / nw, h / nh) : w / nw;
        const palavras = parseInt(ti.dataset.palavras, 10);
        texto = {
          letra_px: Math.round((10 * lp * nw * k) / lc) / 10, palavras: Number.isFinite(palavras) ? palavras : null,
          idioma: ti.dataset.idioma || null, cortada: ti.dataset.cortada === "true" ? true : ti.dataset.cortada === "false" ? false : null,
        };
      }
      return {
        fora: [...new Set(fora)], prova, caixa, capa: !!document.querySelector(".tipo-capa"), linhas,
        tipo: (document.body.className.match(/\btipo-(\w+)/) || [])[1] || null, provaTipo: pv?.dataset.tipo || null, caixaR, pecaR, imagens, capada, texto,
      };
    });
    const nome = f.replace(".html", "");
    if (estouro || m.fora.length) problemas.push(m.fora.length ? `${nome} (${m.fora.slice(0, 3).join("; ")}${m.fora.length > 3 ? `; +${m.fora.length - 3}` : ""})` : `${nome} (algo passa da tela ou fica cortado)`);
    if (m.linhas > 4) avisos.push(`${nome}: título da capa com ${m.linhas} linhas (máximo 4); encurte o texto`);
    // porcentagem com uma casa e comparação sem arredondar (39,8% não passa por 40%); a caixa só aparece
    // quando difere da prova. Texto demais = a caixa fica abaixo do piso do tipo ou a peça já enche a caixa:
    // sobra de até 2% da altura (~27 px, a margem do título do gráfico) ou peça limitada pela altura (sobra
    // mais dos lados que em cima e embaixo: imagem alta em contain, papel colado do zine com a margem de 88 px,
    // vinil). Aí só cortando texto a prova cresce. Senão sobra caixa vazia, e o remédio é a prova
    const pc = (x) => PCT.format(x);
    const naCaixa = m.caixa != null && pc(m.caixa) !== pc(m.prova);
    const alvo = ALVO[m.tipo];
    // no teto de largura a prova não cresce mais: vale só o piso geral de 40%
    const piso = alvo && !m.capada ? alvo[0] : 0.4;
    const pelaAltura = !m.capada && m.caixaR && m.pecaR && m.caixaR.h - m.pecaR.h < m.caixaR.w - m.pecaR.w;
    const cheia = m.caixa < piso || m.caixa - m.prova <= 0.02 || pelaAltura;
    const vazia = m.provaTipo === "video" ? `o resto da caixa fica vazio: ponha o vídeo em "ajuste": "cover" (com "foco") ou troque de prova` : "o resto da caixa fica vazio: aumente a prova (imagem mais alta, recortada ou em cover; no gráfico, mais itens só da mesma série) ou troque de prova";
    if (m.prova !== null && m.prova !== undefined && !m.capa && m.prova < piso)
      avisos.push(`${nome}: prova com ${pc(m.prova)} da altura (${alvo && !m.capada ? `alvo do ${m.tipo}: ${alvo.map((x) => Math.round(x * 100)).join("–")}%` : "mínimo 40%"})${naCaixa ? ` numa caixa de ${pc(m.caixa)}` : ""}; ${cheia ? "texto demais no slide: corte texto para a caixa crescer" : vazia}`);
    if (editorial)
      medidas[Number(nome.match(/\d+/)[0])] = {
        tipo: m.tipo, prova_tipo: m.provaTipo, caixa: m.caixaR, peca: m.pecaR, imagens: m.imagens,
        prova: m.prova == null ? null : Number(m.prova.toFixed(4)), caixa_frac: m.caixa == null ? null : Number(m.caixa.toFixed(4)), alvo: alvo || null, no_teto_de_largura: m.capada,
        ...(m.texto ? { texto: m.texto } : {}),
      };
    const png = await capturar(page, { type: "png" }, false);
    await writeFile(join(base, "png", `${nome}.png`), png.buf);
    const jpg = await capturar(page, { type: "jpeg", quality: 92 }, true);
    await writeFile(join(base, "jpg", `${nome}.jpg`), jpg.buf);
    if (png.ruim || jpg.ruim) avisos.push(`${nome}: a base do slide repetiu o topo mesmo depois de 2 recapturas (falha de pintura do Chrome); renderize este slide de novo e abra o PNG`);
    // cor do .slide (o pad da sequência 9:16 usa a cor de cada slide no editorial)
    fundoCor = cores[nome] = await corDoSlide(page);
    const box = await page.evaluate(() => {
      const v = document.querySelector(".foto.video");
      if (!v) return null;
      const img = v.querySelector("img");
      const r = img.getBoundingClientRect();
      // corte do vídeo com o foco do pôster ("foco" = object-position, no "ajuste": "cover"): fração da sobra,
      // 0 = encostado no começo. No contain a caixa tem a proporção do vídeo, não sobra nada e o corte fica no meio
      const s = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
      const sobra = [img.naturalWidth * s - r.width, img.naturalHeight * s - r.height];
      const pos = getComputedStyle(img).objectPosition.split(" ");
      const fr = (t = "", k) => (!(sobra[k] >= 1) ? 0.5 : t.endsWith("%") ? parseFloat(t) / 100 : t.endsWith("px") ? Math.min(1, Math.max(0, -parseFloat(t) / sobra[k])) : 0.5);
      // o que fica por cima do vídeo (selo e estrela do zine) sai do fundo e volta numa camada depois dele
      for (const el of document.querySelectorAll(".selo-zine, .estrela")) {
        const q = el.getBoundingClientRect();
        if (q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom) el.classList.add("sobre-video");
      }
      return {
        src: v.dataset.video, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width / 2) * 2, h: Math.round(r.height / 2) * 2, raio: parseFloat(getComputedStyle(v).borderTopLeftRadius) - 2,
        fx: fr(pos[0], 0), fy: fr(pos[1], 1), topo: !!document.querySelector(".sobre-video"),
      };
    });
    if (box) {
      // fundo = o slide sem a capa do vídeo; o vídeo entra por cima, com os cantos arredondados
      const tmp = join(base, "mp4", "tmp");
      await mkdir(tmp, { recursive: true });
      await page.evaluate(() => {
        document.querySelector(".foto.video img").style.visibility = "hidden";
        for (const el of document.querySelectorAll(".sobre-video")) el.style.visibility = "hidden";
      });
      await page.screenshot({ path: join(tmp, "fundo.png"), type: "png" });
      if (box.topo) {
        // camada de cima: só o que fica sobre o vídeo, em fundo transparente e já em 1080×1350 (scale "css": o
        // Chrome reduz com o alfa pré-multiplicado, sem borda escura). Sem ela o vídeo cobria o selo no MP4, e o
        // post saía diferente do PNG aprovado
        await page.addStyleTag({ content: "*{visibility:hidden!important}.sobre-video,.sobre-video *{visibility:visible!important}" });
        await page.screenshot({ path: join(tmp, "topo.png"), type: "png", omitBackground: true, scale: "css" });
      }
      const { w, h, raio: R } = box;
      const corte = box.fx === 0.5 && box.fy === 0.5 ? "" : `:(iw-ow)*${+box.fx.toFixed(4)}:(ih-oh)*${+box.fy.toFixed(4)}`;
      ff("-f", "lavfi", "-i", `color=black:s=${w}x${h}`, "-frames:v", "1", "-vf", `format=gray,geq=lum='if(gt(abs(X-W/2),W/2-${R})*gt(abs(Y-H/2),H/2-${R}),if(lte(hypot(abs(X-W/2)-(W/2-${R}),abs(Y-H/2)-(H/2-${R})),${R}),255,0),255)'`, join(tmp, "mascara.png"));
      ff("-loop", "1", "-i", join(tmp, "fundo.png"), "-i", box.src, "-loop", "1", "-i", join(tmp, "mascara.png"), ...(box.topo ? ["-loop", "1", "-i", join(tmp, "topo.png")] : []),
        "-filter_complex", `[0]scale=1080:1350[bg];[1]fps=30,scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}${corte},format=yuva420p[v];[2]format=gray[m];[v][m]alphamerge=shortest=1[vm];[bg][vm]overlay=${box.x}:${box.y}:shortest=1${box.topo ? "[b];[b][3]overlay=0:0:shortest=1" : ""},format=yuv420p`,
        "-t", String(duracao(box.src)), "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-movflags", "+faststart", "-an", join(base, "mp4", `${nome}.mp4`));
      await rm(tmp, { recursive: true });
      console.log(`ok: ${nome}.mp4 (${duracao(join(base, "mp4", `${nome}.mp4`)).toFixed(1)} s)`);
    } else if (existsSync(join(base, "mp4", `${nome}.mp4`))) {
      // o slide deixou de ser vídeo: o mp4 velho subiria no lugar da foto
      await rm(join(base, "mp4", `${nome}.mp4`));
      console.log(`apagado: mp4/${nome}.mp4 (o slide não é mais vídeo)`);
    }
    await ctx.close();
    console.log(`ok: ${nome}${editorial && m.prova ? ` (prova ${pc(m.prova)} da altura${naCaixa ? `, caixa ${pc(m.caixa)}` : ""})` : ""}`);
  }
  // render filtrado também refaz a sequência 9:16 (senão ela fica com o slide velho e vai para o TikTok):
  // no editorial, lê a cor dos slides que não foram renderizados agora
  if (filtro && editorial && (await temVideo()))
    for (const f of todosHtml) {
      const nome = f.replace(".html", "");
      if (cores[nome]) continue;
      const page = await browser.newPage();
      await page.goto(pathToFileURL(join(base, f)).href);
      cores[nome] = await corDoSlide(page);
      await page.close();
    }
} finally {
  await browser.close();
}
// carrossel inteiro em vídeo 9:16 (TikTok): foto fica 3 s na tela, o slide de vídeo toca inteiro.
// Editorial: cada slide com a própria cor no pad e a 120 px do topo (sobram 450 px para a legenda do
// TikTok). v1: centralizado (285 px) com a cor do slide, como antes. Sai dos jpg/ e mp4/ que estão na
// pasta, com ou sem filtro.
if (await temVideo()) {
  const todos = (await readdir(join(base, "jpg"))).filter((f) => /^slide-\d+\.jpg$/.test(f)).sort();
  const ent = [], fil = [];
  todos.forEach((f, i) => {
    const mp4 = join(base, "mp4", f.replace(".jpg", ".mp4"));
    if (existsSync(mp4)) ent.push("-i", mp4);
    else ent.push("-loop", "1", "-t", "3", "-framerate", "30", "-i", join(base, "jpg", f));
    const cor = editorial ? cores[f.replace(".jpg", "")] || fundoCor : fundoCor;
    fil.push(`[${i}]scale=1080:1350,fps=30,format=yuv420p,pad=1080:1920:0:${editorial ? 120 : 285}:${cor},setsar=1[s${i}]`);
  });
  ff(...ent, "-filter_complex", `${fil.join(";")};${todos.map((_, i) => `[s${i}]`).join("")}concat=n=${todos.length}:v=1:a=0[out]`, "-map", "[out]",
    "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-movflags", "+faststart", join(base, "mp4", "sequencia.mp4"));
  console.log(`ok: sequencia.mp4 (${duracao(join(base, "mp4", "sequencia.mp4")).toFixed(1)} s, 9:16 para o TikTok)`);
} else if (existsSync(join(base, "mp4", "sequencia.mp4"))) {
  // nenhum slide é vídeo agora: a sequência velha iria para o TikTok
  await rm(join(base, "mp4", "sequencia.mp4"));
  console.log("apagado: mp4/sequencia.mp4 (o carrossel não tem mais vídeo)");
}
if (existsSync(MP4) && !(await readdir(MP4)).length) await rm(MP4, { recursive: true });
// medidas da prova para o QA (recortes e resolução): o render filtrado mantém as dos outros slides
if (editorial) {
  const arq = join(base, "png", "medidas.json");
  let antes = {};
  if (filtro)
    try {
      antes = JSON.parse(await readFile(arq, "utf8")).slides || {};
    } catch {}
  const leia = "px na tela de 1080×1350 (o PNG é 2×). caixa = a .prova; peca = da primeira à última peça visível (no gráfico, com o título); imagens = cada <img> da prova (e a foto da capa) como aparece; prova e caixa_frac = fração da altura do slide (gráfico: título + gráfico, sem o vão); alvo = faixa do tipo; texto (só em prova de texto com a letra da captura) = letra_px no slide, palavras visíveis, idioma e cortada, do .json da captura";
  await writeFile(arq, JSON.stringify({ leia, slides: { ...antes, ...medidas } }, null, 1));
}
if (problemas.length) {
  console.log(`ATENÇÃO, conteúdo cortado, fora da área ou invadindo ${editorial ? "a zona da barra de progresso" : "o cabeçalho"}: ${problemas.join(", ")}. Abra o PNG e confira.`);
}
for (const a of avisos) console.log(`aviso: ${a}`);
// QA a cada render: o qa_slides.mjs lê roteiro, HTMLs e PNGs e grava qa.json
const qa = join(AQUI, "qa_slides.mjs");
if (editorial && existsSync(qa)) {
  try {
    execFileSync(process.execPath, [qa, base], { stdio: "inherit" });
  } catch (e) {
    // 1 = o QA não rodou (ele já disse o motivo e apagou o qa.json); 2 = chamada errada
    if (e.status === 1) console.log("aviso: o QA não rodou (motivo na linha acima); corrija e rode qa_slides.mjs à mão");
    else if (e.status === 2) console.log("aviso: chamada errada do qa_slides.mjs");
    else console.log(`aviso: o qa_slides.mjs não terminou (${e.status ?? e.code ?? e.message}); rode à mão`);
  }
}
