// Tira o print de um tweet real pelo embed oficial do X (widgets.js), sem login.
// O embed mostra o post sem alteração, com avatar, nome, @, data e logo do X, que é o que os termos de
// exibição do X pedem. Post longo sai truncado em "Show more": o script avisa, e aí confira a frase no PNG.
// Uso: node print_tweet.mjs <url-do-tweet> <saida.png> [dark|light] [sem-midia]
// "sem-midia" esconde foto/vídeo do tweet quando o print ficaria alto demais para o slide.
// O horário sai no fuso da máquina que roda o script.
// Grava também <saida>.json (prova de texto): letra_pagina_px (letra do texto do post no
// embed), largura_css (largura do print em px css), palavras_visiveis (texto do post como aparece, sem o
// citado), idioma (pt|en|outro), truncado ("Show more") e cortada: false. O render faz a conta da letra no slide.
import { writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { chromium } from "playwright-core";
import { contarPalavras, idioma } from "./texto_prova.mjs";

const [url, out, tema = "dark", midia] = process.argv.slice(2);
if (!url || !out) {
  console.error("uso: node print_tweet.mjs <url-do-tweet> <saida.png> [dark|light] [sem-midia]");
  process.exit(2);
}
const link = url.replace("x.com", "twitter.com");
const html = `<!doctype html><html><head><meta charset="utf-8">
<style>body{margin:0;padding:24px;background:${tema === "dark" ? "#000" : "#fff"}} #w{width:400px} /* embed mais estreito = texto do tweet maior quando o print ocupa a largura do slide */</style></head>
<body><div id="w"><blockquote class="twitter-tweet" data-theme="${tema}" data-dnt="true" data-conversation="none" data-width="400"${midia === "sem-midia" ? ' data-cards="hidden"' : ""}>
<a href="${link}"></a></blockquote></div>
<script async src="https://platform.twitter.com/widgets.js"></script></body></html>`;

// CHROME_PATH points to a Chromium (e.g. Playwright's, on a server); without it, the installed Google Chrome is used
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 620, height: 1200 }, deviceScaleFactor: 3 });
  await page.setContent(html, { waitUntil: "load" });
  const frame = page.locator("iframe[id^='twitter-widget']");
  await frame.waitFor({ timeout: 20000 });
  // espera o iframe ganhar altura real e as imagens carregarem
  await page.waitForFunction(() => {
    const f = document.querySelector("iframe[id^='twitter-widget']");
    return f && f.getBoundingClientRect().height > 120;
  }, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const embed = page.frames().find((f) => f.url().includes("platform.twitter.com/embed"));
  // dentro do embed: some o "· Follow" do cabeçalho e o link cru pic.x.com (com a mídia escondida, o X deixa
  // o link no texto, inclusive no tweet citado); texto, @, avatar, data e logo continuam
  const truncado = embed
    ? await embed.evaluate(() => {
        const seguir = document.querySelector('a[href*="/intent/follow"]');
        if (seguir) (seguir.parentElement.children.length <= 2 ? seguir.parentElement : seguir).style.display = "none";
        const SO_LINK = /^\s*(https?:\/\/)?pic\.(x|twitter)\.com\/\S+\s*$/;
        const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const links = [];
        let mais = false;
        for (let n; (n = andar.nextNode()); ) {
          if (/pic\.(x|twitter)\.com\//.test(n.nodeValue)) links.push(n.parentElement);
          if (/^\s*(Show more|Mostrar mais)\s*$/i.test(n.nodeValue)) mais = true;
        }
        for (let el of links) {
          while (el.parentElement && SO_LINK.test(el.parentElement.textContent)) el = el.parentElement;
          if (SO_LINK.test(el.textContent)) el.style.display = "none";
        }
        return mais;
      })
    : false;
  // corta logo abaixo da data: ficam avatar, nome, @, texto, mídia, logo do X e timestamp
  // (o que os termos pedem para exibição estática) e saem botões e contagem de curtidas
  const caixa = await frame.boundingBox();
  const fimData = embed ? await embed.evaluate(() => document.querySelector("time")?.getBoundingClientRect().bottom) : null;
  const altura = fimData ? Math.min(caixa.height, fimData + 6) : caixa.height;
  await page.screenshot({ path: out, clip: { x: caixa.x, y: caixa.y, width: caixa.width, height: altura } });
  // texto do post (o primeiro bloco com lang; o citado vem depois) e a letra dele
  const lido = embed
    ? await embed.evaluate(() => {
        const el = [...document.querySelectorAll("[lang]")].find((e) => e !== document.documentElement && e.innerText.trim());
        return el ? { texto: el.innerText, letra: parseFloat(getComputedStyle(el).fontSize) } : null;
      })
    : null;
  const texto = lido?.texto || "";
  const dados = {
    arquivo: basename(dirname(resolve(out))) === "imagens" ? `imagens/${basename(out)}` : basename(out),
    pagina: url,
    letra_pagina_px: lido?.letra || 20,
    largura_css: Math.round(caixa.width),
    palavras_visiveis: contarPalavras(texto),
    idioma: idioma(texto),
    truncado,
    cortada: false,
    texto_visivel: texto.replace(/\s+/g, " ").trim(),
  };
  await writeFile(out.replace(/\.png$/i, "") + ".json", JSON.stringify(dados, null, 2) + "\n");
  console.log(`ok: ${out}`);
  if (truncado) console.log('aviso: post truncado ("Show more"): confira se a frase que você quer provar aparece no print');
} catch (e) {
  console.error(`embed não carregou (${e.message.split("\n")[0]}). Tweet apagado/protegido ou bloqueio de rede: peça o print ao usuário.`);
  process.exitCode = 3;
} finally {
  await browser.close();
}
