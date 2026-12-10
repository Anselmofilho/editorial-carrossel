// Tira o print de um trecho de página (parágrafo, item, tabela, bloco de código, a tela de um produto) para prova
// de print, recortado pelo próprio elemento, com escala 3.
// Letra no slide = letra da página × a largura com que a captura aparece (até 976 px) ÷ a largura da captura.
// Sem --largura, a janela sai da letra do trecho, para ela ficar com ~32 px no slide, a do corpo (texto de 16 px
// pede uma captura de ~490 px); o .json grava a letra estimada (letra_no_slide_px) e avisa fora de 23 a 37 px.
// Trecho com rolagem horizontal (bloco de código, tabela larga) sairia cortado: a janela alarga até ele caber
// (até 1600 px); se não couber nem assim, fica a janela da letra e o .json avisa "conteúdo cortado na horizontal".
// Uso: node capturar_pagina.mjs <url> <saida.png> [--frase "trecho exato" | --seletor "css" | --texto "trecho"] [--largura N] [--tema claro|escuro]
// --frase (o modo da prova de texto): acha o bloco com o trecho, grifa o trecho em lime e deixa
// no print só as frases inteiras em volta dele (do começo da frase ao ., !, ? ou fim de bloco; no máximo 1 frase a
// mais de cada lado, até 40 palavras no total, 25 em fonte noutra língua que a do carrossel); o resto do bloco sai do print. Nunca corta frase.
// --texto: o bloco (parágrafo, item, título, célula) que contém o trecho; --seletor: o primeiro elemento do css.
// --largura N (280 a 1600): fixa a janela em N px css (a rolagem horizontal ainda alarga).
// Sem --texto nem --seletor: a primeira tela da página, em 4:5, com janela de 520 px.
// Antes do print, some o que é fixed/sticky (banner de cookie, barra e botão flutuantes) fora do trecho.
// Grava <saida>.png e <saida>.json (página, título, site, data, janela, letra estimada e crédito sugerido
// "Print: <site>"); "arquivo" no .json é o caminho do roteiro (imagens/<nome>.png), como no buscar_imagem.mjs.
// Campos da prova de texto (o render e o QA fazem a conta da letra no slide com eles): letra_pagina_px (letra do
// trecho na página), largura_css (largura do PNG em px css, margem incluída), janela_css, palavras_visiveis
// (régua §6.7), idioma (pt|en|outro, texto_prova.mjs), cortada (o recorte atravessa linha de texto ou termina fora
// de fim de frase) e frase (o trecho grifado, só no --frase).
// Same Chrome as print_tweet.mjs: CHROME_PATH if set, else the installed Google Chrome. Códigos: 0 ok · 2 uso errado · 3 falhou.
import { writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { chromium } from "playwright-core";
import { contarPalavras, idioma } from "./texto_prova.mjs";
import { IDIOMA, LINGUA, prefixo as px } from "./lingua.mjs";

const args = process.argv.slice(2);
const opcao = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? null : (args.splice(i, 2)[1] ?? "").trim();
};
const seletor = opcao("--seletor");
const trecho = opcao("--texto");
const frase = opcao("--frase");
const larguraTxt = opcao("--largura");
const tema = opcao("--tema") ?? "claro";
const [url, saida] = args;
const pedida = larguraTxt === null ? null : Number(larguraTxt);
const [MIN, MAX] = [280, 1600]; // janela, px css
if (!/^https?:\/\//i.test(url || "") || !/\.png$/i.test(saida || "") || seletor === "" || trecho === "" || frase === "" || [seletor, trecho, frase].filter(Boolean).length > 1 || !(pedida === null || (Number.isInteger(pedida) && pedida >= MIN && pedida <= MAX)) || !["claro", "escuro"].includes(tema)) {
  console.error('uso: node capturar_pagina.mjs <url> <saida.png> [--frase "trecho exato" | --seletor "css" | --texto "trecho"] [--largura N] [--tema claro|escuro]');
  process.exit(2);
}
const ESCALA = 3;
const MARGEM = 16; // px css de respiro em volta do trecho, na cor do fundo dele
const PADRAO = 520; // janela antes de medir a letra e na primeira tela: 16 px na página dão ~30 px no slide
const CAIXA = [976, 834]; // caixa máxima da prova, px da tela de 1080 (dom-digital.json, resolucao_px.prova_caixa_px)
const LETRA = { alvo: 32, min: 23, max: 37 }; // corpo de 32 px; o QA avisa perto do rodapé (22) e a 90% da abertura (42)
const UTIL_PROVA = 976; // largura útil da prova (§6.9)
const GRIFO = { fundo: "#b4ff42", texto: "#30332c" }; // lime e tinta do brand.json
const LIMITE_PALAVRAS = { mesma: 40, outra: 25 }; // até 40 palavras visíveis; fonte noutra língua que a do carrossel, até 25
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const sharp = await import("sharp").then((m) => m.default).catch(() => null);

// "arquivo" do .json: o caminho que vai no roteiro, a partir da pasta do carrossel (imagens/<nome>.png quando a
// saída está em imagens/; senão só o nome, como o print.png do print_tweet.mjs)
const noRoteiro = (p) => (basename(dirname(resolve(p))) === "imagens" ? `imagens/${basename(p)}` : basename(p));

// CHROME_PATH points to a Chromium (e.g. Playwright's, on a server); without it, the installed Google Chrome is used
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), headless: true });
try {
  let largura = pedida ?? PADRAO;
  const ctx = await browser.newContext({ viewport: { width: largura, height: Math.round(largura * 1.25) }, deviceScaleFactor: ESCALA, colorScheme: tema === "escuro" ? "dark" : "light", userAgent: UA });
  const page = await ctx.newPage();
  const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  if (resp && resp.status() >= 400) throw new Error(`a página respondeu ${resp.status()}`);
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready);

  const avisos = [];
  // o bloco que contém o trecho; procurado de novo a cada troca de janela (a página pode se redesenhar)
  let vezes = 0;
  const acharAlvo = async () => {
    if (frase) {
      vezes = 1;
      return page.locator("[data-xpc-alvo]").first().elementHandle();
    }
    if (!seletor && !trecho) return null;
    const achados = seletor ? page.locator(seletor) : page.getByText(trecho);
    vezes = await achados.count();
    if (!vezes) throw new Error(`não achei ${seletor ? `o seletor ${seletor}` : `o trecho "${trecho}"`} na página`);
    const el = await achados.first().elementHandle();
    // --texto: sobe do elemento do texto até o bloco que o contém (um <a> ou <strong> no meio vira o parágrafo)
    if (!trecho) return el;
    return el.evaluateHandle((e) => {
      while (e.parentElement && getComputedStyle(e).display.startsWith("inline")) e = e.parentElement;
      return e;
    });
  };
  // o que é fixed/sticky e não contém o trecho sai do print (cobriria o trecho depois da rolagem)
  const esconderFixos = (a) =>
    page.evaluate((a) => {
      for (const el of document.querySelectorAll("body *")) {
        if (a && el.contains(a)) continue;
        const p = getComputedStyle(el).position;
        if (p === "fixed" || p === "sticky") el.style.setProperty("display", "none", "important");
      }
    }, a);
  // letra mediana do texto (pesada pelos caracteres), tamanho do trecho em px css e quanto dele passa da caixa
  // na horizontal (rolagem dentro dele ou ancestral que corta os lados); sem trecho, o texto da primeira tela
  const medir = (a) =>
    page.evaluate((e) => {
      const pesos = [];
      const andar = document.createTreeWalker(e || document.body, NodeFilter.SHOW_TEXT);
      for (let t; (t = andar.nextNode()); ) {
        const n = t.nodeValue.trim().length;
        const el = t.parentElement;
        if (!n || !el) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === "hidden" || (!e && (r.bottom <= 0 || r.top >= innerHeight))) continue;
        pesos.push([parseFloat(getComputedStyle(el).fontSize), n]);
      }
      pesos.sort((x, y) => x[0] - y[0]);
      const total = pesos.reduce((s, p) => s + p[1], 0);
      let fonte = null;
      for (let i = 0, soma = 0; i < pesos.length && fonte === null; i++) if ((soma += pesos[i][1]) >= total / 2) fonte = pesos[i][0];
      if (!e) return { fonte, largura: innerWidth, altura: innerHeight, excesso: 0 };
      // rolagem horizontal no trecho ou dentro dele (bloco de código, tabela); elemento minúsculo, como o texto só
      // para leitor de tela (1 px), não conta. Depois, ancestral com overflow que corta o trecho dos lados
      let excesso = 0;
      for (const n of [e, ...e.querySelectorAll("*")]) {
        const r = n.getBoundingClientRect();
        if (r.width >= 24 && r.height >= 8) excesso = Math.max(excesso, n.scrollWidth - n.clientWidth);
      }
      const r = e.getBoundingClientRect();
      for (let p = e.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowX === "visible") continue;
        const esq = p.getBoundingClientRect().left + p.clientLeft;
        excesso = Math.max(excesso, esq - r.left, r.right - (esq + p.clientWidth));
      }
      return { fonte, largura: r.width, altura: r.height, excesso: Math.ceil(excesso) };
    }, a);
  let alvo;
  const janela = async (l) => {
    largura = l;
    await page.setViewportSize({ width: l, height: Math.round(l * 1.25) });
    await page.evaluate(() => new Promise((r) => (requestAnimationFrame(() => requestAnimationFrame(r)), setTimeout(r, 300))));
    alvo = await acharAlvo();
    await esconderFixos(alvo);
    return medir(alvo);
  };

  // --frase: prepara o bloco (só as frases do trecho, grifo em lime) e marca com data-xpc-alvo
  let recorte = null;
  if (frase) {
    recorte = await page.evaluate(prepararFrase, { frase, grifo: GRIFO, limites: LIMITE_PALAVRAS, lingua: LINGUA });
    if (recorte.erro) throw new Error(recorte.erro);
    if (recorte.vezes > 1) avisos.push(`o trecho aparece ${recorte.vezes} vezes na página: ficou o primeiro; confira no PNG`);
    if (recorte.fora) avisos.push(`a frase inteira que contém o trecho já tem ${recorte.palavras} palavras (limite ${recorte.limite}${recorte.limite === LIMITE_PALAVRAS.outra ? ", fonte noutra língua" : ""}): a frase não é cortada; prefira outra frase mais curta ou a versão ${IDIOMA} da página`);
  }
  alvo = await acharAlvo();
  if (vezes > 1) avisos.push(`${seletor ? "o seletor" : "o trecho"} aparece ${vezes} vezes: ficou a primeira; confira no PNG`);
  await esconderFixos(alvo);
  let m = await medir(alvo);
  let motivo = pedida ? `--largura ${pedida}` : !alvo ? `padrão de ${PADRAO} px (primeira tela)` : `padrão de ${PADRAO} px (o trecho não tem texto para medir a letra)`;
  // sem --largura: a janela que deixa a letra do trecho com ~32 px no slide (captura de letra × 976 ÷ 32 px css)
  if (alvo && !pedida && m.fonte) {
    const fonte0 = m.fonte;
    for (let i = 0; i < 3; i++) {
      const quer = (m.fonte * CAIXA[0]) / LETRA.alvo - 2 * MARGEM; // largura do trecho, px css
      const nova = Math.round(Math.min(MAX, Math.max(MIN, largura + quer - m.largura)));
      if (Math.abs(nova - largura) < 8) break;
      const [l, antes] = [largura, m.largura];
      m = await janela(nova);
      // o trecho não muda de largura com a janela (largura fixa na página): volta e para
      if (Math.abs(m.largura - antes) < 4) {
        m = await janela(l);
        break;
      }
    }
    motivo = `automática: letra de ${Math.round((m.fonte || fonte0) * 10) / 10} px na página para ~${LETRA.alvo} px no slide`;
  }
  // rolagem horizontal: o print cortaria o que não aparece; alarga a janela até o trecho caber (até 1600 px).
  // Se não couber nem assim, volta para a janela da letra (alargar só deixaria a letra ilegível) e avisa
  const l0 = largura;
  if (alvo && m.excesso > 1) {
    const e0 = m.excesso;
    for (let i = 0; m.excesso > 1 && largura < MAX && i < 6; i++) m = await janela(Math.min(MAX, largura + m.excesso + 16));
    if (m.excesso > 1) {
      const diminuiu = m.excesso < e0;
      m = await janela(l0);
      avisos.push(
        diminuiu
          ? `conteúdo cortado na horizontal: ${m.excesso} px do trecho ficam fora do PNG e não cabem nem com a janela em ${MAX} px (linha de código ou tabela larga demais): capture um bloco menor (--seletor) ou troque de prova`
          : `conteúdo cortado na horizontal: ${m.excesso} px do trecho ficam fora do PNG, e alargar a janela não resolve (carrossel ou texto cortado de propósito): confira no PNG se falta o que prova; se faltar, capture um bloco menor (--seletor)`
      );
    } else motivo += `; alargada de ${l0} para ${largura} px para caber a rolagem horizontal do trecho`;
  }

  let png;
  let fundo = null;
  if (alvo) {
    await alvo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800); // imagem com carregamento preguiçoso dentro do trecho
    png = await alvo.screenshot({ animations: "disabled" });
    fundo = await alvo.evaluate((e) => {
      let cor = null;
      for (let n = e; n && !cor; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (c && c !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(c)) cor = c;
      }
      return cor;
    });
  } else {
    png = await page.screenshot({ animations: "disabled" });
  }
  // respiro em volta do trecho, na cor do fundo dele (sem mexer no layout da página)
  if (alvo && sharp) png = await sharp(png).extend({ top: MARGEM * ESCALA, bottom: MARGEM * ESCALA, left: MARGEM * ESCALA, right: MARGEM * ESCALA, background: fundo || (tema === "escuro" ? "#000000" : "#ffffff") }).png().toBuffer();
  await writeFile(saida, png);

  // texto visível no recorte e se ele corta linha ou frase
  const lido = await page.evaluate(
    ({ e, frase }) => {
      if (e) {
        let corteV = e.scrollHeight - e.clientHeight > 2 && getComputedStyle(e).overflowY !== "visible";
        const r = e.getBoundingClientRect();
        for (let p = e.parentElement; p && !corteV; p = p.parentElement) {
          if (getComputedStyle(p).overflowY === "visible") continue;
          const q = p.getBoundingClientRect();
          if (r.top < q.top - 1 || r.bottom > q.top + p.clientHeight + 1) corteV = true;
        }
        const texto = e.innerText.replace(/\s+/g, " ").trim();
        // --frase: termina em fim de frase ou de bloco por construção; o recorte só corta se o texto passou da caixa
        return { texto, corteV, fimDeFrase: frase ? /[.!?…:]["'”’)\]]*$/.test(texto) || e.dataset.xpcFimBloco === "1" : true };
      }
      // primeira tela: texto visível e linhas atravessadas pela borda de baixo da janela
      const partes = [];
      let corteV = false;
      const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t; (t = andar.nextNode()); ) {
        if (!t.nodeValue.trim() || !t.parentElement) continue;
        const rg = document.createRange();
        rg.selectNodeContents(t);
        for (const q of rg.getClientRects()) {
          if (q.width < 1 || q.bottom <= 0 || q.top >= innerHeight) continue;
          if (q.bottom > innerHeight + 1) corteV = true;
          partes.push(t.nodeValue);
          break;
        }
      }
      return { texto: partes.join(" ").replace(/\s+/g, " ").trim(), corteV, fimDeFrase: true };
    },
    { e: alvo, frase: Boolean(frase) }
  );
  const cortada = Boolean(lido.corteV || !lido.fimDeFrase || (alvo && m.excesso > 1));
  if (cortada) avisos.push(`recorte cortado: ${lido.corteV ? "o texto passa da borda do print" : m.excesso > 1 ? "conteúdo cortado na horizontal" : "termina fora de fim de frase"}; capture menos texto (--frase) em vez de cortar a borda`);

  const medida = sharp ? await sharp(png).metadata() : null;
  if (medida && medida.width < UTIL_PROVA) avisos.push(`abaixo da resolução útil para prova: largura ${medida.width} px, precisa de ${UTIL_PROVA}`);
  if (!sharp) avisos.push("sharp não carregou: sem margem e sem medida");
  // letra estimada no slide: a captura entra em contain na caixa da prova (até 976×834) e a letra escala junto
  const [lc, ac] = medida ? [medida.width / ESCALA, medida.height / ESCALA] : [m.largura, m.altura];
  const alta = CAIXA[1] / ac < CAIXA[0] / lc; // bate na altura da caixa antes da largura
  const letra = m.fonte ? Math.round(m.fonte * Math.min(CAIXA[0] / lc, CAIXA[1] / ac)) : null;
  const sugerida = letra && Math.round(Math.min(MAX, Math.max(MIN, largura - lc + (lc * letra) / LETRA.alvo))); // janela para ~32 px
  if (letra > LETRA.max) avisos.push(`letra de ~${letra} px no slide, perto da abertura (42 px): ${alta ? "" : `capture com --largura ${sugerida} ou `}ponha "largura_max" na prova`);
  if (letra !== null && letra < LETRA.min) avisos.push(`letra de ~${letra} px no slide, perto do rodapé (22 px): ${alta ? "a captura é alta para a caixa da prova (até 976×834); recorte um bloco menor" : largura > l0 ? "a janela alargou para caber a rolagem horizontal; recorte um bloco mais estreito ou troque de prova" : `capture com --largura ${sugerida} ou recorte um bloco mais estreito`}`);
  // nome do site como no buscar_imagem.mjs: og:site_name, senão o publisher do JSON-LD, senão o host
  const site = await page.evaluate(() => {
    const og = document.querySelector('meta[property="og:site_name"], meta[name="og:site_name"]')?.content?.trim();
    if (og) return og;
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        for (const o of [].concat(JSON.parse(s.textContent), JSON.parse(s.textContent)["@graph"] || [])) if (o?.publisher?.name) return String(o.publisher.name).trim();
      } catch {}
    }
    return null;
  });
  const host = new URL(page.url()).hostname.replace(/^www\d*\./, "");
  const dados = {
    arquivo: noRoteiro(saida),
    pagina: page.url(),
    titulo_pagina: await page.title(),
    site: site || host,
    data_captura: new Date().toISOString(),
    alvo: frase ? { frase } : seletor ? { seletor } : trecho ? { texto: trecho } : "primeira tela",
    largura: medida?.width ?? null,
    altura: medida?.height ?? null,
    largura_css: Math.round((medida ? medida.width / ESCALA : m.largura) * 10) / 10,
    janela_css: largura,
    motivo_largura: motivo,
    fonte_css: m.fonte ? Math.round(m.fonte * 10) / 10 : null,
    letra_pagina_px: m.fonte ? Math.round(m.fonte * 10) / 10 : null,
    letra_no_slide_px: letra,
    palavras_visiveis: contarPalavras(lido.texto),
    idioma: idioma(lido.texto),
    cortada,
    frase: frase || null,
    ...(recorte && { texto_visivel: lido.texto }),
    credito_sugerido: `${px("Print:")} ${site || host}`,
    confianca: site ? "media" : "baixa",
    avisos,
  };
  await writeFile(saida.replace(/\.png$/i, ".json"), JSON.stringify(dados, null, 2) + "\n");
  console.log(JSON.stringify(dados, null, 2));
} catch (e) {
  console.error(`não capturei ${url}: ${e.message.split("\n")[0]}`);
  process.exitCode = 3;
} finally {
  await browser.close();
}

// Roda na página (page.evaluate): acha o bloco com a frase, deixa só as frases inteiras em volta dela e grifa a
// frase. Devolve { palavras, limite, fora, vezes } ou { erro }.
function prepararFrase({ frase, grifo, limites, lingua }) {
  const norm = (t) => t.replace(/\s+/g, " ").trim();
  const alvoTxt = norm(frase);
  const baixo = alvoTxt.toLowerCase();
  const inline = (el) => getComputedStyle(el).display.startsWith("inline");
  // o menor elemento visível que contém a frase, subindo até um bloco
  let achados = [...document.body.querySelectorAll("*")].filter((el) => !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName) && norm(el.innerText ?? el.textContent).toLowerCase().includes(baixo) && el.getClientRects().length);
  if (!achados.length) return { erro: `não achei a frase "${frase}" na página` };
  achados = achados.filter((el) => !achados.some((o) => o !== el && el.contains(o)));
  let bloco = achados[0];
  while (bloco.parentElement && inline(bloco)) bloco = bloco.parentElement;
  // texto do bloco com mapa índice normalizado → (nó, posição)
  const nos = [];
  const andar = document.createTreeWalker(bloco, NodeFilter.SHOW_TEXT);
  for (let t; (t = andar.nextNode()); ) nos.push(t);
  let txt = "";
  const mapa = [];
  let espaco = true;
  for (const no of nos) {
    for (let i = 0; i < no.nodeValue.length; i++) {
      const c = no.nodeValue[i];
      if (/\s/.test(c)) {
        if (espaco) continue;
        espaco = true;
        txt += " ";
      } else {
        espaco = false;
        txt += c;
      }
      mapa.push([no, i]);
    }
  }
  while (txt.endsWith(" ")) {
    txt = txt.slice(0, -1);
    mapa.pop();
  }
  const ini = txt.toLowerCase().indexOf(baixo);
  if (ini < 0) return { erro: `a frase "${frase}" está quebrada entre blocos da página: use um trecho dentro de um parágrafo só` };
  const fim = ini + alvoTxt.length;
  // fronteiras de frase: depois de . ! ? … (com aspas ou parêntese de fecho) seguido de espaço
  const fins = [];
  for (const m of txt.matchAll(/[.!?…]["'”’)\]]*(?= )/g)) fins.push(m.index + m[0].length);
  const comecoDe = (pos) => {
    let c = 0;
    for (const f of fins) if (f <= pos) c = f + 1;
    return c;
  };
  const fimDe = (pos) => fins.find((f) => f >= pos) ?? txt.length;
  let a = comecoDe(ini);
  let b = fimDe(Math.max(fim, a));
  const palavras = (x, y) => txt.slice(x, y).split(" ").filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
  const en = (t) => (t.toLowerCase().match(/\b(the|of|and|to|is|it|that|with|for|on|are|this|you|your|when|which)\b/g) || []).length;
  const pt = (t) => (t.toLowerCase().match(/\b(o|os|da|das|dos|de|que|em|um|uma|para|com|não|na|nas|nos|ao|pelo|pela|é|são|você)\b/g) || []).length;
  const nucleo = txt.slice(a, b);
  const det = en(nucleo) >= 2 * pt(nucleo) && en(nucleo) >= 1 ? "en" : pt(nucleo) >= 2 * en(nucleo) && pt(nucleo) >= 1 ? "pt" : null;
  const limite = det && det !== lingua ? limites.outra : limites.mesma;
  const fora = palavras(a, b) > limite;
  if (!fora && a > 0) {
    const a2 = comecoDe(a - 2);
    if (palavras(a2, b) <= limite) a = a2;
  }
  if (!fora && b < txt.length) {
    const b2 = fimDe(b + 1);
    if (palavras(a, b2) <= limite) b = b2;
  }
  const vezes = txt.toLowerCase().split(baixo).length - 1 + (achados.length - 1);
  // tira o texto fora de [a, b) e grifa [ini, fim) (do fim para o começo, para os índices não mudarem)
  const ponto = (k) => mapa[k];
  const apagar = (de, ate) => {
    if (de >= ate) return;
    const r = document.createRange();
    const [n1, o1] = ponto(de);
    const [n2, o2] = ponto(ate - 1);
    r.setStart(n1, o1);
    r.setEnd(n2, o2 + 1);
    r.deleteContents();
  };
  // grifo: cada pedaço de nó de texto dentro de [ini, fim) vira <mark>
  const pedacos = [];
  for (let k = ini; k < fim; k++) {
    const [no, o] = ponto(k);
    const ult = pedacos.at(-1);
    if (ult && ult.no === no) ult.ate = o + 1;
    else pedacos.push({ no, de: o, ate: o + 1 });
  }
  const fimBloco = b >= txt.length;
  apagar(b, txt.length);
  for (const p of pedacos.reverse()) {
    const resto = p.no.splitText(p.de);
    resto.splitText(p.ate - p.de);
    const mk = document.createElement("mark");
    mk.style.cssText = `background:${grifo.fundo};color:${grifo.texto};padding:0 .08em;border-radius:2px`;
    resto.parentNode.insertBefore(mk, resto);
    mk.appendChild(resto);
  }
  // os índices antes de ini não mudaram (o grifo só dividiu nós depois deles)
  apagar(0, a);
  bloco.setAttribute("data-xpc-alvo", "1");
  if (fimBloco) bloco.dataset.xpcFimBloco = "1";
  return { palavras: palavras(a, b), limite, fora, vezes };
}
