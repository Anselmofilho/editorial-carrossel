// Acha a foto principal de uma matéria na maior resolução que a página oferece (ou baixa direto
// uma URL de imagem) e junta as pistas de crédito que a página dá, sem inventar crédito.
// Uso: node buscar_imagem.mjs <url-da-página-ou-da-imagem> <pasta> [nome] [--empresa "Nome"]
//        [--credito "Foto: autor/Fonte (CC BY 2.0)" --licenca "CC BY 2.0"] [--pagina <url da página de origem>]
// Grava <pasta>/imagens/<nome>.<ext> e <pasta>/imagens/<nome>.json e imprime esse JSON.
// "arquivo" no JSON já é o caminho que vai no roteiro (imagens/<nome>.<ext>).
// --empresa: quem fez o anúncio. Página ou CDN dela (host ou og:site_name com o nome) dá "Imagem: <empresa>".
// --credito/--licenca/--pagina: crédito já conhecido (Openverse): vira o credito_sugerido com confiança alta e
// pista licenca_livre; --pagina grava a página de origem quando a URL é direta de imagem.
// O .json traz tipo_estimado (foto|tela|arte, tipo_imagem.mjs). Agência ou banco pago e banco genérico
// (agencias.mjs) no host, no crédito, nas pistas, no alt, no JSON-LD, no IPTC/XMP/EXIF ou no nome do arquivo:
// tenta o próximo candidato da página (até 3); sem nenhum livre, apaga o download, grava o .json com
// recusada: true e motivo_recusa e sai 4. Licença fora da lista (só CC0, PDM, CC BY, CC BY-SA) também sai 4.
// Códigos: 0 ok · 2 uso errado · 3 nenhuma imagem achada ou download falhou · 4 recusada (agência, banco
// genérico ou licença). Num servidor o 3 é esperado em muitos sites (barram IP de datacenter): o buscar_imagens.mjs
// segue para o próximo degrau.
// Só fetch nativo + sharp (para medir); sem sharp, segue sem largura/altura e avisa.
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pagaOuGenerica, hostRecusado, licencaOk } from "./agencias.mjs";
import { tipoEstimado, NOME_DE_ARTE } from "./tipo_imagem.mjs";
import { IDIOMA, LINGUA, prefixo as px } from "./lingua.mjs";

const args = process.argv.slice(2);
const opcao = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? null : (args.splice(i, 2)[1] ?? "").trim();
};
const empresa = opcao("--empresa");
const creditoOp = opcao("--credito");
const licencaOp = opcao("--licenca");
const paginaOp = opcao("--pagina");
const [entrada, pasta, nomePedido] = args;
const inicio = (() => {
  try {
    const u = new URL(entrada);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
})();
if (!inicio || !pasta || empresa === "" || creditoOp === "" || licencaOp === "" || paginaOp === "" || (paginaOp && !/^https?:\/\//i.test(paginaOp))) {
  console.error('uso: node buscar_imagem.mjs <url-da-página-ou-da-imagem> <pasta> [nome] [--empresa "Nome"] [--credito "Foto: autor/Fonte (LICENÇA)" --licenca "LICENÇA"] [--pagina <url>]');
  process.exit(2);
}
const falhar = (msg) => {
  console.error(msg);
  process.exit(3);
};

const sharp = await import("sharp").then((m) => m.default).catch(() => null);
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const ACEITA_PAGINA = "text/html,application/xhtml+xml,application/xml;q=0.9,image/jpeg,image/png,image/webp,*/*;q=0.8";
// sem webp/avif explícitos: CDN que negocia formato devolve o JPEG original em vez de reconverter
const ACEITA_IMAGEM = "image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5";
const LIMITE = 25 * 1024 * 1024;
const IDEAL = 2160; // capa ideal (§6.9): com isso não vale baixar mais versões
const UTIL = 1080; // resolução útil da capa (§6.9)
// resolução útil para a capa 4:5 (§6.9): min(largura, altura × 0,8), arredondada para baixo como no qa_slides.mjs
const util = (l, a) => Math.floor(Math.min(l, a * 0.8));

// Wikimedia pede User-Agent que identifique o script (política deles); nos outros sites, o do Chrome
const UA_WIKIMEDIA = "editorial-carrossel/1.0";
async function buscar(url, aceita, referer) {
  const r = await fetch(url, {
    headers: { "user-agent": /(^|\.)wikimedia\.org$/.test(new URL(url).hostname) ? UA_WIKIMEDIA : UA, accept: aceita, "accept-language": `${IDIOMA},${LINGUA};q=0.9,en;q=0.7`, ...(referer && { referer }) },
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`respondeu ${r.status}`);
  if (Number(r.headers.get("content-length")) > LIMITE) throw new Error("arquivo grande demais");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > LIMITE) throw new Error("arquivo grande demais");
  return { final: r.url, tipo: r.headers.get("content-type") || "", buf };
}
const motivoErro = (e) => e.cause?.code || e.message;

// formato pelos bytes do arquivo (o content-type de CDN mente)
function formatoDe(b) {
  const ini = b.subarray(0, 12).toString("latin1");
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (ini.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (ini.startsWith("GIF8")) return "gif";
  if (ini.startsWith("RIFF") && ini.slice(8, 12) === "WEBP") return "webp";
  if (/^ftypavi[fs]$/.test(ini.slice(4, 12))) return "avif";
  return null;
}

// largura e altura como o Chrome mostra (respeita a rotação do EXIF)
async function medir(buf) {
  if (!sharp) return null;
  try {
    const m = await sharp(buf).metadata();
    const gira = (m.orientation || 1) >= 5;
    return { largura: gira ? m.height : m.width, altura: gira ? m.width : m.height };
  } catch {
    return null;
  }
}

function decodificar(buf, tipo) {
  const cabeca = buf.subarray(0, 4096).toString("latin1");
  const cs = tipo.match(/charset=["']?([\w-]+)/i)?.[1] || cabeca.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || "utf-8";
  try {
    return new TextDecoder(cs).decode(buf);
  } catch {
    return new TextDecoder().decode(buf);
  }
}

// ---------- HTML mínimo, sem dependência: árvore tolerante a marcação quebrada ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", copy: "©", reg: "®", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", middot: "·", ordm: "º", ordf: "ª" };
const MARCA = { acute: "́", grave: "̀", circ: "̂", tilde: "̃", uml: "̈", cedil: "̧" };
function entidades(s) {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (t, e) => {
    if (e[0] === "#") {
      const n = /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return String.fromCodePoint(n);
      } catch {
        return t;
      }
    }
    if (ENT[e]) return ENT[e];
    const m = e.match(/^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i); // &aacute; &ccedil; &otilde;...
    return m ? (m[1] + MARCA[m[2].toLowerCase()]).normalize("NFC") : t;
  });
}

function atributos(s) {
  const a = {};
  for (const [, k, v1, v2, v3] of s.matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const nome = k.toLowerCase();
    if (!(nome in a)) a[nome] = entidades(v1 ?? v2 ?? v3 ?? "");
  }
  return a;
}

const VAZIAS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const CRUAS = new Set(["script", "style", "textarea", "title", "iframe", "noembed", "noframes", "xmp"]); // conteúdo não é HTML
function arvore(html) {
  const baixo = html.toLowerCase();
  const raiz = { tag: "#doc", attrs: {}, filhos: [], pai: null };
  const re = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-z][\w:-]*)[^>]*>|<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let atual = raiz;
  let pos = 0;
  let m;
  while ((m = re.exec(html))) {
    if (m.index > pos) atual.filhos.push({ texto: html.slice(pos, m.index) });
    pos = re.lastIndex;
    if (m[1]) {
      // fecha até o ancestral com a mesma tag; fechamento sem abertura é ignorado
      const tag = m[1].toLowerCase();
      for (let n = atual; n !== raiz; n = n.pai) {
        if (n.tag === tag) {
          atual = n.pai;
          break;
        }
      }
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      if ((tag === "p" || tag === "li") && atual.tag === tag) atual = atual.pai; // <p> e <li> sem fechamento
      const no = { tag, attrs: atributos(m[3]), filhos: [], pai: atual };
      atual.filhos.push(no);
      if (CRUAS.has(tag)) {
        const fim = baixo.indexOf(`</${tag}`, pos);
        no.cru = html.slice(pos, fim < 0 ? html.length : fim);
        pos = re.lastIndex = fim < 0 ? html.length : baixo.indexOf(">", fim) + 1 || html.length;
      } else if (!VAZIAS.has(tag) && !m[3].endsWith("/")) atual = no;
    }
  }
  if (pos < html.length) atual.filhos.push({ texto: html.slice(pos) });
  return raiz;
}

// elementos em ordem do documento (sem recursão: página mal fechada vira árvore funda)
function todos(raiz, teste) {
  const saida = [];
  const pilha = [raiz];
  while (pilha.length) {
    const n = pilha.pop();
    for (let i = n.filhos.length - 1; i >= 0; i--) if (n.filhos[i].tag) pilha.push(n.filhos[i]);
    if (n !== raiz && teste(n)) saida.push(n);
  }
  return saida;
}
const MUDOS = new Set(["noscript", "svg", "template"]);
function texto(raiz) {
  const partes = [];
  const pilha = [raiz];
  while (pilha.length) {
    const n = pilha.pop();
    if (!n.tag) {
      partes.push(n.texto);
      continue;
    }
    if (n.cru !== undefined || (n !== raiz && MUDOS.has(n.tag))) continue;
    for (let i = n.filhos.length - 1; i >= 0; i--) pilha.push(n.filhos[i]);
  }
  return entidades(partes.join(" ")).replace(/\s+/g, " ").trim();
}
const ancestral = (n, teste) => {
  for (let p = n.pai; p; p = p.pai) if (teste(p)) return p;
  return null;
};
function seguinte(n) {
  const irmaos = n.pai?.filhos || [];
  for (let i = irmaos.indexOf(n) + 1; i < irmaos.length; i++) if (irmaos[i].tag) return irmaos[i];
  return null;
}
const ehArtigo = (n) => n.tag === "article" || n.tag === "main" || n.attrs.role === "main" || /articlebody/i.test(n.attrs.itemprop || "");

// srcset: "a.jpg 640w, b.jpg 1280w" (URL pode ter vírgula, descritor não)
function lerSrcset(s) {
  const saida = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    let j = i;
    while (j < s.length && !/\s/.test(s[j])) j++;
    let url = s.slice(i, j);
    let desc = "";
    if (url.endsWith(",")) url = url.replace(/,+$/, "");
    else {
      const k = s.indexOf(",", j);
      desc = s.slice(j, k < 0 ? s.length : k);
      j = k < 0 ? s.length : k + 1;
    }
    i = j;
    if (url) saida.push({ url, largura: Number(desc.match(/(\d+)w/)?.[1]) || null });
  }
  return saida;
}

// ---------- identidade da imagem: a mesma foto aparece em vários tamanhos e CDNs ----------
// nome do arquivo sem extensão nem sufixo de tamanho; nome curto demais leva a pasta junto
function chave(u) {
  const x = new URL(u);
  const partes = x.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p).toLowerCase();
    } catch {
      return p.toLowerCase();
    }
  });
  let nome = (partes.pop() || "").replace(/\.(jpe?g|png|webp|avif|gif)$/, "").replace(/[-_]\d{2,5}x\d{2,5}$/, "").replace(/-(scaled|rotated)$/, "").replace(/@\dx$/, "");
  if (nome.length < 8) nome = `${partes.pop() || x.hostname}/${nome}`;
  return nome;
}
// mesma chave, ou o mesmo id longo no nome (Folha: ..._3x2_rt.jpg e ..._3x2_md.jpg)
const ids = (k) => k.split(/[^a-z0-9]+/).filter((t) => t.length >= 12 && /\d/.test(t));
const mesmaImagem = (a, b) => a === b || ids(a).some((t) => ids(b).includes(t));

// ---------- crédito: só o que a página diz, perto da imagem ----------
// "Image Credits: OpenAI" e "(Image credit: OpenAI)": vale a palavra da frente (Image), não o Credit
const PALAVRA = /(?:^|[\s(|—–-])(Fotos?|Imag(?:em|ens|es?)|Cr[ée]ditos?|Photos?|Credits?|Fonte|Ilustra[çc][ãa]o|Illustrations?)(?:\s+(?:credits?|cr[ée]ditos?))?\s*:\s*([^|()—–\n]{2,80})/i;
const POR = /\b(Photo|Image|Illustration)s?\s+(?:by|courtesy of)\s+([^|()—–\n]{2,80})/i;
const COPIA = /©\s*([^|()—–\n]{2,80})/; // "© Wikimédia": o © também é palavra de crédito
const AGENCIA = /\b(?:Getty Images|Reuters|REUTERS|AP Photo|Associated Press|AFP|Bloomberg|Divulgação|Folhapress|Estadão Conteúdo|Agência Brasil|EFE|Shutterstock|iStock|Reprodução|Unsplash|Alamy|Adobe Stock|Freepik|Wikim[eé]dia(?: Commons)?)\b|(?<=\/)AP\b|\bAP(?=\/)/;
// prefixo quando a pista não diz se é foto ou imagem (Crédito:, ©, agência, span de crédito, JSON-LD):
// vira "Imagem:" quando a escolhida é arte (gráfico, logo, tela) ou vem do anunciante (definido antes das pistas)
let padrao = px("Foto:");
const prefixoDe = (palavra) => (/^(Imag|Fonte|Ilustra|Illustra)/i.test(palavra) ? px("Imagem:") : /^(Foto|Photo)/i.test(palavra) ? px("Foto:") : padrao);
// inteiro = o texto todo já é o crédito (span de crédito, creditText do JSON-LD)
function credito(t, inteiro = false, soPalavra = false) {
  const m = t.match(PALAVRA);
  const por = !m && t.match(POR);
  const copia = !m && !por && t.match(COPIA);
  let v = m?.[2] ?? (por ? por[2] : copia ? copia[1] : undefined);
  const palavra = m?.[1] ?? (por ? por[1] : "");
  if (!v && soPalavra) return null;
  if (!v && inteiro) v = t;
  if (!v) v = t.split(/\s[|—–-]\s|[()]/).find((p) => AGENCIA.test(p) && p.trim().length <= 60);
  if (!v) return null;
  v = v
    .replace(/\s*-\s*\d{1,2}\.[a-zç]{3,4}\.\d{2,4}/gi, "") // data no crédito da Folha: "Fulano - 07.out.26/Reuters"
    .replace(/©|\(c\)|\bcopyright\b|\b(19|20)\d{2}\b|all rights reserved|todos os direitos reservados/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.,;:()-]+|[\s.,;:()-]+$/g, "");
  if (v.length < 2 || v.length > 60 || v.split(" ").length > 8) return null;
  const prefixo = !palavra && /^Reprodu/i.test(v) ? px("Imagem:") : prefixoDe(palavra);
  return `${prefixo} ${v}`;
}
const ehCredito = (n) => /credit|cr[ée]dito|copyright|photographer|fot[oó]grafo/i.test(`${n.attrs.class || ""} ${n.attrs.itemprop || ""} ${n.attrs.id || ""}`);

const host = (u) => new URL(u).hostname.replace(/^www\d*\./, "");
function slug(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\.[a-z0-9]{2,5}$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
}
function nomeDoArquivo(urlBase) {
  const x = new URL(urlBase);
  let ultimo = x.pathname.split("/").filter(Boolean).pop() || x.hostname;
  try {
    ultimo = decodeURIComponent(ultimo);
  } catch {}
  return slug(nomePedido || "") || slug(ultimo) || "imagem";
}

// logo, avatar, ícone e foto de autor pelo nome do arquivo, classe, id ou alt; aceita separador de nome de
// arquivo ("_logo_horiz", "author-card__image"), que a borda de palavra (\b) não aceita
const LOGO = /(?:^|[^a-z])(?:logos?|avatars?|gravatar|favicon|icons?|sprites?|emoji|author|byline)(?:[^a-z]|$)/i;
// arte (gráfico, logo, card, captura de tela) e não foto: pelo nome ou pela entropia baixa do histograma
// (nas amostras de 26/out, foto de matéria deu 5 a 7,6; gráfico, logo e card, 0,3 a 3,5)
async function ehArte(buf, url, alts = []) {
  let nome = url;
  try {
    nome = decodeURIComponent(new URL(url).pathname);
  } catch {}
  if (NOME_DE_ARTE.test(`${nome} ${alts.join(" ")}`)) return true;
  if (!sharp) return false;
  try {
    return (await sharp(buf).stats()).entropy < 4.5;
  } catch {
    return false;
  }
}

// página ou CDN do anunciante (--empresa): host com o nome ("www-cdn.anthropic.com") ou og:site_name ou
// publisher igual a ele ("Anthropic", "Meta Newsroom" para Meta)
function doAnunciante(urls, nomes = []) {
  if (!empresa) return false;
  const e = slug(empresa);
  return urls.filter(Boolean).some((u) => host(u).split(/[.-]/).includes(e.replace(/-/g, ""))) || nomes.filter(Boolean).some((n) => slug(n) === e || slug(n).startsWith(`${e}-`));
}

// URL que pede tamanho ao CDN (?w=1200, ?resize=1200,675): a mesma sem esses parâmetros costuma vir na original
const REDIMENSIONA = ["w", "width", "h", "height", "resize", "quality"];
function semRedimensionar(u) {
  const x = new URL(u);
  const tem = REDIMENSIONA.filter((p) => /^\d/.test(x.searchParams.get(p) || "")); // só valor numérico (h= de hash fica)
  if (!tem.length) return null;
  for (const p of tem) x.searchParams.delete(p);
  return x.href;
}

// Wikimedia Commons (página File: ou arquivo em upload.wikimedia.org): autor e licença pela API do Commons
function arquivoCommons(u) {
  const x = new URL(u);
  try {
    if (x.hostname === "commons.wikimedia.org" && x.pathname.startsWith("/wiki/File:")) return decodeURIComponent(x.pathname.slice(6));
    const m = x.hostname === "upload.wikimedia.org" && x.pathname.match(/^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/);
    return m ? `File:${decodeURIComponent(m[1])}` : null;
  } catch {
    return null;
  }
}
async function creditoCommons(...urls) {
  const titulo = urls.map(arquivoCommons).find(Boolean);
  if (!titulo) return null;
  try {
    const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=extmetadata&titles=${encodeURIComponent(titulo)}`;
    const meta = JSON.parse((await buscar(api, "application/json")).buf.toString("utf8")).query?.pages?.[0]?.imageinfo?.[0]?.extmetadata || {};
    const campo = (k) => texto(arvore(String(meta[k]?.value || "")));
    const autor = [campo("Attribution"), campo("Artist")].find((s) => s && s.length <= 60);
    const licenca = campo("LicenseShortName");
    return {
      texto: `${titulo}: Artist ${campo("Artist")}${meta.Attribution ? `; Attribution ${campo("Attribution")}` : ""}; LicenseShortName ${licenca || "?"}`,
      credito: autor ? `${padrao} ${autor}/Wikimedia Commons${licenca ? ` (${licenca})` : ""}` : null,
      licenca: licenca || null,
      autor: autor || null,
    };
  } catch {
    return null;
  }
}

function avisosDeTamanho(l, a) {
  if (!l || !a) return [];
  const saida = [];
  if (l / a >= 1.8 && l / a <= 2.05 && l <= 1200) saida.push(`parece card de compartilhamento (${l}×${a}, ~1,9:1): procure a foto original no anúncio ou na matéria`);
  const capa = util(l, a);
  if (capa < UTIL) saida.push(`abaixo da resolução útil para capa: min(largura, altura × 0,8) = ${capa} px, precisa de ${UTIL} (ideal ${IDEAL})`);
  if (l < 976) saida.push(`abaixo da resolução útil para prova: largura ${l} px, precisa de 976`);
  return saida;
}

// tamanho que a própria URL pede ao CDN (?w=640&h=360&dpr=2); 0 no que ela não pede
function pedido(u) {
  const q = new URL(u).searchParams;
  const dpr = parseFloat(q.get("dpr")) || 1;
  const n = (a, b) => (parseInt(q.get(a) ?? q.get(b), 10) || 0) * dpr;
  return { largura: n("w", "width"), altura: n("h", "height") };
}
// pediu mais largura do que veio: o CDN não amplia essa foto, e a medida é o teto nativo dela
const voltouMenor = (u, m) => {
  const p = pedido(u);
  return Boolean(m) && p.largura > m.largura + 2 && (!p.altura || p.altura > m.altura + 2);
};
// URL que manda o CDN ampliar (enlarge=true, upscale=1, enable=upscale, filters:upscale() do thumbor)
const pedeAmpliar = (u) => /[?&](?:enlarge|upscale)=(?:1|true|yes)(?:&|$)|[?&]enable=upscale(?:&|$)|[:/]upscale\(/i.test(u);
const avisoAmpliar = (l, a) => `a URL pede ao CDN para ampliar a foto (enlarge ou upscale): a original pode ser menor que o arquivo${l ? ` (${l}x${a})` : ""}; abra em tamanho real e confira a nitidez`;

async function salvar(dados, buf, formato, urlBase, alts = []) {
  const nome = nomeDoArquivo(urlBase);
  if (creditoOp) {
    dados.credito_sugerido = creditoOp;
    dados.confianca = "alta";
    dados.pistas = [{ tipo: "licenca_livre", texto: `${creditoOp}${licencaOp ? ` · licença ${licencaOp}` : ""}` }, ...dados.pistas];
  }
  if (paginaOp) dados.pagina = paginaOp;
  if (licencaOp) dados.licenca = licencaOp;
  const tipo = await tipoEstimado(buf, { nome: dados.url_imagem || "", alts });
  const saida = { arquivo: `imagens/${nome}.${formato}`, ...dados, tipo_estimado: tipo };
  try {
    await mkdir(join(pasta, "imagens"), { recursive: true });
    await writeFile(join(pasta, saida.arquivo), buf);
    await writeFile(join(pasta, "imagens", `${nome}.json`), JSON.stringify(saida, null, 2) + "\n");
  } catch (e) {
    console.error(`não consegui gravar em ${pasta}: ${e.message}`);
    process.exit(2);
  }
  console.log(JSON.stringify(saida, null, 2));
}

const semSharp = sharp ? [] : ["sharp não carregou: sem largura e altura; confira a resolução à mão"];

// ---------- recusa: agência ou banco pago, banco genérico e licença fora da lista ----------
// texto do IPTC, do XMP e do EXIF do arquivo (crédito, byline, copyright, fonte gravados pela agência)
async function metadadosTexto(buf) {
  if (!sharp || !buf) return "";
  try {
    const m = await sharp(buf).metadata();
    return [m.iptc?.toString("latin1"), m.xmp?.toString("utf8"), m.exif?.toString("latin1")].filter(Boolean).join(" ").replace(/[\x00-\x08\x0e-\x1f]+/g, " ");
  } catch {
    return "";
  }
}
const arquivoDaUrl = (u) => {
  try {
    return decodeURIComponent(new URL(u).pathname.split("/").pop() || "");
  } catch {
    return "";
  }
};
// "Getty Images (nome do arquivo)" ou null; hosts = página e imagem; imagens = URLs cujo nome de arquivo conta
async function agenciaDe({ hosts = [], imagens = [], textos = [], buf }) {
  for (const u of hosts.filter(Boolean)) {
    const n = hostRecusado(u);
    if (n) return `${n} (host ${host(u)})`;
  }
  for (const u of imagens.filter(Boolean)) {
    const n = pagaOuGenerica(arquivoDaUrl(u));
    if (n) return `${n} (nome do arquivo ${arquivoDaUrl(u)})`;
  }
  for (const { onde, texto: t } of textos) {
    const n = pagaOuGenerica(t);
    if (n) return `${n} (${onde}: "${String(t).replace(/\s+/g, " ").trim().slice(0, 100)}")`;
  }
  const n = pagaOuGenerica(await metadadosTexto(buf));
  return n ? `${n} (IPTC/XMP/EXIF do arquivo)` : null;
}
const BANCO = /^(Unsplash|Pexels)\b/;
const rotuloRecusa = (a) => (BANCO.test(a) ? `banco genérico: ${a}` : `agência paga: ${a}`);
// grava só o .json (sem a imagem) com recusada: true e sai 4
async function recusar(dados, motivo, urlBase) {
  const nome = nomeDoArquivo(urlBase);
  const saida = { arquivo: null, ...dados, ...(paginaOp && { pagina: paginaOp }), recusada: true, motivo_recusa: motivo };
  try {
    await mkdir(join(pasta, "imagens"), { recursive: true });
    for (const ext of ["jpg", "png", "webp", "gif", "avif"]) await unlink(join(pasta, "imagens", `${nome}.${ext}`)).catch(() => {});
    await writeFile(join(pasta, "imagens", `${nome}.json`), JSON.stringify(saida, null, 2) + "\n");
  } catch (e) {
    console.error(`não consegui gravar em ${pasta}: ${e.message}`);
    process.exit(2);
  }
  console.log(JSON.stringify(saida, null, 2));
  console.error(`recusada: ${motivo}`);
  process.exit(4);
}
// licença do Commons ou do --licenca: só CC0, PDM, CC BY e CC BY-SA
const motivoLicenca = (l) => (licencaOk(l) ? null : `licença fora da lista: ${l || "sem licença"} (só CC0, PDM, CC BY e CC BY-SA)`);
const avisoFormato = (f) => (f === "avif" ? ["veio em AVIF: confira se o montar_slides embute .avif"] : []);

// ---------- abre a URL (segue redirecionamento HTTP e meta refresh, como o do t.co) ----------
async function abrir(url) {
  let r;
  try {
    r = await buscar(url, ACEITA_PAGINA);
  } catch (e) {
    falhar(`não abriu ${url}: ${motivoErro(e)}`);
  }
  const formato = formatoDe(r.buf);
  if (formato) return { ...r, formato };
  if (!/html|xml/i.test(r.tipo) && !/^\s*</.test(r.buf.subarray(0, 512).toString("latin1"))) falhar(`${url} não é página nem imagem (${r.tipo || "sem content-type"})`);
  return { ...r, html: decodificar(r.buf, r.tipo) };
}

const hostDaEntrada = hostRecusado(inicio);
if (hostDaEntrada) await recusar({ pagina: inicio, url_imagem: null, veiculo: host(inicio), credito_sugerido: null, confianca: null, pistas: [], largura: null, altura: null, avisos: [] }, rotuloRecusa(`${hostDaEntrada} (host ${host(inicio)})`), inicio);
if (licencaOp && motivoLicenca(licencaOp)) await recusar({ pagina: paginaOp, url_imagem: inicio, veiculo: host(inicio), credito_sugerido: creditoOp, confianca: null, pistas: [], largura: null, altura: null, avisos: [] }, motivoLicenca(licencaOp), inicio);
let pag = await abrir(inicio);
let doc = null;
for (let salto = 0; !pag.formato; salto++) {
  doc = arvore(pag.html);
  const metas = todos(doc, (n) => n.tag === "meta");
  const declara = metas.some((n) => /^(og|twitter):image/i.test(n.attrs.property || n.attrs.name || ""));
  const refresh = metas.find((n) => /refresh/i.test(n.attrs["http-equiv"] || ""))?.attrs.content?.match(/^\s*\d+\s*;\s*url\s*=\s*['"]?([^'"\s]+)/i)?.[1];
  let alvo = null;
  try {
    alvo = refresh && new URL(refresh, pag.final).href;
  } catch {}
  if (salto >= 2 || declara || !alvo) break;
  pag = await abrir(alvo);
}

if (pag.formato) {
  // URL direta de imagem: baixa como veio, sem página para dar pista de crédito
  let m = await medir(pag.buf);
  if (sharp && !m) falhar("a URL respondeu um arquivo que o sharp não lê como imagem");
  let motivo = "URL direta de imagem: baixada como veio";
  // pediu tamanho ao CDN (?w=1200): tenta a mesma sem os parâmetros e fica com a de mais resolução útil
  const limpa = sharp && semRedimensionar(pag.final);
  if (limpa) {
    try {
      const r = await buscar(limpa, ACEITA_IMAGEM);
      const f = formatoDe(r.buf);
      const m2 = f && (await medir(r.buf));
      if (m2 && util(m2.largura, m2.altura) > util(m.largura, m.altura)) {
        motivo = `URL direta de imagem: a mesma sem os parâmetros de tamanho veio maior (${m2.largura}×${m2.altura} contra ${m.largura}×${m.altura})`;
        pag = { ...r, formato: f };
        m = m2;
      }
    } catch {}
  }
  const veiculo = host(pag.final);
  const anunciante = doAnunciante([pag.final, paginaOp]);
  padrao = anunciante || (await ehArte(pag.buf, pag.final)) ? px("Imagem:") : px("Foto:");
  const commons = await creditoCommons(pag.final, inicio, paginaOp);
  const sugerido = commons?.credito || (anunciante ? `${px("Imagem:")} ${empresa}` : `${padrao} ${veiculo}`);
  const base = { pagina: null, url_imagem: pag.final, veiculo, credito_sugerido: creditoOp || sugerido, confianca: null, pistas: [], largura: m?.largura ?? null, altura: m?.altura ?? null, avisos: [] };
  if (commons && motivoLicenca(commons.licenca)) await recusar({ ...base, pistas: [{ tipo: "commons", texto: commons.texto }] }, motivoLicenca(commons.licenca), pag.final);
  const agencia = await agenciaDe({ hosts: [inicio, pag.final, paginaOp], imagens: [inicio, pag.final], textos: [{ onde: "crédito", texto: creditoOp || sugerido }, ...(commons ? [{ onde: "Commons", texto: commons.texto }] : [])], buf: pag.buf });
  if (agencia) await recusar(base, rotuloRecusa(agencia), pag.final);
  await salvar(
    {
      pagina: null,
      url_imagem: pag.final,
      veiculo,
      credito_sugerido: sugerido,
      confianca: commons?.credito ? "alta" : anunciante ? "media" : "baixa",
      ...(commons && { licenca: commons.licenca, autor: commons.autor }),
      pistas: [...(commons ? [{ tipo: "commons", texto: commons.texto }] : []), ...(anunciante ? [{ tipo: "anunciante", texto: `CDN do anunciante (${empresa})` }] : []), { tipo: "dominio", texto: veiculo }],
      largura: m?.largura ?? null,
      altura: m?.altura ?? null,
      avisos: [
        ...semSharp,
        ...(commons?.credito || anunciante || creditoOp ? [] : ["URL direta de imagem: sem página para ler o crédito; confira na origem"]),
        ...(pedeAmpliar(pag.final) && !voltouMenor(pag.final, m) ? [avisoAmpliar(m?.largura, m?.altura)] : []),
        ...avisosDeTamanho(m?.largura, m?.altura),
        ...avisoFormato(pag.formato),
      ],
      motivo,
    },
    pag.buf,
    pag.formato,
    pag.final
  );
} else {
  await daPagina(doc, pag.final);
}

async function daPagina(doc, pagina) {
  const baseTag = todos(doc, (n) => n.tag === "base" && n.attrs.href)[0];
  let base = pagina;
  try {
    if (baseTag) base = new URL(baseTag.attrs.href, pagina).href;
  } catch {}
  // URL absoluta de imagem raster; descarta data:, svg e placeholder de template ("${...}", "{{...}}")
  const absoluta = (u) => {
    if (!u || /^data:|\$\{|\{\{/.test(u.trim())) return null;
    try {
      const x = new URL(u.trim(), base);
      return /^https?:$/.test(x.protocol) && !/\.svg$/i.test(x.pathname) ? x.href : null;
    } catch {
      return null;
    }
  };
  // otimizador do Next.js/Vercel (/_next/image?url=...): baixa a original que está por trás
  const original = (u) => {
    const x = new URL(u);
    const dentro = /\/_(next|vercel)\/image$/.test(x.pathname) && x.searchParams.get("url");
    return (dentro && absoluta(dentro)) || u;
  };

  // ---- metas da página ----
  let siteName = null;
  let autorMeta = null;
  const declaradas = []; // og:image e twitter:image na ordem, com largura/altura da própria tag
  for (const n of todos(doc, (n) => n.tag === "meta" || n.tag === "link")) {
    if (n.tag === "link") {
      if (/(^|\s)image_src(\s|$)/i.test(n.attrs.rel || "")) declaradas.push({ url: n.attrs.href, origem: "image_src" });
      continue;
    }
    const k = (n.attrs.property || n.attrs.name || "").toLowerCase();
    const v = n.attrs.content || "";
    if (/^og:image(:url|:secure_url)?$/.test(k)) declaradas.push({ url: v, origem: "og:image" });
    else if (/^twitter:image(:src)?$/.test(k)) declaradas.push({ url: v, origem: "twitter:image" });
    else if (/^(og|twitter):image:(width|height)$/.test(k)) {
      const dona = declaradas.findLast((d) => d.origem.startsWith(k.split(":")[0]));
      if (dona) dona[k.endsWith("width") ? "largura" : "altura"] = parseInt(v, 10) || null;
    } else if (k === "og:site_name") siteName ||= v.trim();
    else if ((n.attrs.name || "").toLowerCase() === "author") autorMeta ||= v.trim();
  }

  // ---- JSON-LD ----
  const lerJson = (s) => {
    const limpo = (s || "").trim().replace(/^<!--|-->$/g, "").replace(/^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$/g, "");
    for (const t of [limpo, limpo.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1")]) {
      try {
        return JSON.parse(t);
      } catch {}
    }
    return null;
  };
  function* nosJson(v, d = 0) {
    if (!v || typeof v !== "object" || d > 15) return;
    if (!Array.isArray(v)) yield v;
    for (const x of Object.values(v)) yield* nosJson(x, d + 1);
  }
  const blocos = todos(doc, (n) => n.tag === "script" && /ld\+json/i.test(n.attrs.type || "")).map((n) => lerJson(n.cru)).filter(Boolean);
  const nosLd = blocos.flatMap((b) => [...nosJson(b)]);
  const porId = new Map(nosLd.filter((o) => o["@id"] && Object.keys(o).length > 1).map((o) => [o["@id"], o]));
  const nomes = (v) => {
    if (!v) return [];
    if (Array.isArray(v)) return v.flatMap(nomes);
    if (typeof v === "string") return [v.trim()];
    if (v.name) return [String(v.name).trim()];
    return v["@id"] && porId.get(v["@id"])?.name ? [String(porId.get(v["@id"]).name).trim()] : [];
  };
  const tiposDe = (o) => [].concat(o?.["@type"] || []);
  const publicador = nosLd.map((o) => nomes(o.publisher)[0]).find(Boolean);
  // autor (pessoa) da matéria: crédito igual a ele é carimbo automático, não fotógrafo; vai em campo próprio
  const nomesAutores = [autorMeta, ...nosLd.filter((o) => !tiposDe(o).includes("ImageObject")).flatMap((o) => [].concat(o.author || []).map((a) => porId.get(a?.["@id"]) || a).filter((a) => !tiposDe(a).some((t) => /Organization/.test(t))).flatMap(nomes))].filter(Boolean);
  const autores = new Set(nomesAutores.map((s) => s.toLowerCase()));
  // imagens do conteúdo; logo do veículo e foto de autor ficam de fora
  const PULA_CHAVE = new Set(["logo", "author", "publisher", "creator", "contributor", "editor", "brand", "sourceOrganization", "copyrightHolder", "isPartOf", "about", "mentions", "itemListElement", "breadcrumb", "potentialAction", "video", "provider", "sponsor", "funder"]);
  const PULA_TIPO = /^(Person|Organization|NewsMediaOrganization|Corporation|WebSite|Brand|BreadcrumbList|SiteNavigationElement|VideoObject)$/;
  const imagensLd = [];
  const andar = (o, d = 0) => {
    if (!o || typeof o !== "object" || d > 12) return;
    if (Array.isArray(o)) return o.forEach((x) => andar(x, d + 1));
    if (tiposDe(o).some((t) => PULA_TIPO.test(t))) return;
    if (tiposDe(o).includes("ImageObject")) {
      const url = [].concat(o.contentUrl || o.url || [])[0];
      if (typeof url === "string" && !LOGO.test(`${o["@id"] || ""} ${url}`)) imagensLd.push({ url, obj: o });
      return;
    }
    for (const [k, v] of Object.entries(o)) {
      if (PULA_CHAVE.has(k)) continue;
      if ((k === "image" || k === "thumbnailUrl") && typeof v === "string") imagensLd.push({ url: v, obj: null });
      else if ((k === "image" || k === "thumbnailUrl") && Array.isArray(v)) v.forEach((x) => (typeof x === "string" ? imagensLd.push({ url: x, obj: null }) : andar(x, d + 1)));
      else if (typeof v === "object") andar(v, d + 1);
    }
  };
  blocos.forEach((b) => andar(b));

  // ---- candidatos (a mesma URL vinda de várias fontes vira um só) ----
  const cands = new Map();
  const doms = []; // {chave, el} de toda imagem do HTML, para achar legenda e crédito depois
  const num = (v) => (v && typeof v === "object" ? num(v.value) : parseInt(v, 10) || null);
  const adicionar = (bruta, origem, largura, altura, extra = {}) => {
    let u = absoluta(bruta);
    if (!u) return;
    u = original(u);
    const c = cands.get(u) || { url: u, chave: chave(u), origens: [], largura: null, altura: null, ordem: cands.size, els: [], lds: [] };
    if (!c.origens.includes(origem)) c.origens.push(origem);
    // largura declarada (tag, JSON-LD, srcset) ou, sem ela, a do caminho ("/1200x675/", "-800x450.png")
    const naUrl = new URL(u).pathname.match(/[\/_-](\d{2,5})x(\d{2,5})(?=\/|\.(?:jpe?g|png|webp|gif|avif)$)/i);
    const l = largura || (naUrl && Number(naUrl[1]));
    if (l && l > (c.largura || 0)) {
      c.largura = l;
      c.altura = altura || (naUrl && !largura ? Number(naUrl[2]) : null);
    }
    if (extra.el) {
      c.els.push(extra.el);
      doms.push({ chave: c.chave, el: extra.el });
    }
    if (extra.ld) c.lds.push(extra.ld);
    cands.set(u, c);
    // a mesma sem os parâmetros de tamanho do CDN: entra logo antes dela na fila (é pelo menos do mesmo tamanho)
    const limpa = semRedimensionar(u);
    if (limpa) {
      const d = cands.get(limpa) || { url: limpa, chave: c.chave, origens: [], largura: null, altura: null, ordem: cands.size, els: [], lds: [], limpa: true };
      if (!d.origens.includes(origem)) d.origens.push(origem);
      if (extra.el && !d.els.includes(extra.el)) d.els.push(extra.el);
      d.piso = Math.max(d.piso || 0, l || 0, pedido(u).largura);
      cands.set(limpa, d);
    }
  };
  for (const d of declaradas) adicionar(d.url, d.origem, d.largura, d.altura);
  for (const i of imagensLd) adicionar(i.url, "json-ld", num(i.obj?.width), num(i.obj?.height), { ld: i.obj });
  const temArtigo = todos(doc, ehArtigo).length > 0;
  for (const el of todos(doc, (n) => n.tag === "img" || n.tag === "amp-img" || (n.tag === "source" && n.pai?.tag === "picture"))) {
    const dono = el.tag === "source" ? el.pai.filhos.find((f) => f.tag === "img") || el : el; // alt e classe ficam no <img>
    const conjuntos = ["srcset", "data-srcset", "data-lazy-srcset"].filter((a) => el.attrs[a]);
    // ícone: tag pequena sem srcset (Folha põe width=100 só como proporção, mas tem srcset)
    if (!conjuntos.length && parseInt(dono.attrs.width, 10) < 150 && parseInt(dono.attrs.height, 10) < 150) continue;
    el.fora = Boolean(ancestral(el, (p) => ["nav", "footer", "aside"].includes(p.tag) || (p.tag === "header" && !ancestral(p, ehArtigo))));
    // alt igual ao nome do autor da matéria = foto do autor
    el.logo = LOGO.test(`${dono.attrs.class || ""} ${dono.attrs.id || ""} ${el.attrs.src || ""} ${dono.attrs.alt || ""}`) || autores.has((dono.attrs.alt || "").trim().toLowerCase());
    el.noArtigo = !temArtigo || Boolean(ancestral(el, (p) => ehArtigo(p) || p.tag === "figure"));
    for (const a of ["src", "data-src", "data-lazy-src", "data-original", "data-hi-res-src", "data-full-src"]) if (el.attrs[a]) adicionar(el.attrs[a], "img", null, null, { el });
    for (const a of conjuntos) for (const s of lerSrcset(el.attrs[a])) adicionar(s.url, "srcset", s.largura, null, { el });
  }
  const lista = [...cands.values()];
  if (!lista.length) falhar(`nenhuma imagem achada em ${pagina}`);

  // principal = declarada (og, twitter, image_src, JSON-LD) ou a mesma foto no HTML
  const chavesDeclaradas = lista.filter((c) => c.origens.some((o) => o !== "img" && o !== "srcset")).map((c) => c.chave);
  for (const c of lista) c.principal = chavesDeclaradas.some((k) => mesmaImagem(k, c.chave));
  const PRIORIDADE = ["json-ld", "og:image", "srcset", "img", "twitter:image", "image_src"];
  const prio = (c) => Math.min(...c.origens.map((o) => PRIORIDADE.indexOf(o)));
  // a sem parâmetros de tamanho não declara largura: vale o piso (a largura da que pediu) e ela vem antes
  const larg = (c) => c.largura || c.piso || 0;
  const ordenar = (a, b) => larg(b) - larg(a) || Boolean(b.limpa) - Boolean(a.limpa) || (b.altura || 0) - (a.altura || 0) || prio(a) - prio(b) || a.ordem - b.ordem;
  const principais = lista.filter((c) => c.principal).sort(ordenar);
  // sem principal (ou se ela não baixar): as imagens grandes do artigo
  const doArtigo = lista.filter((c) => !c.principal && c.els.some((el) => !el.fora && !el.logo && el.noArtigo) && !(c.largura && c.largura < 400)).sort(ordenar);

  // baixa na ordem de largura declarada e mede; segue enquanto a próxima ainda pode ser maior
  // (largura declarada mente: 9to5Mac declara 2000 numa URL de 1200; g1 declara 1200 numa de 3000)
  // e fica a de maior resolução útil para a capa (og 2400×1260 dá só 1008); no empate, a mais larga
  async function escolher(fila) {
    let melhor = null;
    let baixadas = 0;
    let tentativas = 0;
    let extras = 0; // as sem parâmetros de tamanho têm cota própria: não tiram a vez das que provam ampliação do CDN
    let medidas = 0;
    for (const c of fila) {
      if (c.limpa ? extras >= 4 : baixadas >= 4 || tentativas >= 8) continue;
      if (melhor?.largura && c.largura && c.largura <= melhor.largura) continue;
      if (melhor && util(melhor.largura, melhor.altura) >= IDEAL && !c.largura) continue;
      if (c.limpa) extras++;
      else tentativas++;
      try {
        const r = await buscar(c.url, ACEITA_IMAGEM, pagina);
        const formato = formatoDe(r.buf);
        if (!formato) throw new Error("não é imagem");
        const m = await medir(r.buf);
        if (sharp && !m) throw new Error("o sharp não leu a imagem");
        if (!c.limpa) baixadas++;
        medidas++;
        c.medida = m ? `${m.largura}x${m.altura}` : "sem medida";
        c.tamanho = m;
        const atual = { c, buf: r.buf, formato, final: r.final, largura: m?.largura ?? null, altura: m?.altura ?? null };
        const ganho = melhor && util(atual.largura, atual.altura) - util(melhor.largura, melhor.altura);
        const maior = !melhor || ganho > 0 || (ganho === 0 && (atual.largura > melhor.largura || (atual.largura === melhor.largura && atual.altura > melhor.altura)));
        if (maior) melhor = atual;
        if (!sharp) break; // sem medida não dá para comparar: fica a primeira que baixou
      } catch (e) {
        c.falha = motivoErro(e);
      }
    }
    return melhor && { ...melhor, baixadas: medidas };
  }
  // escolhe a imagem e junta as pistas; agência ou banco pago: tenta o próximo candidato que não seja a mesma foto
  // (até 3 imagens diferentes); depois disso, ou sem outra imagem, recusa (código 4)
  async function analisar(principais, doArtigo) {
    let usadaDoArtigo = false;
    let melhor = await escolher(principais);
    if (!melhor && doArtigo.length) {
      melhor = await escolher(doArtigo);
      usadaDoArtigo = Boolean(melhor);
    }
    if (!melhor) return null;
    // CDN que amplia: a mesma foto (mesmo arquivo no servidor, só a query muda) pedida mais larga voltou
    // menor (Open Magazine: ?w=640 e ?w=2400 voltam 500x281, e a og e o JSON-LD saem 1200x675). Esse é o
    // teto nativo; a escolhida, se pediu tamanho ao CDN e veio maior que ele, foi ampliada, e a resolução
    // que conta é a nativa. Largura declarada não entra (a 9to5Mac declara 2000 numa URL de 1200)
    const fonte = (u) => new URL(u).origin + new URL(u).pathname;
    const teto = [...principais, ...doArtigo].filter((c) => fonte(c.url) === fonte(melhor.c.url) && voltouMenor(c.url, c.tamanho)).sort((a, b) => b.tamanho.largura - a.tamanho.largura)[0];
    const pediu = pedido(melhor.c.url);
    // a sem parâmetros de tamanho também conta: se veio maior que o teto, o padrão do CDN é ampliar
    const nativa = teto && (pediu.largura || pediu.altura || melhor.c.limpa) && melhor.largura > teto.tamanho.largura ? teto.tamanho : null;
    const efetiva = nativa || melhor;
    // principal abaixo da resolução útil: baixa e mede também as outras imagens do artigo sem largura
    // declarada, só para registrar em candidatos; a escolha não muda, porque é outra imagem (no claude.com,
    // a de 3840×2160 era uma grade de logos): se uma servir, o agente roda de novo com a url dela
    const semLargura = usadaDoArtigo || !sharp || util(efetiva.largura, efetiva.altura) >= UTIL ? [] : doArtigo.filter((c) => !c.largura);
    const outra = semLargura.length ? await escolher(semLargura) : null;

    // ---- pistas de crédito da imagem escolhida ----
    const k = melhor.c.chave;
    const pistas = [];
    const pista = (tipo, txt, forca, cred) => {
      txt = String(txt || "").replace(/\s+/g, " ").trim();
      if (txt && !pistas.some((p) => p.tipo === tipo && p.texto === txt.slice(0, 240))) pistas.push({ tipo, texto: txt.slice(0, 240), forca, credito: cred || null });
    };
    // elementos do HTML com a mesma foto: legenda da figura, span de crédito, alt, texto logo depois
    const ligados = [...new Set([...melhor.c.els, ...doms.filter((d) => mesmaImagem(d.chave, k)).map((d) => d.el)])];
    // prefixo das pistas que não dizem foto ou imagem: "Imagem:" para página do anunciante e para arte
    const anunciante = doAnunciante([pagina, melhor.final], [siteName, publicador]);
    const alts = ligados.map((el) => (el.tag === "source" ? el.pai.filhos.find((f) => f.tag === "img") || el : el).attrs.alt || "");
    padrao = anunciante || (await ehArte(melhor.buf, melhor.final, alts)) ? px("Imagem:") : px("Foto:");
    const commons = await creditoCommons(pagina, melhor.final);
    if (commons) pista("commons", commons.texto, "alta", commons.credito);
    const licencaRuim = commons && motivoLicenca(commons.licenca);
    for (const el of ligados) {
      const img = el.tag === "source" ? el.pai.filhos.find((f) => f.tag === "img") || el : el;
      const fig = ancestral(el, (p) => p.tag === "figure");
      let caixa = fig;
      for (let p = el.pai, i = 0; !fig && p && i < 3; p = p.pai, i++) {
        if (ehArtigo(p) || p.tag === "body" || texto(p).length > 300) break;
        caixa = p; // recipiente pequeno em volta da imagem
      }
      const legendas = fig ? todos(fig, (n) => n.tag === "figcaption") : [];
      for (const cap of legendas) pista("figcaption", texto(cap), "alta", credito(texto(cap)));
      if (caixa && !legendas.length) {
        // sem figcaption: "Foto: ..." solto dentro da figura ou do recipiente da imagem (só com palavra-chave)
        const t = texto(caixa);
        const cr = t.length <= 400 && credito(t, false, true);
        if (cr) pista("texto_na_figura", t, "alta", cr);
      }
      if (caixa) {
        for (const c of todos(caixa, ehCredito)) {
          const t = texto(c);
          if (!autores.has(t.toLowerCase())) pista("credito_na_figura", t, "alta", credito(t, true));
        }
      }
      for (const a of ["alt", "title"]) if (img.attrs[a]) pista("alt", img.attrs[a], "alta", credito(img.attrs[a]));
      const depois = seguinte(caixa || img);
      const td = depois ? texto(depois) : "";
      if (td && td.length <= 300 && credito(td, false, true)) pista("texto_proximo", td, "media", credito(td, false, true));
    }
    // JSON-LD da mesma foto: campos de crédito e legenda
    const mesmaDoLd = (i) => {
      const u = i.obj && absoluta(i.url);
      return Boolean(u) && mesmaImagem(chave(original(u)), k);
    };
    const objs = [...new Set([...melhor.c.lds, ...imagensLd.filter(mesmaDoLd).map((i) => i.obj)])].filter(Boolean);
    for (const o of objs) {
      for (const campo of ["creditText", "copyrightHolder", "creator", "author", "copyrightNotice"]) {
        for (const nome of nomes(o[campo])) {
          const doAutor = autores.has(nome.toLowerCase());
          pista("json-ld", `${campo}: ${nome}${doAutor ? " (mesmo nome do autor da matéria)" : ""}`, doAutor ? "baixa" : "alta", doAutor ? null : credito(nome, true));
        }
      }
      if (typeof o.caption === "string") pista("json-ld", `caption: ${o.caption}`, "alta", credito(o.caption));
    }
    const corpo = todos(doc, (n) => /articlebody/i.test(n.attrs.itemprop || ""))[0] || todos(doc, (n) => n.tag === "article")[0] || todos(doc, (n) => n.tag === "main")[0] || doc;
    // linha solta de crédito depois do texto da matéria ("<h5>Image: OpenAI</h5>" da SiliconANGLE), fora de
    // figura: vale para a imagem principal; fica a última da matéria
    if (melhor.c.principal && corpo !== doc) {
      const LINHA = /^(?:Images?|Imag(?:em|ens)|Fotos?|Photos?)(?:\s+(?:credits?|cr[ée]ditos?))?\s*:/i;
      const soltas = [];
      for (const el of todos(corpo, (n) => n.filhos.some((f) => !f.tag && LINHA.test(entidades(f.texto).trim())))) {
        if (el.tag === "figcaption" || ancestral(el, (p) => p.tag === "figure")) continue;
        let alvo = el;
        while (alvo.pai && alvo.pai !== corpo && texto(alvo.pai).length <= 80) alvo = alvo.pai;
        const t = texto(alvo);
        if (t.length <= 80 && LINHA.test(t)) soltas.push(t);
      }
      if (soltas.length) pista("linha_no_fim", soltas.at(-1), "media", credito(soltas.at(-1), false, true));
    }
    // pistas soltas da página (nunca viram crédito sugerido sozinhas)
    const veiculo = siteName || publicador || host(pagina);
    if (anunciante) pista("anunciante", `página do anunciante (${empresa})`, "media");
    for (const ag of new Set(texto(corpo).match(new RegExp(AGENCIA.source, "g")) || [])) pista("agencia_no_texto", ag, "baixa");
    pista("veiculo", veiculo, "baixa");

    const ORDEM = ["commons", "credito_na_figura", "figcaption", "texto_na_figura", "alt", "json-ld", "texto_proximo", "linha_no_fim"];
    const pos = (p) => (p.credito ? ORDEM.indexOf(p.tipo) : 99);
    pistas.sort((a, b) => pos(a) - pos(b));
    const melhorPista = pistas.find((p) => p.credito);
    return { melhor, usadaDoArtigo, nativa, teto, efetiva, semLargura, outra, k, pistas, melhorPista, anunciante, veiculo, alts, commons, licencaRuim };
  }
  const recusadas = [];
  const livre = (l) => l.filter((c) => !recusadas.some((r) => mesmaImagem(r.chave, c.chave)));
  let res;
  for (;;) {
    res = await analisar(livre(principais), livre(doArtigo));
    if (!res) {
      if (recusadas.length) break;
      const falhas = [...principais, ...doArtigo].filter((c) => c.falha).slice(0, 3).map((c) => `${c.url} (${c.falha})`);
      falhar(falhas.length ? `download falhou: ${falhas.join("; ")}` : `nenhuma imagem de conteúdo achada em ${pagina}`);
    }
    const sugerida = res.melhorPista?.credito || (res.anunciante ? `${px("Imagem:")} ${empresa}` : `${padrao} ${res.veiculo}`);
    const textos = [
      { onde: "crédito", texto: creditoOp || sugerida },
      // pistas da própria imagem; agência citada no texto da matéria e o veículo não contam
      ...res.pistas.filter((p) => !["agencia_no_texto", "veiculo", "anunciante"].includes(p.tipo)).map((p) => ({ onde: `pista ${p.tipo}`, texto: p.texto })),
    ];
    const motivo = res.licencaRuim || ((m) => m && rotuloRecusa(m))(await agenciaDe({ hosts: [pagina, res.melhor.final, res.melhor.c.url], imagens: [res.melhor.c.url, res.melhor.final], textos, buf: res.melhor.buf }));
    if (!motivo) break;
    recusadas.push({ chave: res.k, url: res.melhor.final, motivo });
    console.error(`recusada ${res.melhor.final}: ${motivo}`);
    // licença do Commons e host da página valem para a página toda: não adianta tentar outra imagem dela
    const daPaginaToda = Boolean(res.licencaRuim) || Boolean(hostRecusado(pagina));
    res = null;
    if (recusadas.length >= 3 || daPaginaToda) break;
  }
  if (!res) {
    await recusar(
      { pagina, url_imagem: recusadas[0].url, veiculo: siteName || publicador || host(pagina), credito_sugerido: null, confianca: null, pistas: [], largura: null, altura: null, avisos: [], recusadas: recusadas.map(({ url, motivo }) => ({ url, motivo })) },
      recusadas.length > 1 ? `${recusadas[0].motivo}; ${recusadas.length - 1} outra(s) imagem(ns) da página também recusada(s)` : recusadas[0].motivo,
      pagina
    );
  }
  const { melhor, usadaDoArtigo, nativa, teto, efetiva, semLargura, outra, k, pistas, melhorPista, anunciante, veiculo, alts, commons } = res;

  // ---- saída ----
  const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const escolha = sharp ? `${qtd(melhor.baixadas, "baixada e medida", "baixadas e medidas")}, ficou a de maior resolução útil (${melhor.largura}×${melhor.altura})` : "sem sharp para medir, ficou a primeira que baixou";
  const origens = [...new Set(principais.filter((c) => mesmaImagem(c.chave, k)).flatMap((c) => c.origens))].join(", ");
  const naoBaixou = semLargura.filter((c) => c.falha).length;
  const notaOutras = !semLargura.length
    ? ""
    : !outra
      ? `; abaixo da resolução útil, tentou medir também ${qtd(naoBaixou, "outra imagem do artigo sem largura declarada", "outras imagens do artigo sem largura declarada")}, sem conseguir baixar`
      : `; abaixo da resolução útil, mediu também ${qtd(outra.baixadas, "outra imagem do artigo sem largura declarada", "outras imagens do artigo sem largura declarada")}${naoBaixou ? ` (${qtd(naoBaixou, "não baixou", "não baixaram")})` : ""}` +
        (util(outra.largura, outra.altura) > util(efetiva.largura, efetiva.altura)
          ? `: a de ${outra.largura}×${outra.altura} tem mais resolução útil, mas é outra imagem; se servir, rode de novo com a url dela (em candidatos)`
          : ": nenhuma com mais resolução útil");
  const motivo = usadaDoArtigo
    ? `${principais.length ? "a imagem principal não baixou" : "a página não declara imagem principal (og:image, twitter:image, JSON-LD)"}; imagens do artigo: ${qtd(doArtigo.length, "candidata", "candidatas")}, ${escolha}`
    : `imagem principal da página (${origens}); ${qtd(principais.length, "candidata", "candidatas")}, ${escolha}${notaOutras}`;
  const avisos = [
    ...semSharp,
    ...(nativa
      ? [`ampliada pelo CDN (nativa ${nativa.largura}x${nativa.altura}): o arquivo tem ${melhor.largura}x${melhor.altura}, mas a mesma foto pedida com ${Math.round(pedido(teto.url).largura)} px de largura voltou com ${nativa.largura}x${nativa.altura}; a resolução útil é a da nativa`]
      : []),
    ...(!teto && pedeAmpliar(melhor.c.url) ? [avisoAmpliar(melhor.largura, melhor.altura)] : []),
    ...avisosDeTamanho(efetiva.largura, efetiva.altura),
    ...avisoFormato(melhor.formato),
  ];
  if (usadaDoArtigo && principais.length) avisos.push("a imagem principal da página não baixou: confira se a escolhida serve");
  // até 8, na ordem da lista, com as que foram baixadas (medida ou falha) sempre dentro
  const todas = [...principais, ...doArtigo];
  const listadas = [...todas.filter((c) => c.medida || c.falha).slice(0, 8), ...todas.filter((c) => !c.medida && !c.falha)].slice(0, 8);
  const candidatos = todas.filter((c) => listadas.includes(c)).map((c) => ({
    url: c.url,
    origem: c.origens.join("+") + (c.limpa ? " (sem parâmetros de tamanho)" : ""),
    largura_declarada: c.largura,
    principal: c.principal,
    ...(c.medida && { medida: c.medida }),
    ...(c.falha && { falha: c.falha }),
  }));
  await salvar(
    {
      pagina,
      url_imagem: melhor.final,
      veiculo,
      credito_sugerido: melhorPista?.credito || (anunciante ? `${px("Imagem:")} ${empresa}` : `${padrao} ${veiculo}`),
      confianca: melhorPista?.forca || (anunciante ? "media" : "baixa"),
      pistas: pistas.map(({ tipo, texto }) => ({ tipo, texto })),
      autor_da_materia: nomesAutores[0] || null,
      ...(commons && { licenca: commons.licenca, autor: commons.autor }),
      ...(recusadas.length && { recusadas: recusadas.map(({ url, motivo }) => ({ url, motivo })) }),
      largura: melhor.largura,
      altura: melhor.altura,
      ...(nativa && { nativa }),
      avisos,
      motivo,
      candidatos,
    },
    melhor.buf,
    melhor.formato,
    pagina,
    alts
  );
}
