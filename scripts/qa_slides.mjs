// QA do carrossel editorial: confere roteiro.json, slide-NN.html e png/slide-NN.png contra os limites de
// references/formatos/dom-digital.json (pelo roteiro.formato) e roda o detect do impeccable nos HTMLs.
// Só aponta, não mexe em slide nenhum.
// Uso: node qa_slides.mjs <pasta-do-carrossel>
// Saída: <pasta>/qa.json e, no stdout, "QA: N erros, M avisos" + uma linha por item.
// Código: 0 sempre que rodou (com ou sem erro de QA); 2 uso errado; 1 não rodou (roteiro ilegível, formato
// desconhecido ou dom-digital.json ausente), e aí o qa.json velho é apagado.
// Roteiro sem "visual": "editorial" (v1): não confere nada, grava {"pulado": true} e sai 0.
// QA_IMPECCABLE_CMD troca o comando "npx -y impeccable@4.7.0" (o QA acrescenta "detect --json --no-config
// <html…>"). Serve para teste: QA_IMPECCABLE_CMD=comando-que-nao-existe simula máquina sem npx ou sem rede.
// Dentro da prova: png/medidas.json (gravado pelo render.mjs) dá a caixa de cada <img> da prova; com ele o QA mede
// o tamanho do print, a resolução útil em cover e, com o tesseract (se houver; QA_TESSERACT_CMD troca o comando),
// a letra da prova no png. Sem medidas.json ou sem tesseract, essas medidas viram aviso qa_pulado e o resto segue.
// Vídeo: resolução e prova repetida pelo quadro do pôster (tirado com o ffmpeg no poster_em, o mesmo do slide);
// a letra, em 3 quadros do trecho (início, meio e fim), e vale o maior. A colagem do zine é medida papel por papel:
// resolução, letra e prova repetida.
// Imagem: crédito de agência ou banco pago e de banco genérico e licença fora da lista
// pelo agencias.mjs; capa.mostra (capa_fraca) e prova.mostra; prova de texto (print, captura, "de_texto": true) pelo
// slides.N.texto do png/medidas.json (conta do render, sem OCR) ou, sem ele, pelo tesseract (verificacao.prova_texto).
import { readFile, writeFile, readdir, stat, rm } from "node:fs/promises";
import { spawn, execFile } from "node:child_process";
import { join, resolve, dirname, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseHex } from "./vendor/design-dna/color-math.mjs";
import { pagaOuGenerica, hostRecusado, licencaOk, BANCOS_GENERICOS } from "./agencias.mjs";
import { idioma } from "./texto_prova.mjs";
import { IDIOMA, LINGUA } from "./lingua.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MEDIR_CORES = join(AQUI, "vendor", "design-dna", "measure-colors.mjs");
const IMPECCABLE = ((process.env.QA_IMPECCABLE_CMD || "").trim() || "npx -y impeccable@4.7.0").split(/\s+/);
const LIMITE_IMPECCABLE_MS = 120_000;
const TESSERACT = (process.env.QA_TESSERACT_CMD || "").trim() || "tesseract";

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error("uso: node qa_slides.mjs <pasta-do-carrossel>");
  process.exit(2);
}
const dir = resolve(args[0]);
if (!(await stat(dir).catch(() => null))?.isDirectory()) {
  console.error(`uso: node qa_slides.mjs <pasta-do-carrossel> (não achei a pasta ${dir})`);
  process.exit(2);
}
const saida = join(dir, "qa.json");
const agora = new Date().toISOString().replace(/\.\d+Z$/, "Z");
// primeira linha do texto; com erro = true, a primeira que fala de erro (o npm põe o caminho do log no fim)
const linha = (t, erro) => {
  const ls = String(t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  return ((erro ? ls.find((l) => /error|erro/i.test(l)) ?? ls.at(-1) : ls[0]) ?? "").slice(0, 200);
};

// roteiro ilegível (ou limites ausentes): sai 1 e apaga o qa.json velho, para ele não passar por resultado desta rodada
async function naoRodou(motivo) {
  await rm(saida, { force: true });
  console.error(`QA não rodou: ${motivo}`);
  process.exit(1);
}

let roteiro;
try {
  roteiro = JSON.parse(await readFile(join(dir, "roteiro.json"), "utf8"));
} catch (e) {
  await naoRodou(e.code === "ENOENT" ? "sem roteiro.json na pasta" : `roteiro.json ilegível (${e.message})`);
}
if (!roteiro || typeof roteiro !== "object" || Array.isArray(roteiro)) await naoRodou("roteiro.json não é um objeto");
if (roteiro.visual !== "editorial") {
  await writeFile(saida, JSON.stringify({ pulado: true, motivo: 'roteiro v1 (sem "visual": "editorial")', em: agora }, null, 2) + "\n");
  console.log("QA editorial não se aplica (roteiro v1)");
  process.exit(0);
}
const LIMITES = join(AQUI, "..", "references", "formatos", "dom-digital.json");
const L = await readFile(LIMITES, "utf8").then(JSON.parse).catch((e) => naoRodou(`não li os limites em ${LIMITES} (${linha(e.message)})`));
const V = L.verificacao;
const F = Object.hasOwn(L.formatos, String(roteiro.formato)) ? L.formatos[roteiro.formato] : null;
const S = roteiro.slides;
if (!Array.isArray(S) || !S.length || S.some((s) => !s || typeof s !== "object")) await naoRodou("roteiro.json sem a lista slides (ou com slide que não é objeto)");
if (!F) await naoRodou(`formato "${roteiro.formato ?? ""}" desconhecido; use ${Object.keys(L.formatos).join(", ")}`);

const N = S.length;
const itens = [];
const add = (nivel, slide, regra, msg, valor = null, limite = null) => itens.push({ nivel, slide, regra, valor, limite, msg });
const pad = (n) => String(n).padStart(2, "0");
const pct = (x) => `${Math.round(x * 100)}%`;
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const virgula = (x) => String(x).replace(".", ",");
const lista = (ns) => ns.join(", ");
const arr = (x) => (Array.isArray(x) ? x : []);
const ehMiolo = (s) => s.tipo !== "capa" && s.tipo !== "cta";
const local = (p) => typeof p === "string" && p.trim() !== "" && !/^(https?:|data:)/.test(p);
// sem acento, sem caixa e sem pontuação: "Imagem: Anthropic/MacRumors" → "imagem anthropic macrumors"
const norm = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const semPrefixo = (c) => norm(String(c ?? "").replace(/^\s*(foto|imagem|print|v[ií]deo|arte|photo|image|screenshot|art)\s*:/i, ""));
const contemPalavras = (texto, trecho) => trecho.length >= 3 && ` ${texto} `.includes(` ${trecho} `);
const lerJson = async (p) => {
  try { return JSON.parse(await readFile(p, "utf8")); } catch { return null; }
};

// régua de palavras (§6.7): tira == e **, separa por espaço, conta o token que tem letra ou dígito
const limpo = (t) => String(t ?? "").replace(/==|\*\*/g, "");
const palavras = (t) => limpo(t).split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
const destaques = (ts) => ts.flatMap((t) => [...t.matchAll(/==(.+?)==/gs)].map((m) => m[1]));
// só conta o que o montar_slides.mjs desenha em cada tipo: campo de texto fora daqui não aparece no slide
const DESENHA = {
  capa: ["texto"],
  fato: ["abertura", "corpo"],
  aplicacao: ["abertura", "corpo"],
  numero: ["subtitulo", "corpo"],
  tese: ["manchete", "corpo", "lista"],
  item: ["titulo", "licao"],
  resumo: ["titulo", "itens"],
  cta: ["texto", "apoio"],
};
const CAMPOS_TEXTO = ["texto", "abertura", "corpo", "subtitulo", "manchete", "titulo", "licao", "apoio", "lista", "itens"];
const GRAFICOS = ["barras", "funil", "comparativo"];
// capa.mostra (B1): servem / não servem (logo serve só com logo_e_noticia)
const CAPA_SERVE = ["pessoa", "produto_em_uso", "resultado_visual", "lugar"];
const CAPA_FRACA = ["logo", "arte", "tela_texto"];
const desenha = (s) => (Object.hasOwn(DESENHA, String(s.tipo)) ? DESENHA[s.tipo] : []);
const prova = (s) => (s.prova && typeof s.prova === "object" ? s.prova : {});
// padrão do montar_slides.mjs: imagem e papel da colagem em cover; print e vídeo em contain
const ajusteDe = (p) => p.ajuste || (p.tipo === "print" || p.tipo === "video" ? "contain" : "cover");
// prova que o fundo liso não mede: print e imagem em contain e todo vídeo (o quadro de tela de app, liso e claro, se
// funde com o papel mesmo em cover: o vídeo oficial do Duet em cover media 85% de fundo liso enchendo a caixa)
const contem = (p) => p.tipo === "video" || (["imagem", "print"].includes(p.tipo) && ajusteDe(p) === "contain");
// textos que contam; numero, valor, exibir, credito, fonte e selo ficam fora
function textos(s) {
  const t = [];
  for (const k of desenha(s)) {
    if (k === "lista") for (const i of arr(s.lista)) t.push(i?.texto ?? i);
    else if (k === "itens") for (const i of arr(s.itens)) t.push(...(typeof i === "string" ? [i] : [i?.nome, i?.licao]));
    else t.push(s[k]);
  }
  return t.filter((x) => typeof x === "string");
}
// textos do gráfico da prova (a capa e o cta não desenham a prova); contam na régua, menos o rótulo idêntico ao
// de um gráfico de slide anterior (o funil repetido não pode inflar o slide)
function rotulos(s) {
  const p = prova(s);
  if (s.tipo === "capa" || s.tipo === "cta" || !GRAFICOS.includes(p.tipo)) return [];
  const t = [p.titulo];
  if (p.tipo === "barras") for (const i of arr(p.itens)) t.push(i?.rotulo);
  if (p.tipo === "funil") for (const d of arr(p.degraus)) t.push(d?.texto);
  if (p.tipo === "comparativo") for (const c of arr(p.colunas)) t.push(c?.titulo, c?.texto);
  return t.filter((x) => typeof x === "string" && x.trim() !== "");
}
// campos com texto que o tipo não desenha (entram na msg de palavras_miolo)
function foraDoSlide(s) {
  const tem = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim() !== "");
  const fora = CAMPOS_TEXTO.filter((k) => !desenha(s).includes(k) && tem(s[k]));
  const p = prova(s);
  if (tem(p.texto)) fora.push("prova.texto");
  if (tem(p.titulo) && !GRAFICOS.includes(p.tipo)) fora.push("prova.titulo");
  if (arr(p.itens).some((i) => tem(i?.texto))) fora.push("prova.itens[].texto");
  return fora;
}

// estrutura: tamanho, cta no fim, aplicacao logo antes, sem rotulo, slide 2 com prova
if (N > V.max_slides) add("erro", null, "max_slides", `${N} slides; o teto é ${V.max_slides} (limite da API)`, N, V.max_slides);
if (N < F.slides[0] || N > F.slides[1]) add("aviso", null, "slides_formato", `${N} slides; o formato ${roteiro.formato} vai de ${F.slides[0]} a ${F.slides[1]}`, N, F.slides);
const tipos = S.map((s) => s.tipo);
const ctas = tipos.flatMap((t, i) => (t === "cta" ? [i + 1] : []));
if (!ctas.length) add("erro", null, "cta_ultimo", "falta o slide cta, que fecha o carrossel");
else if (ctas.length > 1 || ctas[0] !== N) {
  const fora = ctas.filter((n) => n !== N)[0];
  add("erro", fora, "cta_ultimo", ctas.length > 1 ? `${ctas.length} slides cta (${lista(ctas)}); só um, no fim` : `o cta está no slide ${fora}; tem de ser o último (${N})`, fora, N);
}
const aplicacoes = tipos.flatMap((t, i) => (t === "aplicacao" ? [i + 1] : []));
const nCta = ctas.at(-1);
if (!aplicacoes.length) add("erro", null, "aplicacao", "falta o slide aplicacao (o que isso significa para você), logo antes do cta");
else if (nCta && tipos[nCta - 2] !== "aplicacao") add("erro", aplicacoes[0], "aplicacao", `o aplicacao está no slide ${lista(aplicacoes)}; tem de vir logo antes do cta (slide ${nCta})`, aplicacoes[0], nCta - 1);
S.forEach((s, i) => {
  if (Object.hasOwn(s, "rotulo")) add("erro", i + 1, "rotulo", `campo rotulo no slide ("${s.rotulo}"): nada de rótulo acima do texto`, s.rotulo);
});
if (N > 1 && !S[1].prova?.tipo) add("aviso", 2, "slide2_prova", "slide 2 sem prova: é a segunda capa e leva o ativo mais forte");

// capa: palavras, caracteres, destaque e foto
const capa = S[0].tipo === "capa" ? S[0] : null;
if (!capa) add("aviso", 1, "capa_sem_foto", `o slide 1 é ${S[0].tipo ?? "sem tipo"}, não capa: o carrossel abre com a capa`);
else {
  const np = palavras(capa.texto);
  const nc = [...limpo(capa.texto).replace(/\s+/g, " ").trim().normalize("NFC")].length;
  const C = V.capa;
  if (np > C.palavras_max) add("erro", 1, "palavras_capa", `${np} palavras na capa (máximo ${C.palavras_max})`, np, C.palavras_max);
  if (nc > C.caracteres_max) add("erro", 1, "caracteres_capa", `${nc} caracteres na capa (máximo ${C.caracteres_max})`, nc, C.caracteres_max);
  const nd = destaques([String(capa.texto ?? "")]).reduce((a, d) => a + palavras(d), 0);
  if (nd > C.destaque_palavras_max) add("aviso", 1, "destaque", `${nd} palavras destacadas na capa (até ${C.destaque_palavras_max})`, nd, C.destaque_palavras_max);
  if (!capa.imagem) add("aviso", 1, "capa_sem_foto", "capa sem foto (tipográfica): antes, rode buscar_imagens.mjs --capa e escolha na folha (pessoa, produto em uso, resultado visual, lugar)");
  else {
    // B1: o que a foto da capa mostra; arte, tela de texto e logo (fora de notícia de logo) não seguram a capa
    const mo = capa.mostra;
    if (typeof mo !== "string" || !mo.trim()) add("aviso", 1, "capa_mostra", `capa com imagem e sem "mostra": diga o que a foto mostra (${CAPA_SERVE.join(", ")})`);
    else if (![...CAPA_SERVE, ...CAPA_FRACA].includes(mo)) add("aviso", 1, "capa_mostra", `capa.mostra "${mo}" não existe; use ${[...CAPA_SERVE, ...CAPA_FRACA].join(", ")}`, mo);
    else if (mo === "logo" ? capa.logo_e_noticia !== true : CAPA_FRACA.includes(mo)) add("erro", 1, "capa_fraca", mo === "logo" ? 'capa com logo: só quando o logo é a notícia ("logo_e_noticia": true); troque por pessoa, produto em uso, resultado visual ou lugar, ou faça a capa tipográfica' : `capa com ${mo === "arte" ? "arte (mascote, ilustração, abstrato)" : "tela de texto (chat, documento, notificação, página)"}: troque por pessoa, produto em uso, resultado visual ou lugar, ou faça a capa tipográfica`, mo, CAPA_SERVE);
  }
}

// miolo: faixa de palavras por tipo e um destaque por slide
const palavrasPorSlide = {};
const rotulosVistos = new Set();
S.forEach((s, i) => {
  const n = i + 1;
  const rs = rotulos(s);
  const repetidos = rs.filter((x) => rotulosVistos.has(norm(x)));
  for (const x of rs) rotulosVistos.add(norm(x));
  const t = [...textos(s), ...rs.filter((x) => !repetidos.includes(x))];
  const np = t.reduce((a, x) => a + palavras(x), 0);
  palavrasPorSlide[n] = np;
  if (!ehMiolo(s)) return;
  const faixa = V.palavras_por_tipo[s.tipo];
  if (faixa && (np < faixa[0] || np > faixa[1])) {
    const fora = foraDoSlide(s);
    const nr = repetidos.reduce((a, x) => a + palavras(x), 0);
    add("aviso", n, "palavras_miolo", `${np} palavras no ${s.tipo} (faixa ${faixa[0]} a ${faixa[1]})${fora.length ? `; não contam, porque o tipo ${s.tipo} não mostra: ${fora.join(", ")}` : ""}${nr ? `; não contam ${nr} palavras de rótulos que já estavam num gráfico anterior` : ""}`, np, faixa);
  }
  // um destaque por slide, de destaque_palavras (8 a 15), exigido só nos tipos de destaque_exigido (§6.7)
  if (!V.destaque_exigido.includes(s.tipo)) return;
  const ds = destaques(t);
  if (ds.length !== 1) add("aviso", n, "destaque", ds.length ? `${ds.length} destaques ==…== no ${s.tipo} (um por slide)` : `${s.tipo} sem destaque ==…== (um por slide)`, ds.length, 1);
  else {
    const nw = palavras(ds[0]);
    const [a, b] = V.destaque_palavras;
    const d = limpo(ds[0]).replace(/\s+/g, " ").trim();
    if (nw < a || nw > b) add("aviso", n, "destaque", `destaque de ${nw} palavra${nw === 1 ? "" : "s"} no ${s.tipo} (faixa ${a} a ${b}): "${d.length > 70 ? `${d.slice(0, 69)}…` : d}"`, nw, V.destaque_palavras);
  }
});

// prova no miolo
const miolo = S.map((s, i) => ({ s, n: i + 1 })).filter((x) => ehMiolo(x.s));
const semProva = miolo.filter((x) => !x.s.prova?.tipo).map((x) => x.n);
const fracao = miolo.length ? (miolo.length - semProva.length) / miolo.length : null;
const provaMin = F.verificacao.prova_min;
if (fracao !== null && fracao < provaMin) add("erro", null, "prova", `${miolo.length - semProva.length} de ${miolo.length} slides do miolo com prova (${pct(fracao)}); o formato pede ${pct(provaMin)}. Sem prova: ${lista(semProva)}`, r2(fracao), provaMin);

// provas de texto (print de tweet ou imagem em contain) no miolo: no máximo provas_texto_max e nunca em slides
// seguidos. Formato sem provas_texto_max (lista, zine) fica fora: lá a captura da ferramenta é a própria peça
const maxTexto = F.verificacao.provas_texto_max;
if (Number.isInteger(maxTexto)) {
  const txt = miolo.filter(({ s }) => ["print", "imagem"].includes(prova(s).tipo) && ajusteDe(prova(s)) === "contain").map(({ n }) => n);
  if (txt.length > maxTexto) add("aviso", null, "provas_texto", `${txt.length} provas de texto no miolo (print ou captura em contain: slides ${lista(txt)}); no máximo ${maxTexto}: troque as outras por tela do produto em uso, foto ou gráfico, e cite o post no corpo`, txt.length, maxTexto);
  txt.forEach((n, k) => {
    if (k && txt[k - 1] === n - 1) add("aviso", n, "provas_texto", `provas de texto seguidas nos slides ${n - 1} e ${n}: alterne com foto, tela do produto ou gráfico`, [n - 1, n]);
  });
}

// prova repetida, sem imagem (a imagem repetida é conferida com o sharp, mais abaixo): gráfico com os mesmos
// rótulos de um slide anterior, e número da prova do aplicacao que já apareceu em outro slide
const graficos = miolo.flatMap(({ s, n }) => {
  const p = prova(s);
  const r = p.tipo === "barras" ? arr(p.itens).map((i) => i?.rotulo) : p.tipo === "funil" ? arr(p.degraus).map((d) => d?.texto) : p.tipo === "comparativo" ? arr(p.colunas).map((c) => c?.titulo || c?.texto) : [];
  const chave = [...new Set(r.filter((x) => typeof x === "string").map(norm).filter(Boolean))].sort();
  return chave.length >= 2 ? [{ n, chave: chave.join("|") }] : [];
});
graficos.forEach((g, k) => {
  const antes = graficos.slice(0, k).find((h) => h.chave === g.chave);
  if (antes) add("aviso", g.n, "prova_repetida", `o gráfico do slide ${g.n} tem os mesmos rótulos do slide ${antes.n}: traga o que o primeiro não mostra (exemplo, citação, caso, foto)`, antes.n);
});
// número com unidade ("9%", "6 bi", "19 h"): o que se compara entre a prova do aplicacao e os outros slides
const NUM = /\d+(?:[.,]\d+)*\s*(?:%|bi\b|mi\b|mil\b|h\b|x\b)/gi;
const numeros = (ts) => new Set(ts.flatMap((t) => (typeof t === "string" || typeof t === "number" ? String(t).match(NUM) ?? [] : [])).map((x) => x.toLowerCase().replace(/\s+/g, "").replace(",", ".")));
const todosTextos = (s) => {
  const p = prova(s);
  return [s.texto, s.abertura, s.corpo, s.subtitulo, s.manchete, s.titulo, s.licao, s.apoio, s.numero, ...arr(s.lista).map((i) => i?.texto ?? i), ...arr(s.itens).flatMap((i) => (typeof i === "string" ? [i] : [i?.nome, i?.licao])), p.titulo, ...arr(p.itens).flatMap((i) => [i?.rotulo, i?.exibir, i?.valor]), ...arr(p.degraus).flatMap((d) => [d?.valor, d?.texto]), ...arr(p.colunas).flatMap((c) => [c?.titulo, c?.valor, c?.texto])];
};
for (const { s, n } of miolo.filter(({ s }) => s.tipo === "aplicacao")) {
  const p = prova(s);
  const achou = [];
  for (const v of numeros([...arr(p.itens).map((i) => i?.exibir ?? i?.valor), ...arr(p.degraus).map((d) => d?.valor), ...arr(p.colunas).map((c) => c?.valor)])) {
    const onde = S.flatMap((o, k) => (k + 1 !== n && numeros(todosTextos(o)).has(v) ? [k + 1] : []));
    if (onde.length) achou.push(`${v} (slide ${lista(onde)})`);
  }
  if (achou.length) add("aviso", n, "prova_repetida", `a prova do aplicacao repete número de outro slide: ${achou.join(", ")}; ela mostra a ação (a tela onde se faz, o passo), não um número já visto`, achou);
}

// crédito de imagem de terceiro e fonte de dado
// {n, arq, credito, papel, ajuste, propria}: para resolução, crédito, propria e imagem repetida; o vídeo leva em
// (segundo do pôster) e o papel da colagem, k (posição na colagem, a mesma do <img> no png/medidas.json)
const imagens = [];
function credito(n, alvo, oque, pede) {
  const c = typeof alvo.credito === "string" ? alvo.credito.trim() : "";
  const arq = alvo.imagem ?? alvo.video ?? null;
  if (pede && !c && alvo.propria !== true) add("erro", n, "credito", `${oque} de terceiro sem crédito (${arq ?? "sem arquivo"}): ponha "credito": "Foto: Nome/Veículo" ou "propria": true`, arq);
  if (c && !V.prefixos.credito.some((p) => c.startsWith(p))) add("aviso", n, "credito_prefixo", `crédito sem prefixo: "${c}" (comece com ${V.prefixos.credito.join(" ")})`, c, V.prefixos.credito);
  const ag = c ? pago(n, oque, pagaOuGenerica(c), `no crédito "${c}"`) : false;
  // licença no fim do crédito, entre parênteses: "Foto: Fulano/Flickr (CC BY 2.0)"
  const lic = c.match(/\(([^()]*)\)\s*$/)?.[1].trim();
  if (lic && LICENCA.test(lic) && !licencaOk(lic)) add("erro", n, "licenca_livre", `${oque} com licença "${lic}" no crédito: só CC0, PDM, CC BY e CC BY-SA (NC, ND, GFDL, MIT/GPL e fair use, nunca); troque a imagem`, lic);
  return ag;
}
const LICENCA = /\bCC\b|CC0|\bPDM\b|GFDL|\bGPL\b|\bMIT\b|fair use|dom[ií]nio p[uú]blico|public domain|licen/i;
// agência ou banco pago e banco genérico: erro; um por imagem (o crédito primeiro, depois o .json)
function pago(n, oque, nome, onde) {
  if (!nome) return false;
  const generico = BANCOS_GENERICOS.includes(nome);
  add("erro", n, generico ? "banco_generico" : "credito_agencia_paga", generico ? `${oque} de banco genérico (${nome}) ${onde}: Unsplash e Pexels ficam fora; use foto da notícia, Commons ou Openverse` : `${oque} de agência ou banco pago (${nome}) ${onde}: nunca; troque por foto oficial, da matéria com crédito do fotógrafo ou do veículo, Commons ou Openverse`, nome);
  return true;
}
S.forEach((s, i) => {
  const n = i + 1;
  const p = s.prova && typeof s.prova === "object" ? s.prova : null;
  if (s.tipo === "capa" && s.imagem) {
    const pg = credito(n, s, "foto da capa", true);
    imagens.push({ n, arq: s.imagem, credito: s.credito, papel: "capa", ajuste: s.ajuste || "cover", propria: s.propria === true, pago: pg });
  }
  if (p?.tipo === "imagem" || p?.tipo === "video" || p?.tipo === "print") {
    // print de tweet dispensa crédito: o embed já mostra @ e data
    const pg = credito(n, p, p.tipo === "video" ? "vídeo" : p.tipo, p.tipo !== "print");
    const arq = p.tipo === "video" ? p.video : p.imagem;
    if (arq) imagens.push({ n, arq, credito: p.credito, papel: p.tipo, ajuste: ajusteDe(p), propria: p.propria === true, pago: pg, ...(p.tipo === "video" ? { em: p.poster_em ?? 1 } : {}) });
  }
  // B2: o que o leitor vê na prova que confirma a frase do slide (a capa e o cta não desenham a prova)
  if (ehMiolo(s) && ["imagem", "video", "print", "colagem"].includes(p?.tipo) && !(typeof p.mostra === "string" && p.mostra.trim())) add("aviso", n, "prova_mostra", `prova ${p.tipo} sem "mostra": escreva o que o leitor vê nela que confirma a frase do slide (cubra o texto: a imagem sozinha mostra isso?)`);
  if (p?.tipo === "colagem") {
    arr(p.imagens).forEach((im, k) => {
      if (!im || typeof im !== "object") return;
      const pg = credito(n, im, `imagem ${k + 1} da colagem`, true);
      if (im.imagem) imagens.push({ n, k, arq: im.imagem, credito: im.credito, papel: "colagem", ajuste: ajusteDe(im), propria: im.propria === true, pago: pg });
    });
  }
  const grafico = GRAFICOS.includes(p?.tipo);
  const f = typeof s.fonte === "string" ? s.fonte.trim() : "";
  if ((grafico || s.tipo === "numero") && !f) add("aviso", n, "fonte", `${grafico ? `gráfico (${p.tipo})` : "número"} sem fonte: ponha "fonte": "Fonte: Quem, mês/ano"`);
  if (f && !V.prefixos.fonte.some((x) => f.startsWith(x))) add("aviso", n, "fonte", `fonte sem prefixo: "${f}" (comece com ${V.prefixos.fonte.join(" ")})`, f, V.prefixos.fonte);
});
// imagem com .json ao lado (imagens/<nome>.json do buscar_imagem.mjs, capturar_pagina.mjs ou quadros_video.mjs):
// - propria: true vale só para print, foto ou gravação do próprio autor do carrossel; imagem que veio de página é de terceiro
// - crédito que é só o palpite de confiança baixa do .json: o mesmo palpite com outro prefixo, caixa ou acento, ou
//   um crédito que só repete o veículo ou o site da página. Trocar "Foto:" por "Imagem:" não traz informação nova;
//   o aviso se resolve no revisao.json, com o que foi conferido na página
// - agência paga ou banco genérico no .json (endereço e nome do arquivo da imagem, página, pistas, recusa do
//   buscar_imagem.mjs) quando o crédito não acusou: "Foto: Fortune" numa GettyImages-….jpg; licença fora da lista
// - tipo_estimado "arte": capa que diz mostrar pessoa, produto ou lugar, e prova imagem decorativa (B1, B2)
const QUEM = { capa: "foto da capa", video: "vídeo", colagem: "imagem da colagem" };
for (const im of imagens) {
  const c = typeof im.credito === "string" ? im.credito.trim() : "";
  if (!local(im.arq)) continue;
  const abs = resolve(dir, im.arq);
  const j = await lerJson(join(dirname(abs), `${basename(abs, extname(abs))}.json`));
  im.json = j;
  if (j) {
    const oque = QUEM[im.papel] ?? im.papel;
    if (!im.pago) {
      // da página, só o host; da imagem, o host e o nome do arquivo (palavra solta no caminho não conta)
      const doArquivo = (u) => {
        try { return decodeURIComponent(new URL(u).pathname.split("/").pop() || ""); } catch { return ""; }
      };
      const urls = [j.url_imagem, j.url, j.pagina].filter((x) => typeof x === "string");
      const ts = [...[j.url_imagem, j.url].filter((x) => typeof x === "string").map(doArquivo), ...arr(j.pistas).map((x) => x?.texto), j.motivo_recusa].filter((x) => typeof x === "string" && x);
      const achou = urls.map((u) => [hostRecusado(u), u]).find(([x]) => x) ?? ts.map((t) => [pagaOuGenerica(t), t]).find(([x]) => x);
      if (achou) pago(im.n, oque, achou[0], `no .json de ${im.arq} (${achou[1].length > 90 ? `${achou[1].slice(0, 89)}…` : achou[1]})`);
    }
    if (typeof j.licenca === "string" && j.licenca.trim() && !licencaOk(j.licenca) && !itens.some((i) => i.slide === im.n && i.regra === "licenca_livre")) add("erro", im.n, "licenca_livre", `${oque} ${im.arq} com licença "${j.licenca}" no .json: só CC0, PDM, CC BY e CC BY-SA; troque a imagem`, j.licenca);
    if (j.tipo_estimado === "arte") {
      if (im.papel === "capa" && ["pessoa", "produto_em_uso", "lugar"].includes(S[0].mostra)) add("aviso", im.n, "capa_mostra", `capa.mostra "${S[0].mostra}", mas o .json de ${im.arq} estima arte: confira, o arquivo parece arte`, j.tipo_estimado);
      if (im.papel === "imagem") add("aviso", im.n, "prova_decorativa", `a prova ${im.arq} parece arte (tipo_estimado do .json): logo, mascote ou ilustração não prova; troque pelo que mostra a frase do slide ou justifique no revisao.json`, j.tipo_estimado);
    }
  }
  if (!c && !im.propria) continue;
  if (im.propria && typeof j?.pagina === "string" && j.pagina) add("aviso", im.n, "propria", `propria: true em ${im.arq}, que veio de ${j.pagina}: propria vale só para print, foto ou gravação do próprio autor; ponha o crédito (${j.credito_sugerido ? `"${j.credito_sugerido}", conferido na página` : '"Print: <site>"'}) ou, se a página é do autor, registre isso no revisao.json`, im.arq);
  if (!c || j?.confianca !== "baixa") continue;
  let site = "";
  try { site = new URL(j.pagina).hostname.split(".").at(-2) ?? ""; } catch {}
  const nomes = [[j.veiculo, "veículo"], [site, "site"]].filter(([x]) => typeof x === "string" && x.trim());
  const repete = nomes.find(([x]) => contemPalavras(norm(c), norm(x)));
  const pag = j.pagina ? ` (${j.pagina})` : "";
  if (j.credito_sugerido && semPrefixo(c) === semPrefixo(j.credito_sugerido)) {
    add("aviso", im.n, "credito_baixa_confianca", `o crédito "${c}" é o palpite de confiança baixa do .json da imagem ("${j.credito_sugerido}"): confira na página${pag} quem fez a imagem e registre no revisao.json o que conferiu`, c);
  } else if (repete) {
    add("aviso", im.n, "credito_baixa_confianca", `o crédito "${c}" repete o ${repete[1]} da página ("${repete[0]}"), que o .json da imagem só sugeriu com confiança baixa: confira na página${pag} quem fez a imagem e registre no revisao.json o que conferiu`, c);
  }
}

// zine: contraste WCAG entre zine.tinta e zine.fundo
function luminancia(hex) {
  const [r, g, b] = parseHex(hex).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
if (roteiro.formato === "zine") {
  const z = roteiro.zine && typeof roteiro.zine === "object" ? roteiro.zine : {};
  const hex6 = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
  if (!hex6(z.fundo) || !hex6(z.tinta)) {
    add("erro", null, "contraste_zine", `zine.fundo e zine.tinta precisam ser cores #rrggbb (veio ${z.fundo ?? "nada"} e ${z.tinta ?? "nada"})`, null, V.contraste_zine_min);
  } else {
    const [claro, escuro] = [luminancia(z.tinta), luminancia(z.fundo)].sort((a, b) => b - a);
    const c = (claro + 0.05) / (escuro + 0.05);
    const mostra = Math.floor(c * 100) / 100; // trunca: 4,499 não pode aparecer como 4,5
    if (c < V.contraste_zine_min) add("erro", null, "contraste_zine", `contraste ${virgula(mostra)}:1 entre zine.tinta ${z.tinta} e zine.fundo ${z.fundo}; o mínimo é ${virgula(V.contraste_zine_min)}:1`, mostra, V.contraste_zine_min);
  }
}

// HTML: fundos vêm do <body class="fundo-…">; HTML que não bate com o roteiro fica fora (rodar montar de novo)
const nomes = (await readdir(dir)).filter((f) => /^slide-\d+\.html$/.test(f)).sort();
const html = {};
for (const f of nomes) {
  const src = await readFile(join(dir, f), "utf8");
  const classes = src.match(/<body\b[^>]*\bclass\s*=\s*["']([^"']*)["']/i)?.[1].trim().split(/\s+/) ?? [];
  html[Number(f.match(/\d+/)[0])] = {
    arquivo: join(dir, f),
    fundo: classes.find((c) => c.startsWith("fundo-"))?.slice(6) || null,
    total: Number(src.match(/<main\b[^>]*\bdata-total\s*=\s*["']?(\d+)/i)?.[1]) || null,
  };
}
const htmlOk = nomes.length === N && S.every((_, i) => html[i + 1] && (html[i + 1].total ?? N) === N);
if (!nomes.length) add("aviso", null, "qa_pulado", "sem slide-*.html: fundos, impeccable e fundo liso não conferidos (rode montar_slides.mjs e render.mjs)");
else if (!htmlOk) add("aviso", null, "qa_pulado", `os slide-*.html não batem com o roteiro (${nomes.length} arquivos para ${N} slides): rode montar_slides.mjs e render.mjs; fundos, impeccable e fundo liso não conferidos`);

// impeccable em paralelo com as medidas
const impeccable = htmlOk ? rodarImpeccable(S.map((_, i) => html[i + 1].arquivo)) : null;

// fundos: ignoram a capa e não rodam no zine; respiro = fundo-respiro ou fundo-lime
if (htmlOk && roteiro.formato !== "zine") {
  const seq = S.slice(1).map((s, k) => ({ n: k + 2, s, fundo: html[k + 2].fundo }));
  for (const x of seq) if (!x.fundo) add("aviso", x.n, "fundos", `slide-${pad(x.n)}.html sem classe fundo-* no <body>`);
  const distintos = [...new Set(seq.filter((x) => ehMiolo(x.s) && x.fundo).map((x) => x.fundo))];
  if (distintos.length < 2) add("aviso", null, "fundos", `o miolo usa ${distintos.length ? `só o fundo ${distintos[0]}` : "nenhum fundo"}: alterne papel e tinta`, distintos.length, 2);
  const respiros = seq.filter((x) => x.fundo === "respiro" || x.fundo === "lime").map((x) => x.n);
  const esperado = F.verificacao.respiro;
  if (respiros.length !== esperado) add("aviso", null, "respiro", `${respiros.length} slide${respiros.length === 1 ? "" : "s"} de respiro${respiros.length ? ` (${lista(respiros)})` : ""}; o formato pede ${esperado}`, respiros.length, esperado);
  if (roteiro.formato !== "lista") {
    // papel, respiro e lime são claros, tinta é escuro: 3 seguidos do mesmo lado quebram a alternância
    const lado = (f) => (f === "tinta" ? "escuro" : ["papel", "respiro", "lime"].includes(f) ? "claro" : f);
    for (let a = 0; a < seq.length; ) {
      let b = a;
      while (b + 1 < seq.length && lado(seq[b + 1].fundo) === lado(seq[a].fundo)) b++;
      const fs = seq.slice(a, b + 1).map((x) => x.fundo);
      if (b - a >= 2 && seq[a].fundo) add("aviso", seq[a].n, "sequencia_fundos", fs.every((f) => f === fs[0]) ? `${fs.length} slides seguidos com fundo ${fs[0]} (${seq[a].n} a ${seq[b].n}); no máximo 2` : `${fs.length} slides ${lado(fs[0])}s seguidos (${fs.join(", ")}: ${seq[a].n} a ${seq[b].n}); no máximo 2 do mesmo lado, alterne com tinta`, fs.length, 2);
      a = b + 1;
    }
  }
}

// medidas do render (png/medidas.json): por slide, "prova" (altura da prova, fração do slide) e "imagens" (cada
// <img> da prova como aparece: x, y, w e h em px da tela de 1080)
const medJson = await lerJson(join(dir, "png", "medidas.json"));
const med = medJson?.slides && typeof medJson.slides === "object" ? medJson.slides : null;
const num = (v) => typeof v === "number" && Number.isFinite(v);
const medida = (n) => {
  const m = med?.[n] ?? med?.[pad(n)];
  return m && typeof m === "object" ? m : null;
};
// caixa do k-ésimo <img> da prova (k = posição do papel na colagem; nas outras provas, 0)
const imgMedida = (n, k = 0) => {
  const im = arr(medida(n)?.imagens)[k];
  return im && [im.x, im.y, im.w, im.h].every(num) && im.w > 0 && im.h > 0 ? im : null;
};
const provaAltura = med ? Object.fromEntries(S.flatMap((_, i) => (num(medida(i + 1)?.prova) ? [[i + 1, medida(i + 1).prova]] : []))) : null;
const comLetra = miolo.filter(({ s }) => ["imagem", "print", "video", "colagem"].includes(prova(s).tipo));
const temColagem = comLetra.some(({ s }) => prova(s).tipo === "colagem");
if (comLetra.length && !med) add("aviso", null, "qa_pulado", `${medJson ? "png/medidas.json sem o campo slides" : "sem png/medidas.json (o render.mjs grava)"}: tamanho do print e letra da prova não medidos, e a resolução em cover usa a caixa padrão de ${V.resolucao_px.prova_caixa_px.join("×")}${temColagem ? "; a dos papéis da colagem não foi medida" : ""}`);

// prova de texto: print, captura de página ou "de_texto": true. Com slides.N.texto no
// png/medidas.json (o render faz a conta pelo .json da captura: letra_px, palavras, idioma, cortada), a régua de
// verificacao.prova_texto vale direto, sem OCR (roda sem tesseract); sem ele, a captura e a prova "de_texto" vão para o
// tesseract (mais abaixo), com os pisos na escala do OCR. O print sem a conta fica com print_pequeno, como antes
const T = V.prova_texto;
const textoMedido = new Set();
const textoOcr = new Set();
// .json de captura antigo (capturar_pagina.mjs de antes do C1) só traz largura_css e letra_no_slide_px: também é captura
const ehCaptura = (j) => !!j && (num(j.letra_pagina_px) || num(j.largura_css) || num(j.letra_no_slide_px) || arr(j.pistas).some((x) => x?.tipo === "captura"));
for (const { s, n } of miolo) {
  const p = prova(s);
  if (!["imagem", "print", "video", "colagem"].includes(p.tipo)) continue;
  const ts = [].concat(medida(n)?.texto ?? []).filter((t) => t && typeof t === "object");
  if (ts.length) {
    textoMedido.add(n);
    for (const t of ts) provaTexto(n, t);
  }
  // sem a conta, ou com a conta sem palavras (.json de captura antigo): o OCR mede o que falta
  if (["imagem", "video"].includes(p.tipo) && !ts.some((t) => num(t.palavras)) && (ts.length || p.de_texto === true || ehCaptura(imagens.find((im) => im.n === n && im.papel === p.tipo)?.json))) textoOcr.add(n);
}
function provaTexto(n, t) {
  const celular = (px) => virgula(r1(px * 0.361));
  if (num(t.letra_px)) {
    const lp = r1(t.letra_px);
    const como = `letra da prova de texto com ${virgula(lp)} px (${celular(lp)} px no celular de 390)`;
    const conserta = "recorte o trecho que prova (capturar_pagina.mjs --frase) ou deixe a prova mais larga, para a letra sair com 32 a 37,5 px";
    if (lp < T.letra_erro_px) add("erro", n, "prova_texto_letra", `${como}: abaixo de ${T.letra_erro_px} px não se lê; ${conserta}`, lp, T.letra_erro_px);
    else if (lp < T.letra_min_px) add("aviso", n, "prova_texto_letra", `${como}: abaixo de ${T.letra_min_px} px; ${conserta}`, lp, T.letra_min_px);
    else if (lp >= V.prova_letra.hierarquia_max * V.prova_letra.abertura_px) add("aviso", n, "hierarquia_prova", `${como}, ${pct(lp / V.prova_letra.abertura_px)} da abertura (${V.prova_letra.abertura_px} px), e disputa com ela (até ${pct(V.prova_letra.hierarquia_max)}): estreite a prova`, lp, r1(V.prova_letra.hierarquia_max * V.prova_letra.abertura_px));
  }
  if (num(t.palavras)) palavrasTexto(n, t.palavras, t.idioma, "visíveis");
  if (t.cortada === true) add("erro", n, "prova_cortada", "a prova de texto corta uma linha ou uma frase na borda: recorte do começo de uma frase ao fim de outra (capturar_pagina.mjs --frase); se não cabe, recorte menos texto, não a borda", true);
}
function palavrasTexto(n, np, lingua, como) {
  if (np > T.palavras_erro) add("erro", n, "prova_texto_palavras", `${np} palavras ${como} na prova de texto (máximo ${T.palavras_erro}; ideal até ${T.palavras_aviso}): prove com o trecho, 1 a 3 frases com a que prova grifada, nunca com a página`, np, T.palavras_erro);
  else if (np > T.palavras_aviso) add("aviso", n, "prova_texto_palavras", `${np} palavras ${como} na prova de texto (até ${T.palavras_aviso} se lê no celular): recorte só o trecho que prova`, np, T.palavras_aviso);
  // idioma detectado (pt|en; "outro" não decide) diferente do idioma do carrossel (brand.json idioma)
  if ((lingua === "pt" || lingua === "en") && lingua !== LINGUA && np > T.idioma_palavras_max) add("aviso", n, "prova_idioma", `prova em ${lingua} com ${np} palavras ${como}, num carrossel em ${IDIOMA} (até ${T.idioma_palavras_max}): use a versão ${IDIOMA} da página ou recorte até ${T.idioma_palavras_max} palavras e diga no corpo, no idioma do carrossel, o que a frase prova`, np, T.idioma_palavras_max);
}

// resolução, imagem repetida, letra da prova e fundo liso precisam do sharp (carregado só aqui)
let sharp = null;
try {
  sharp = (await import("sharp")).default;
} catch (e) {
  add("aviso", null, "qa_pulado", `medida não rodou: sharp indisponível (${linha(e.message)}); fundo liso, resolução, imagem repetida e letra da prova não conferidos`);
}
const letraPorSlide = {};
if (sharp) {
  // de onde vêm os pixels de cada imagem: o arquivo; no vídeo, o quadro do pôster (o slide e o png mostram esse quadro)
  for (const im of imagens) {
    if (!local(im.arq)) continue;
    im.abs = resolve(dir, im.arq);
    if (im.papel !== "video") im.fonte = im.abs;
    else {
      const q = await quadro(im.abs, im.em);
      if (q.erro) add("aviso", im.n, "qa_pulado", `medida não rodou: não tirei o quadro do pôster de ${im.arq} (${q.erro}); resolução e prova repetida do vídeo não conferidas`);
      else im.fonte = q.buf;
    }
  }

  const R = V.resolucao_px;
  for (const im of imagens.filter((x) => x.papel !== "print" && x.fonte)) {
    let w, h;
    try {
      const m = await sharp(im.fonte).metadata();
      [w, h] = m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height]; // EXIF girado: o Chrome mostra em pé
    } catch (e) {
      add("aviso", im.n, "qa_pulado", `medida não rodou: não li ${im.arq} (${linha(e.message)})`);
      continue;
    }
    if (im.papel === "capa" && roteiro.formato !== "zine") {
      const util = Math.floor(Math.min(w, h * 0.8));
      if (util < R.capa_min) add("aviso", im.n, "resolucao", `foto da capa com ${w}×${h} px: min(largura, altura × 0,8) dá ${util}, precisa de ${R.capa_min} (ideal ${R.capa_ideal})`, util, R.capa_min);
      continue;
    }
    // prova imagem ou vídeo, papel da colagem e capa do zine (colada, não sangrada): a largura útil do arquivo cobre
    // a largura com que a imagem aparece (png/medidas.json; sem ele, 976 numa caixa de 976×834, e a colagem fica sem
    // medida). Em cover a caixa corta e só aparecem min(largura, altura × largura da caixa ÷ altura da caixa) px do
    // arquivo, ampliados até a largura da caixa. O papel colado do zine sai girado e a caixa dele vem desgirada
    let m = imgMedida(im.n, im.k ?? 0);
    if (!m && im.papel === "colagem") continue;
    if (m && roteiro.formato === "zine" && im.papel !== "video") m = semGiro(m);
    const [cw, ch] = m ? [m.w, m.h] : R.prova_caixa_px;
    const cobre = im.ajuste === "cover"; // o medidas.json do render não traz o object-fit: vale o do roteiro
    const util = Math.floor(cobre ? Math.min(w, (h * cw) / ch) : w);
    const precisa = m ? Math.round(cw) : R.prova_imagem_largura_min;
    // ampliação até prova_ampliacao_max passa: o aviso sai só quando a largura útil fica abaixo de precisa ÷ esse teto
    const minimo = Math.ceil(precisa / R.prova_ampliacao_max);
    const tolera = `até ${virgula(R.prova_ampliacao_max)}× de ampliação passa`;
    const quem = { capa: "imagem colada da capa", video: "vídeo da prova", colagem: `papel ${im.k + 1} da colagem` }[im.papel] ?? "imagem da prova";
    if (util < minimo) add("aviso", im.n, "resolucao", cobre ? `${quem} com ${w}×${h} px em cover numa caixa de ${Math.round(cw)}×${Math.round(ch)}${m ? "" : " (padrão, sem png/medidas.json)"}: aparecem só ${util} px da largura do arquivo, ampliados até ${precisa}; precisam ser pelo menos ${minimo} (${tolera})` : `${quem} com ${w}×${h} px aparece com ${precisa} px de largura: o arquivo precisa ter pelo menos ${minimo} (${tolera})`, util, minimo);
  }

  // a mesma imagem em dois slides, capa, vídeo (pelo quadro do pôster) e papéis da colagem incluídos: o mesmo arquivo
  // ou cópia em outro tamanho. Compara as miniaturas em cinza pela correlação (prova_repetida no dom-digital.json):
  // área lisa não pesa, e o shrink-on-load do JPEG fica de fora porque a imagem é lida inteira antes de reduzir.
  // Outra foto da mesma cena passa: isso é da revisão
  const PR = V.prova_repetida;
  const vistas = [];
  const doVideo = (x) => (x.papel === "video" ? " (quadro do pôster)" : "");
  for (const im of imagens) {
    if (!im.abs) continue;
    const mini = im.fonte ? await miniatura(im.fonte, PR.miniatura_px).catch(() => null) : null;
    let d = null; // o mesmo arquivo primeiro; depois, a cópia
    const igual = vistas.find((v) => v.n !== im.n && v.abs === im.abs) ?? vistas.find((v) => v.n !== im.n && mini && v.mini && (d = distancia(mini, v.mini)) <= PR.distancia_max);
    if (igual) add("aviso", im.n, "prova_repetida", `${igual.abs === im.abs ? `${im.arq} já está` : `${im.arq}${doVideo(im)} é a mesma imagem de ${igual.arq}${doVideo(igual)} (distância ${virgula(d.toFixed(3))}; até ${virgula(PR.distancia_max)} é cópia), que está`} no slide ${igual.n}: cada slide traz uma prova nova`, igual.n);
    vistas.push({ n: im.n, arq: im.arq, abs: im.abs, papel: im.papel, mini });
  }

  // letra dentro da prova (imagem, print, vídeo e cada papel da colagem), com png/medidas.json. O print do tweet sai
  // do print_tweet.mjs com o embed de 400 px e o texto do post a 20 px, então no slide o post fica com
  // 20 × largura ÷ 400 px (conta, sem OCR)
  const PL = V.prova_letra;
  const fila = [];
  const semMedida = [];
  for (const { s, n } of med ? comLetra : []) {
    const p = prova(s);
    if (p.tipo === "colagem") {
      const ms = arr(p.imagens).map((_, k) => imgMedida(n, k));
      if (!ms.some(Boolean)) semMedida.push(n);
      ms.forEach((m, k) => m && fila.push({ n, k, tipo: p.tipo, m }));
      continue;
    }
    const m = imgMedida(n);
    if (!m) {
      semMedida.push(n);
      continue;
    }
    if (p.tipo === "print" && !textoMedido.has(n)) {
      const mw = roteiro.formato === "zine" ? semGiro(m).w : m.w; // no zine o print sai colado e girado
      const letra = r1((mw * PL.print_texto_px) / PL.print_embed_px);
      if (mw < PL.print_largura_min_px) add("aviso", n, "print_pequeno", `print do tweet com ${Math.round(mw)} px de largura: o texto do post fica com ~${virgula(letra)} px, menor que o corpo (${L.tamanhos_px.corpo} px), e a citação e a data, menores ainda; deixe o print com ${PL.print_largura_min_px} px ou mais`, Math.round(mw), PL.print_largura_min_px);
      else if (letra >= PL.hierarquia_max * PL.abertura_px) add("aviso", n, "hierarquia_prova", `print do tweet com ${Math.round(mw)} px de largura: o texto do post fica com ~${virgula(letra)} px, ${pct(letra / PL.abertura_px)} da abertura (${PL.abertura_px} px), e disputa com ela (até ${pct(PL.hierarquia_max)}): estreite o print`, letra, r1(PL.hierarquia_max * PL.abertura_px));
    }
    fila.push({ n, tipo: p.tipo, m, ...(p.tipo === "video" ? { video: local(p.video) ? resolve(dir, p.video) : null, ajuste: ajusteDe(p), foco: p.foco } : {}) });
  }
  if (semMedida.length) add("aviso", null, "qa_pulado", `png/medidas.json sem a caixa da imagem da prova nos slides ${lista(semMedida)}: tamanho do print e letra da prova não medidos neles (rode o render.mjs completo)`);
  // OCR: altura mediana das palavras que o tesseract lê no recorte da prova do png (calibrada em 26/out: o rodapé de
  // 22 px dá ~17 px e a abertura de 42 px, ~30,5 px). Foto sem texto (menos de ocr_palavras_min palavras) passa.
  // No vídeo, 3 quadros do trecho (lerLetraVideo); na colagem, cada papel é um recorte
  const comPng = [];
  for (const f of fila) if (await stat(join(dir, "png", `slide-${pad(f.n)}.png`)).catch(() => null)) comPng.push(f);
  const semPng = [...new Set(fila.filter((f) => !comPng.includes(f)).map((f) => f.n))];
  if (semPng.length) add("aviso", null, "qa_pulado", `letra da prova não medida nos slides ${lista(semPng)}: sem png (rode render.mjs)`);
  if (comPng.length) {
    const res = [await lerLetra(comPng[0])];
    if (res[0].semOcr) {
      add("aviso", null, "qa_pulado", `OCR não rodou (${res[0].erro}): prova_ilegivel e hierarquia_prova das imagens, vídeos e colagens não conferidos`);
      const sem = comPng.filter((f) => textoOcr.has(f.n)).map((f) => f.n);
      if (sem.length) add("aviso", null, "qa_pulado", `prova de texto sem a conta do render (ou sem as palavras dela) e sem OCR nos slides ${lista(sem)}: letra ou palavras não medidas; confira na folha de 390 (folha.mjs) e, se for captura, refaça com capturar_pagina.mjs --frase`);
    } else {
      for (let k = 1; k < comPng.length; k += 4) res.push(...(await Promise.all(comPng.slice(k, k + 4).map(lerLetra))));
      for (const r of res) {
        const qual = r.k === undefined ? (r.tipo === "video" ? "do vídeo" : "da prova") : `do papel ${r.k + 1} da colagem`;
        if (r.erro) {
          add("aviso", r.n, "qa_pulado", `letra ${qual} não medida: ${r.erro}`);
          continue;
        }
        if (r.k === undefined && textoOcr.has(r.n)) {
          ocrTexto(r);
          continue;
        }
        if (r.palavras < PL.ocr_palavras_min) continue;
        if (r.k === undefined) letraPorSlide[r.n] = r.mediana;
        else (letraPorSlide[r.n] ??= [])[r.k] = r.mediana; // colagem: uma letra por papel
        if (r.k === undefined && textoMedido.has(r.n)) continue; // a conta do render já mediu letra e hierarquia
        const como = `~${virgula(r.mediana)} px (altura mediana de ${r.palavras} palavras lidas pelo OCR${r.tipo === "video" ? ` no quadro de ${virgula(r1(r.em))} s, o de letra maior entre o início, o meio e o fim do trecho` : ""})`;
        if (r.mediana < PL.ocr_piso_px) add("aviso", r.n, "prova_ilegivel", `letra ${qual} com ${como}, abaixo da do rodapé de 22 px (~${virgula(PL.ocr_piso_px)} px na mesma medida): recorte no trecho que prova, aproxime ou troque a prova`, r.mediana, PL.ocr_piso_px);
        else if (r.tipo !== "print" && r.mediana >= PL.hierarquia_max * PL.ocr_abertura_px) add("aviso", r.n, "hierarquia_prova", `letra ${qual} com ${como}, ${pct(r.mediana / PL.ocr_abertura_px)} da abertura (~${virgula(PL.ocr_abertura_px)} px na mesma medida), e disputa com ela (até ${pct(PL.hierarquia_max)}): ${r.tipo === "video" ? "troque o trecho por um com letra menor; se o movimento é o ponto e o app só tem letra grande, mantenha cover e justifique no revisao.json (contain no fato fica com ~41%)" : "reduza a imagem ou recorte menos texto"}`, r.mediana, r1(PL.hierarquia_max * PL.ocr_abertura_px));
      }
    }
  }
}
// prova de texto sem a conta do render (ou sem as palavras dela), pelo OCR: letra na escala do OCR (ocr ≈ 0,675 × px + 2,15) e palavras lidas
// com confiança ≥ ocr_conf_palavras
function ocrTexto(r) {
  const PL = V.prova_letra;
  if (r.mediana !== null) letraPorSlide[r.n] = r.mediana;
  if (r.mediana !== null && !textoMedido.has(r.n)) {
    const como = `letra da prova de texto com ~${virgula(r.mediana)} px na medida do OCR (${r.palavras} palavras lidas com confiança ≥ ${PL.ocr_conf_min}${r.tipo === "video" ? `, quadro de ${virgula(r1(r.em))} s` : ""})`;
    if (r.mediana < T.ocr_letra_erro) add("erro", r.n, "prova_texto_letra", `${como}: abaixo de ~${virgula(T.ocr_letra_erro)} (${T.letra_erro_px} px na tela) não se lê; recorte o trecho que prova (capturar_pagina.mjs --frase)${r.tipo === "video" ? " ou use o quadro pelo que mostra e ponha o texto no corpo" : ""}`, r.mediana, T.ocr_letra_erro);
    else if (r.mediana < T.ocr_letra_min) add("aviso", r.n, "prova_texto_letra", `${como}: abaixo de ~${virgula(T.ocr_letra_min)} (${T.letra_min_px} px na tela); recorte o trecho que prova para a letra crescer`, r.mediana, T.ocr_letra_min);
    else if (r.mediana >= PL.hierarquia_max * PL.ocr_abertura_px) add("aviso", r.n, "hierarquia_prova", `${como}, ${pct(r.mediana / PL.ocr_abertura_px)} da abertura (~${virgula(PL.ocr_abertura_px)} px na mesma medida), e disputa com ela (até ${pct(PL.hierarquia_max)}): reduza a prova`, r.mediana, r1(PL.hierarquia_max * PL.ocr_abertura_px));
  }
  palavrasTexto(r.n, r.palavrasTexto, r.palavrasTexto ? idioma(r.texto) : null, "lidas pelo OCR");
}
// quadro do vídeo no segundo em, em PNG: o mesmo comando do montar_slides.mjs, que põe o quadro do poster_em no slide;
// vf (opcional) recorta o quadro como a caixa da prova mostra
function quadro(video, em, vf) {
  return new Promise((ok) => {
    execFile("ffmpeg", ["-v", "error", "-ss", String(em), "-i", video, ...(vf ? ["-vf", vf] : []), "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { encoding: "buffer", timeout: 60_000, maxBuffer: 256 << 20 }, (err, out, errOut) => {
      if (err) ok({ erro: err.code === "ENOENT" ? "ffmpeg não encontrado" : linha(String(errOut || err.message), true) });
      else if (!out.length) ok({ erro: `o ffmpeg não devolveu quadro no segundo ${em}` });
      else ok({ buf: out });
    });
  });
}
// duração da imagem do vídeo em segundos: a do stream de vídeo, porque o áudio pode passar do fim dela e aí o quadro
// do fim pela duração do contêiner não existe; sem ela (o webm dá N/A), a do contêiner. O ffprobe escreve o stream
// na primeira linha e o contêiner na segunda
function duracao(video) {
  return new Promise((ok) => {
    execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "csv=p=0", video], { timeout: 60_000 }, (err, out, errOut) => {
      if (err) return ok({ erro: err.code === "ENOENT" ? "ffprobe não encontrado" : linha(String(errOut || err.message), true) });
      const s = String(out).split("\n").map(Number).find((x) => x > 0);
      ok(s > 0 ? { s } : { erro: `o ffprobe não deu a duração de ${basename(video)}` });
    });
  });
}
// o papel colado do zine gira ±2,5° (slide.css): a caixa medida é a do papel girado, maior que ele; desfaz o giro
function semGiro(m) {
  const [c, s] = [Math.cos((2.5 * Math.PI) / 180), Math.sin((2.5 * Math.PI) / 180)];
  return { ...m, w: (m.w * c - m.h * s) / (c * c - s * s), h: (m.h * c - m.w * s) / (c * c - s * s) };
}
// miniatura lado × lado em cinza: lê a imagem inteira antes de reduzir (o shrink-on-load do JPEG mudava a miniatura
// de uma cópia em outro tamanho), achata no branco e gira pelo EXIF
async function miniatura(fonte, lado) {
  const { data, info } = await sharp(fonte).rotate().flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const mini = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).resize(lado, lado, { fit: "fill", kernel: "mitchell" }).greyscale().raw().toBuffer();
  if (mini.length !== lado * lado) throw new Error(`miniatura com ${mini.length} bytes`);
  return mini;
}
// 1 − correlação entre as miniaturas: 0 = mesma forma. Imagem quase lisa (desvio abaixo de 2 níveis) não se compara
function distancia(a, b) {
  const n = a.length;
  let ma = 0, mb = 0, ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < n; k++) {
    ma += a[k];
    mb += b[k];
  }
  ma /= n;
  mb /= n;
  for (let k = 0; k < n; k++) {
    const x = a[k] - ma, y = b[k] - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa / n < 4 || bb / n < 4 ? 1 : 1 - ab / Math.sqrt(aa * bb);
}
// recorta a caixa da imagem da prova (ou do papel k da colagem) no png do slide e devolve a letra dela (ocr, abaixo);
// o vídeo vai para lerLetraVideo
async function lerLetra({ n, k, tipo, m, video, ajuste, foco }) {
  if (tipo === "video") return lerLetraVideo({ n, tipo, m, video, ajuste, foco });
  const png = join(dir, "png", `slide-${pad(n)}.png`);
  let buf, e;
  try {
    const meta = await sharp(png).metadata();
    e = meta.width / 1080; // o render exporta com fator 2 (2160 px)
    const left = Math.max(0, Math.round(m.x * e));
    const top = Math.max(0, Math.round(m.y * e));
    const width = Math.min(meta.width - left, Math.round(m.w * e));
    const height = Math.min(meta.height - top, Math.round(m.h * e));
    if (width < 16 || height < 16) return { n, k, tipo, erro: `a caixa da prova do medidas.json cai fora de png/slide-${pad(n)}.png` };
    buf = await sharp(png).extract({ left, top, width, height }).png().toBuffer();
  } catch (err) {
    return { n, k, tipo, erro: `não li png/slide-${pad(n)}.png (${linha(err.message)})` };
  }
  return { n, k, tipo, ...(await ocr(buf, e)) };
}
// letra do vídeo: o slide toca o arquivo inteiro, então lê 3 quadros dele (início, meio e fim), cada um na caixa da
// prova como ela mostra (cover: recorte com o foco, o mesmo do render.mjs; contain: o quadro inteiro) e na escala do
// png, e vale o de letra maior entre os que têm texto (ocr_palavras_min palavras ou mais); em = o segundo desse quadro
async function lerLetraVideo({ n, tipo, m, video, ajuste, foco }) {
  if (!video) return { n, tipo, erro: "a prova não aponta um arquivo de vídeo local" };
  let e;
  try {
    e = (await sharp(join(dir, "png", `slide-${pad(n)}.png`)).metadata()).width / 1080;
  } catch (err) {
    return { n, tipo, erro: `não li png/slide-${pad(n)}.png (${linha(err.message)})` };
  }
  const d = await duracao(video);
  if (d.erro) return { n, tipo, erro: d.erro };
  const [w, h] = [Math.round(m.w * e), Math.round(m.h * e)];
  // foco = object-position "x% y%" (sem ele, 50% 50%): a fração da sobra que fica antes do recorte, como no render.mjs
  const [fx, fy] = String(foco ?? "").trim().split(/\s+/).concat("", "").slice(0, 2).map((t) => (/^\d+(\.\d+)?%$/.test(t) ? Math.min(1, parseFloat(t) / 100) : 0.5));
  const vf = ajuste === "cover" ? `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)*${fx}:(ih-oh)*${fy}` : `scale=${w}:${h}:force_original_aspect_ratio=decrease`;
  let maior = { palavras: 0, mediana: null };
  for (const em of [0, r2(d.s / 2), r2(Math.max(0, d.s - 0.2))]) {
    const q = await quadro(video, em, vf);
    if (q.erro) return { n, tipo, erro: q.erro };
    const r = await ocr(q.buf, e);
    if (r.semOcr) return { n, tipo, ...r };
    if (r.palavras >= V.prova_letra.ocr_palavras_min && (maior.mediana === null || r.mediana > maior.mediana)) maior = { ...r, em };
  }
  return { n, tipo, ...maior };
}
// altura mediana (px da tela de 1080; e = largura do recorte ÷ largura dele na tela) das palavras que o tesseract lê
// com confiança ≥ ocr_conf_min; semOcr = o comando não rodou (sem tesseract na máquina)
function ocr(buf, e) {
  const conf = V.prova_letra.ocr_conf_min;
  const confTexto = V.prova_texto.ocr_conf_palavras;
  return new Promise((ok) => {
    // LC_ALL=C: a confiança sai com ponto em qualquer máquina; OMP_THREAD_LIMIT=1: 4 OCRs em paralelo sem disputar CPU
    const env = { ...process.env, LC_ALL: "C", OMP_THREAD_LIMIT: "1" };
    const filho = execFile(TESSERACT, ["stdin", "stdout", "--psm", "11", "tsv"], { timeout: 60_000, maxBuffer: 32 << 20, env }, (err, out, errOut) => {
      if (err) return ok({ semOcr: true, erro: err.code === "ENOENT" ? `comando não encontrado (${TESSERACT})` : linha(errOut || err.message, true) });
      const hs = [];
      const ws = []; // palavras com confiança ≥ ocr_conf_palavras: contagem e idioma da prova de texto
      for (const l of out.split("\n")) {
        const c = l.split("\t"); // level … height(9) conf(10) text(11); level 5 = palavra
        if (c[0] !== "5" || !/[\p{L}\p{N}]/u.test(c[11] ?? "")) continue;
        if (Number(c[10]) >= conf) hs.push(Number(c[9]) / e);
        if (Number(c[10]) >= confTexto) ws.push(c[11]);
      }
      hs.sort((a, b) => a - b);
      const i = hs.length >> 1;
      ok({ palavras: hs.length, mediana: !hs.length ? null : r1(hs.length % 2 ? hs[i] : (hs[i - 1] + hs[i]) / 2), palavrasTexto: ws.length, texto: ws.join(" ") });
    });
    filho.stdin.on("error", () => {}); // EPIPE quando o comando não existe
    filho.stdin.end(buf);
  });
}

// fundo liso: cobertura da cor "background" (measure-colors.mjs vendorado) em cada png do miolo. Fica fora o
// slide com prova gráfico ou em contain (print, vídeo, imagem com "ajuste": "contain"): a cor dessa prova se
// funde com a do fundo (página clara sobre o papel, coluna só com borda) e a medida acusa fundo liso onde há prova.
// Fica fora também o resumo sem prova, que é só texto por desenho (como o cta); resumo com prova é medido
const isentos = miolo.filter(({ s }) => GRAFICOS.includes(prova(s).tipo) || contem(prova(s)) || (s.tipo === "resumo" && !prova(s).tipo)).map(({ n }) => n);
let fundoLiso = null;
let mediana = null;
if (sharp && htmlOk) {
  const alvos = miolo.filter(({ n }) => !isentos.includes(n)).map(({ n }) => ({ n, png: join(dir, "png", `slide-${pad(n)}.png`) }));
  const existem = [];
  for (const a of alvos) if (await stat(a.png).catch(() => null)) existem.push(a);
  const faltam = alvos.filter((a) => !existem.includes(a)).map((a) => a.n);
  if (alvos.length && !existem.length) add("aviso", null, "qa_pulado", "sem png/slide-*.png do miolo: fundo liso não medido (rode render.mjs)");
  else {
    if (faltam.length) add("aviso", null, "qa_pulado", `fundo liso não medido nos slides ${lista(faltam)}: sem png (rode render.mjs)`);
    fundoLiso = {};
    const max = F.verificacao.fundo_liso_max;
    const medidas = [];
    for (let k = 0; k < existem.length; k += 4) medidas.push(...(await Promise.all(existem.slice(k, k + 4).map(medirFundo))));
    for (const r of medidas) {
      if (r.erro) {
        add("aviso", r.n, "qa_pulado", `medida não rodou: ${r.erro}`);
        continue;
      }
      fundoLiso[r.n] = r.cobertura;
      if (r.cobertura > max) add("aviso", r.n, "fundo_liso", `fundo liso cobre ${pct(r.cobertura)} do slide (máximo ${pct(max)}): a prova tem de ocupar mais espaço`, r.cobertura, max);
    }
    const v = Object.values(fundoLiso).sort((a, b) => a - b);
    const m = v.length >> 1;
    mediana = !v.length ? null : v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 10000) / 10000;
  }
}
function medirFundo({ n, png }) {
  return new Promise((ok) => {
    execFile(process.execPath, [MEDIR_CORES, png], { timeout: 60_000, maxBuffer: 4 << 20 }, (err, out, errOut) => {
      if (err) return ok({ n, erro: `measure-colors falhou em slide-${pad(n)}.png (${linha(errOut || err.message)})` });
      try {
        ok({ n, cobertura: JSON.parse(out).palette.find((p) => p.role === "background").coverage });
      } catch {
        ok({ n, erro: `measure-colors não devolveu a paleta de slide-${pad(n)}.png` });
      }
    });
  });
}

// impeccable: 0 = limpo, 2 = achados (o JSON do stdout vale nos dois); o resto = não rodou
function rodarImpeccable(arquivos) {
  return new Promise((ok) => {
    let out = "";
    let errOut = "";
    let feito = false;
    let estourou = false;
    let filho;
    const estouro = `passou de ${LIMITE_IMPECCABLE_MS / 1000} s (sem rede ou download lento?)`;
    const fim = (r) => {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      ok(r);
    };
    const relogio = setTimeout(() => {
      // grupo próprio (detached): mata o npx e o binário que ele chamou e espera o grupo sair (o "close"
      // abaixo), para não deixar processo para trás; se em 5 s não sair, larga mesmo assim
      estourou = true;
      try { process.kill(-filho.pid, "SIGKILL"); } catch {}
      setTimeout(() => {
        filho.stdout?.destroy();
        filho.stderr?.destroy();
        filho.unref();
        fim({ motivo: estouro });
      }, 5000).unref();
    }, LIMITE_IMPECCABLE_MS);
    try {
      filho = spawn(IMPECCABLE[0], [...IMPECCABLE.slice(1), "detect", "--json", "--no-config", ...arquivos], { cwd: dir, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return fim({ motivo: e.message });
    }
    filho.stdout.on("data", (d) => (out += d));
    filho.stderr.on("data", (d) => (errOut += d));
    filho.on("error", (e) => fim({ motivo: e.code === "ENOENT" ? `comando não encontrado (${IMPECCABLE[0]})` : e.message }));
    filho.on("close", (codigo, sinal) => {
      if (estourou) return fim({ motivo: estouro });
      if (codigo !== 0 && codigo !== 2) {
        return fim({ motivo: codigo === null ? `encerrado por ${sinal}` : `saiu com código ${codigo}${errOut.trim() ? ` (${linha(errOut, true)})` : ""}` });
      }
      try {
        const achados = JSON.parse(out);
        if (!Array.isArray(achados)) throw new Error();
        fim({ codigo, achados });
      } catch {
        fim({ motivo: `saiu com código ${codigo}, mas a saída não é JSON` });
      }
    });
  });
}
const imp = { rodou: false, codigo: null, motivo: null, achados: [] };
if (!impeccable) imp.motivo = "sem slide-*.html atuais";
else {
  const r = await impeccable;
  if (r.motivo) {
    imp.motivo = r.motivo;
    add("aviso", null, "impeccable", `detector do impeccable não rodou: ${r.motivo}`);
  } else {
    imp.rodou = true;
    imp.codigo = r.codigo;
    const vistos = new Set(); // o detector repete o mesmo achado às vezes
    for (const a of r.achados) {
      const arq = basename(String(a?.file ?? ""));
      const chave = `${arq}|${a?.antipattern}|${a?.snippet}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const n = Number(arq.match(/^slide-(\d+)\.html$/)?.[1]) || null;
      imp.achados.push({ slide: n, arquivo: arq, regra: a?.antipattern ?? null, nome: a?.name ?? null, trecho: a?.snippet ?? null, gravidade: a?.severity ?? null });
      add("aviso", n, "impeccable", `${a?.antipattern}${a?.name ? ` (${a.name})` : ""} em ${arq}${a?.snippet ? `: ${a.snippet}` : ""}${a?.advisory ? " [advisory]" : ""}`, a?.antipattern ?? null);
    }
  }
}

// saída: erros antes, depois por slide (o que vale para o carrossel todo primeiro)
itens.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "erro" ? -1 : 1) || (a.slide ?? 0) - (b.slide ?? 0));
const erros = itens.filter((i) => i.nivel === "erro").length;
const avisos = itens.length - erros;
const qa = {
  formato: roteiro.formato,
  em: agora,
  resumo: { erros, avisos },
  itens,
  medidas: { palavras_por_slide: palavrasPorSlide, fundo_liso_por_slide: fundoLiso, mediana_fundo_liso: mediana, fundo_liso_isentos: isentos, prova_fracao: fracao === null ? null : r2(fracao), prova_altura_por_slide: provaAltura, letra_prova_por_slide: letraPorSlide },
  impeccable: imp,
};
await writeFile(saida, JSON.stringify(qa, null, 2) + "\n");
console.log(`QA: ${erros} erro${erros === 1 ? "" : "s"}, ${avisos} aviso${avisos === 1 ? "" : "s"}`);
for (const i of itens) console.log(`${i.nivel} ${i.slide ? `slide ${i.slide}` : "carrossel"} ${i.regra}: ${i.msg}`);
