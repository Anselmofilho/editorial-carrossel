// Cascata de busca de imagem para a capa ou para uma prova. Junta candidatos de 7 degraus,
// em ordem fixa, grava imagens/candidatos.json e a folha de contato (folha.mjs --candidatos) para o agente
// escolher olhando. Não escolhe sozinho.
// Uso: node buscar_imagens.mjs <TRABALHO> [--capa | --prova "<o que precisa provar>"] [--empresa "X"] [--pessoa "Nome"] [--termos "..."]
// Sem --capa nem --prova, vale --capa. Lê <TRABALHO>/tweet.json e a tabela "Páginas com imagem" do
// <TRABALHO>/fatos.md (linhas | URL | O que tem |; sem tabela, degraus 2 e 4 vazios).
// Degraus: 1 mídia do tweet (o que o buscar_tweet.mjs já baixou) · 2 página oficial (host com a empresa ou
// "oficial" na tabela; até 3 páginas, 3 imagens cada) · 3 quadros do vídeo oficial (ffmpeg; yt-dlp para URL) ·
// 4 matérias (até 4 páginas, 1 imagem cada) · 5 Wikimedia Commons + Openverse (só CC0, PDM, CC BY, CC BY-SA) ·
// 6 Google Imagens, só para descobrir a página de origem (CAPTCHA = pulado, nunca driblado) · 7 capa
// tipográfica (sempre o último item, sem arquivo).
// Agência ou banco pago e banco genérico (agencias.mjs) nem são abertos pelo host, e o
// buscar_imagem.mjs recusa pelo crédito, IPTC/XMP e nome do arquivo (código 4): ficam na lista com
// recusada: true, sem arquivo. Para quando já há 3 candidatos bons para capa (foto, util_capa >= 1080) ou 4
// para prova (largura >= 976), sempre depois dos degraus 1 e 2. Teto: 24 baixados e 8 min.
// Saída: imagens/cand-NN-<origem>.<ext> + .json (formato do buscar_imagem.mjs), imagens/candidatos.json,
// imagens/folha-candidatos-N.jpg. Execução nova apaga imagens/cand-* e imagens/candidatos.json antigos.
// Teste: BUSCAR_GOOGLE_HTML=<arquivo.html> faz o degrau 6 ler esse HTML em vez de abrir o Google.
// Códigos: 0 pelo menos 1 candidato não recusado · 3 só a tipográfica · 2 uso errado.
import { spawnSync } from "node:child_process";
import { setDefaultResultOrder } from "node:dns";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hostRecusado, licencaOk } from "./agencias.mjs";
import { tipoEstimado } from "./tipo_imagem.mjs";
import { IDIOMA, prefixo as px } from "./lingua.mjs";

// IPv4 first: on hosts without a working IPv6 route the Openverse fetch hung for 30 s
setDefaultResultOrder("ipv4first");
const AQUI = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opcao = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? null : (args.splice(i, 2)[1] ?? "").trim();
};
const flag = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? false : (args.splice(i, 1), true);
};
const prova = opcao("--prova");
const capaFlag = flag("--capa");
const empresa = opcao("--empresa");
const pessoa = opcao("--pessoa");
const termos = opcao("--termos");
const [trabalho, ...sobra] = args;
if (!trabalho || sobra.length || (prova !== null && capaFlag) || [prova, empresa, pessoa, termos].some((v) => v === "") || !existsSync(trabalho)) {
  console.error('uso: node buscar_imagens.mjs <TRABALHO> [--capa | --prova "<o que precisa provar>"] [--empresa "X"] [--pessoa "Nome"] [--termos "..."]');
  process.exit(2);
}
const modo = prova !== null ? "prova" : "capa";
const TRAB = resolve(trabalho);
const IMG = join(TRAB, "imagens");
const INICIO = Date.now();
const TETO_MS = 8 * 60 * 1000;
const MAX_BAIXADOS = 24;
const UA_API = "editorial-carrossel/1.0";
const resta = () => TETO_MS - (Date.now() - INICIO);
const log = (m) => console.error(m);

const slug = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\d*\./, "").toLowerCase();
  } catch {
    return "";
  }
};
const lerJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const temComando = (c) => !spawnSync(c, ["--version"], { encoding: "utf8" }).error;
const util = (l, a) => (l && a ? Math.floor(Math.min(l, a * 0.8)) : null);

// ---------- limpeza da execução anterior (só cand-* e candidatos.json) ----------
await mkdir(IMG, { recursive: true });
for (const f of await readdir(IMG)) if (/^cand-/.test(f) || f === "candidatos.json") await unlink(join(IMG, f)).catch(() => {});

// ---------- entradas ----------
const tweet = lerJson(join(TRAB, "tweet.json"));
function tabelaPaginas() {
  let md;
  try {
    md = readFileSync(join(TRAB, "fatos.md"), "utf8");
  } catch {
    return [];
  }
  const i = md.search(/^#+\s*P[áa]ginas com imagem/im);
  if (i < 0) return [];
  const linhas = [];
  for (const l of md.slice(i).split("\n").slice(1)) {
    if (/^#+\s/.test(l)) break;
    if (!l.trim().startsWith("|")) {
      if (linhas.length) break;
      continue;
    }
    const cel = l.split("|").slice(1, -1).map((c) => c.trim());
    const url = (cel[0] || "").match(/https?:\/\/[^\s|)>`]+/)?.[0];
    if (url) linhas.push({ url, oque: cel[1] || "" });
  }
  return linhas;
}
const paginas = tabelaPaginas();
const eSlug = slug(empresa).replace(/-/g, "");
const daEmpresa = (u) => Boolean(eSlug) && host(u).split(/[.-]/).some((p) => p === eSlug || p.includes(eSlug));
// rede social não é página oficial nem matéria: dali só vêm avatares de outras contas (a mídia do tweet é o degrau 1)
const SOCIAIS = /(^|\.)(pinterest\.[a-z.]+|instagram\.com|facebook\.com|x\.com|twitter\.com|tiktok\.com|youtube\.com)$/;

// ---------- estado ----------
const candidatos = [];
const degraus = [];
let nn = 0; // ordem de chegada dos arquivos cand-NN
let baixados = 0;
let estourou = false;
const tentadosHosts = new Set();

function registrar(degrau, origem, j, extra = {}) {
  const c = {
    n: candidatos.length + 1,
    degrau,
    origem,
    pagina: j?.pagina ?? extra.pagina ?? null,
    url: j?.url_imagem ?? extra.url ?? null,
    arquivo: j?.recusada ? null : j?.arquivo ?? null,
    credito: j?.credito_sugerido ?? null,
    licenca: j?.licenca ?? extra.licenca ?? null,
    autor: j?.autor ?? extra.autor ?? null,
    confianca: j?.confianca ?? null,
    largura: j?.largura ?? null,
    altura: j?.altura ?? null,
    util_capa: util(j?.largura, j?.altura),
    tipo_estimado: j?.tipo_estimado ?? null,
    recusada: Boolean(j?.recusada || extra.recusada),
    motivo_recusa: j?.motivo_recusa ?? extra.motivo_recusa ?? null,
    avisos: j?.avisos ?? [],
  };
  candidatos.push(c);
  return c;
}
const recusarSemAbrir = (degrau, origem, url, motivo) => registrar(degrau, origem, null, { url, pagina: url, recusada: true, motivo_recusa: motivo });

// roda o buscar_imagem.mjs; devolve o .json (ok ou recusado) ou { erro }
function buscarImagem(url, nome, extras = [], timeoutMs = 60000) {
  const t = Math.min(timeoutMs, resta());
  if (t <= 1000) return { erro: "timeout", timeout: true };
  const r = spawnSync(process.execPath, [join(AQUI, "buscar_imagem.mjs"), url, TRAB, nome, ...extras], { encoding: "utf8", timeout: t, maxBuffer: 32 * 1024 * 1024 });
  if (r.error?.code === "ETIMEDOUT" || r.signal) return { erro: `passou de ${Math.round(t / 1000)} s`, timeout: resta() <= 1000 };
  if (r.status === 0 || r.status === 4) {
    const j = lerJson(join(IMG, `${nome}.json`));
    if (j) return j;
  }
  return { erro: (r.stderr || "").trim().split("\n").pop() || `código ${r.status}` };
}
// próximo nome cand-NN-<origem>; o número só avança quando um arquivo foi gravado
const proximo = (origem) => `cand-${String(nn + 1).padStart(2, "0")}-${origem}`;
// a mesma foto em outra URL (og:image e srcset, Commons e Openverse): assinatura de 8×8 em cinza
const sharpP = import("sharp").then((m) => m.default).catch(() => null);
const assinaturas = [];
async function assinatura(arquivo) {
  const sharp = await sharpP;
  if (!sharp) return null;
  try {
    const px = await sharp(arquivo).rotate().resize(9, 8, { fit: "fill" }).grayscale().raw().toBuffer();
    let bits = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? "1" : "0";
    return bits;
  } catch {
    return null;
  }
}
const distancia = (a, b) => [...a].filter((c, i) => c !== b[i]).length;
async function repetida(j) {
  if (!j.arquivo || j.recusada) return null;
  const a = await assinatura(join(TRAB, j.arquivo));
  if (!a) return null;
  const igual = assinaturas.find((x) => distancia(x.a, a) <= 6);
  if (igual) return igual.n;
  assinaturas.push({ a, n: candidatos.length + 1 });
  return null;
}
async function apagarCand(j) {
  for (const p of [j.arquivo, j.arquivo.replace(/\.[^.]+$/, ".json")]) await unlink(join(TRAB, p)).catch(() => {});
}
async function baixar(degrau, origem, url, extras = [], meta = {}) {
  if (baixados >= MAX_BAIXADOS) return { parar: true };
  const j = buscarImagem(url, proximo(origem), extras);
  if (j.erro) return j;
  const igual = await repetida(j);
  if (igual) {
    await apagarCand(j);
    return { erro: `a mesma imagem do candidato #${igual}` };
  }
  nn++;
  if (!j.recusada) baixados++;
  return { c: registrar(degrau, origem, j, meta) };
}

const bons = () =>
  modo === "capa"
    ? candidatos.filter((c) => !c.recusada && c.arquivo && c.tipo_estimado === "foto" && (c.util_capa || 0) >= 1080).length
    : candidatos.filter((c) => !c.recusada && c.arquivo && (c.largura || 0) >= 976).length;
const basta = () => (modo === "capa" ? bons() >= 3 : bons() >= 4);

async function degrau(n, nome, fn) {
  const t0 = Date.now();
  const d = { n, nome, estado: "ok", motivo: null, ms: 0 };
  if (estourou || resta() <= 1000) {
    estourou = true;
    Object.assign(d, { estado: "timeout", motivo: "teto de 8 min da execução" });
  } else {
    const antes = candidatos.length;
    try {
      const r = (await fn()) || {};
      if (r.estado) Object.assign(d, r);
      else if (candidatos.length === antes) Object.assign(d, { estado: "vazio", motivo: r.motivo || "nenhum candidato" });
      else if (r.motivo) d.motivo = r.motivo;
    } catch (e) {
      Object.assign(d, { estado: "erro", motivo: e.message.split("\n")[0] });
    }
    if (resta() <= 1000 && d.estado !== "pulado") {
      estourou = true;
      d.estado = "timeout";
      d.motivo = `${d.motivo ? `${d.motivo}; ` : ""}teto de 8 min da execução`;
    }
  }
  d.ms = Date.now() - t0;
  degraus.push(d);
  log(`degrau ${n} (${nome}): ${d.estado}${d.motivo ? ` · ${d.motivo}` : ""} · ${d.ms} ms · ${candidatos.length} candidato(s)`);
  return d;
}

// ---------- degrau 1: mídia do tweet ----------
await degrau(1, "tweet", async () => {
  let arquivos = [];
  try {
    arquivos = (await readdir(IMG)).filter((f) => /^(tweet|citado)-.*\.(jpe?g|png|webp)$/i.test(f)).sort();
  } catch {}
  if (!arquivos.length) return { motivo: tweet ? "o tweet não tem foto nem pôster baixado em imagens/" : "sem tweet.json nem mídia do tweet em imagens/" };
  for (const f of arquivos.slice(0, 8)) {
    const lado = lerJson(join(IMG, f.replace(/\.[^.]+$/, ".json")));
    const nome = `${proximo("tweet")}${extname(f).toLowerCase()}`;
    await copyFile(join(IMG, f), join(IMG, nome));
    nn++;
    const sharp = await import("sharp").then((m) => m.default).catch(() => null);
    const med = sharp ? await sharp(join(IMG, nome)).metadata().catch(() => null) : null;
    const j = {
      ...(lado || { pagina: tweet?.url ?? null, url_imagem: null, veiculo: "X", credito_sugerido: tweet?.autor ? `${px("Imagem:")} ${tweet.autor}` : null, confianca: "media", pistas: [{ tipo: "tweet", texto: `mídia do post de @${tweet?.handle ?? "?"}` }], avisos: [] }),
      arquivo: `imagens/${nome}`,
      origem_tweet: `imagens/${f}`,
      largura: lado?.largura ?? med?.width ?? null,
      altura: lado?.altura ?? med?.height ?? null,
    };
    j.tipo_estimado = lado?.tipo_estimado ?? (await tipoEstimado(join(IMG, nome), { nome: f }));
    if (await repetida(j)) {
      await unlink(join(IMG, nome)).catch(() => {});
      continue;
    }
    await writeFile(join(IMG, nome.replace(/\.[^.]+$/, ".json")), JSON.stringify(j, null, 2) + "\n");
    registrar(1, "tweet", j);
  }
});

// ---------- degrau 2: página oficial ----------
// vídeo (linha "vídeo oficial", arquivo .mp4/.webm, YouTube) é do degrau 3, não da página oficial
const ehVideo = (p) => /v[íi]deo oficial/i.test(p.oque) || /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(p.url) || /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host(p.url));
const oficiais = paginas.filter((p) => !ehVideo(p) && !SOCIAIS.test(host(p.url)) && (daEmpresa(p.url) || /oficial/i.test(p.oque))).slice(0, 3);
await degrau(2, "oficial", async () => {
  if (!paginas.length) return { motivo: "fatos.md sem a tabela \"Páginas com imagem\"" };
  if (!oficiais.length) return { motivo: `nenhuma linha da tabela é da empresa${empresa ? ` (${empresa})` : " (sem --empresa)"} nem diz "oficial"` };
  const falhas = [];
  for (const p of oficiais) {
    tentadosHosts.add(host(p.url));
    const ag = hostRecusado(p.url);
    if (ag) {
      recusarSemAbrir(2, "oficial", p.url, `agência paga: ${ag} (host)`);
      continue;
    }
    const emp = empresa ? ["--empresa", empresa] : [];
    const r = await baixar(2, "oficial", p.url, emp);
    if (r.parar) break;
    if (r.erro) {
      falhas.push(`${host(p.url)}: ${r.erro}`);
      continue;
    }
    // mais 2 imagens da mesma página: os 2 maiores candidatos do .json dela, pela URL
    const j = lerJson(join(TRAB, r.c.arquivo ? r.c.arquivo.replace(/\.[^.]+$/, ".json") : "")) || {};
    const radical = (u) => {
      try {
        return new URL(u).pathname.split("/").pop().replace(/\.[a-z0-9]+$/i, "").replace(/[-_]\d{2,5}x\d{2,5}$/, "").replace(/[-_](scaled|e\d{10,})$/, "").toLowerCase();
      } catch {
        return u;
      }
    };
    const vistos = new Set([radical(j.url_imagem || "")]);
    const larg = (c) => Number(String(c.medida || "").split("x")[0]) || c.largura_declarada || 0;
    const outros = (j.candidatos || []).filter((c) => !c.falha).sort((a, b) => larg(b) - larg(a));
    let extra = 0;
    for (const c of outros) {
      if (extra >= 2) break;
      const rad = radical(c.url);
      if (vistos.has(rad)) continue;
      vistos.add(rad);
      const r2 = await baixar(2, "oficial", c.url, [...emp, "--pagina", p.url]);
      if (r2.parar) break;
      if (!r2.erro) extra++;
    }
  }
  return falhas.length ? { motivo: falhas.join("; ") } : {};
});

// ---------- degrau 3: quadros do vídeo oficial ----------
if (!basta())
  await degrau(3, "video", async () => {
    if (!temComando("ffmpeg")) return { estado: "pulado", motivo: "sem ffmpeg" };
    const fontes = [];
    try {
      for (const f of (await readdir(join(TRAB, "videos"))).filter((f) => /^(tweet|citado)-video-\d+\.mp4$/.test(f)).sort()) {
        const j = lerJson(join(TRAB, "videos", f.replace(/\.mp4$/, ".json")));
        const quem = slug(`${j?.autor || ""} ${j?.handle || ""}`).replace(/-/g, "");
        if (eSlug && quem.includes(eSlug)) fontes.push({ fonte: join(TRAB, "videos", f), rotulo: f });
      }
    } catch {}
    const ytdlp = temComando("yt-dlp");
    // linha "vídeo oficial" só entra se for da empresa pedida: host, pasta da URL (x.com/<conta>) ou o texto
    // ("canal X" quando a linha diz o canal); senão os quadros sairiam com crédito da empresa errada
    const compacto = (s) => slug(s).replace(/-/g, "");
    const pastas = (u) => {
      try {
        return new URL(u).pathname.split("/").map(compacto);
      } catch {
        return [];
      }
    };
    const outras = [];
    for (const p of paginas.filter((p) => /v[íi]deo oficial/i.test(p.oque))) {
      const canal = p.oque.match(/\bcanal\s+([^,;.()]+)/i)?.[1];
      const ok = !eSlug || (daEmpresa(p.url) || pastas(p.url).includes(eSlug) || compacto(canal ?? p.oque).includes(eSlug));
      if (!ok) outras.push(canal ? `${host(p.url)} (canal ${canal.trim()})` : host(p.url));
      else if (ytdlp) fontes.push({ fonte: p.url, rotulo: host(p.url) });
    }
    const deOutra = outras.length ? `vídeo de outra empresa: ${outras.join(", ")}` : null;
    if (!fontes.length) return { motivo: deOutra || `nenhum vídeo da empresa${empresa ? ` (${empresa})` : " (sem --empresa)"} em videos/ nem linha "vídeo oficial" na tabela${ytdlp ? "" : " (e sem yt-dlp para URL)"}` };
    if (!empresa) return { estado: "pulado", motivo: "vídeo oficial pede --empresa" };
    const falhas = [];
    let v = 0;
    for (const { fonte, rotulo } of fontes.slice(0, 2)) {
      if (baixados >= MAX_BAIXADOS) break;
      const t = Math.min(240000, resta());
      if (t <= 1000) break;
      const nome = `cand-v${++v}`;
      const r = spawnSync(process.execPath, [join(AQUI, "quadros_video.mjs"), fonte, TRAB, nome, "--empresa", empresa, "--max", "6"], { encoding: "utf8", timeout: t, maxBuffer: 64 * 1024 * 1024 });
      if (r.status !== 0) {
        falhas.push(`${rotulo}: ${r.error?.code === "ETIMEDOUT" || r.signal ? `passou de ${Math.round(t / 1000)} s` : (r.stderr || "").trim().split("\n").pop()}`);
        continue;
      }
      const quadros = (await readdir(IMG)).filter((f) => new RegExp(`^${nome}-q\\d+\\.jpg$`).test(f)).sort();
      for (const q of quadros) {
        if (baixados >= MAX_BAIXADOS) break;
        const j = lerJson(join(IMG, q.replace(/\.jpg$/, ".json")));
        if (!j) continue;
        if (await repetida(j)) {
          await apagarCand(j);
          continue;
        }
        baixados++;
        registrar(3, "video", j);
      }
    }
    if (deOutra) falhas.push(deOutra);
    return falhas.length ? { motivo: falhas.join("; ") } : {};
  });

// ---------- degrau 4: matérias ----------
if (!basta())
  await degrau(4, "materia", async () => {
    const usadas = new Set(oficiais.map((p) => p.url));
    const resto = paginas.filter((p) => !usadas.has(p.url) && !ehVideo(p) && !SOCIAIS.test(host(p.url)));
    if (!resto.length) return { motivo: paginas.length ? "nenhuma outra linha na tabela" : "fatos.md sem a tabela \"Páginas com imagem\"" };
    const falhas = [];
    let abertas = 0;
    for (const p of resto) {
      if (abertas >= 4 || basta()) break;
      tentadosHosts.add(host(p.url));
      const ag = hostRecusado(p.url);
      if (ag) {
        recusarSemAbrir(4, "materia", p.url, `agência paga: ${ag} (host)`);
        continue;
      }
      abertas++;
      const r = await baixar(4, "materia", p.url);
      if (r.parar) break;
      if (r.erro) falhas.push(`${host(p.url)}: ${r.erro}`);
    }
    return falhas.length ? { motivo: falhas.join("; ") } : {};
  });

// ---------- degrau 5: Wikimedia Commons + Openverse ----------
async function api(url) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const t = Math.min(30000, resta());
    if (t <= 1000) throw new Error("teto de 8 min da execução");
    try {
      const r = await fetch(url, { headers: { "user-agent": UA_API, accept: "application/json" }, signal: AbortSignal.timeout(t) });
      if (r.status === 429) throw Object.assign(new Error("HTTP 429 (cota da API)"), { final: true });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { final: true });
      return await r.json();
    } catch (e) {
      if (e.final || !(e.name === "TimeoutError" || e.name === "AbortError") || tentativa === 1) throw e;
    }
  }
}
const textoHtml = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
const PALAVRAS_VAZIAS = new Set("para com como sobre entre depois antes mostra mostram print imagem foto tela the and with from that this what quando onde".split(" "));
function consultas() {
  const q = [pessoa, termos].filter(Boolean);
  if (q.length) return q.slice(0, 2);
  // 1º substantivo da prova, aproximado: 1ª palavra só de letras com 4+ letras que não é palavra vazia
  const substantivo = (prova || "").split(/[^\p{L}\p{N}-]+/u).find((w) => /^\p{L}[\p{L}-]{3,}$/u.test(w) && !PALAVRAS_VAZIAS.has(w.toLowerCase()));
  const q2 = [empresa, substantivo].filter(Boolean).join(" ");
  return q2 ? [q2] : [];
}
// quoted query = the whole phrase: unquoted, a two-word product name pulled unrelated photos (priests, drones,
// 17th-century paintings) that counted as "good for the cover"
const frase = (q) => `"${q.replace(/"/g, "")}"`;
if (!basta())
  await degrau(5, "bancos", async () => {
    const qs = consultas();
    if (!qs.length) return { estado: "pulado", motivo: "sem --pessoa, --termos nem --empresa para consultar" };
    const notas = [];
    // Commons
    const commons = [];
    try {
      for (const q of qs) {
        const j = await api(`https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(frase(q))}&gsrlimit=6&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=2160`);
        for (const p of j?.query?.pages || []) {
          const ii = p.imageinfo?.[0];
          if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime) || commons.some((c) => c.titulo === p.title)) continue;
          commons.push({ titulo: p.title, ii, licenca: textoHtml(ii.extmetadata?.LicenseShortName?.value), autor: textoHtml(ii.extmetadata?.Artist?.value) });
        }
      }
    } catch (e) {
      notas.push(`Commons: ${e.message}`);
    }
    for (const c of commons.filter((c) => !licencaOk(c.licenca))) recusarSemAbrir(5, "commons", c.ii.descriptionurl, `licença fora da lista: ${c.licenca || "sem licença"} (só CC0, PDM, CC BY e CC BY-SA)`).licenca = c.licenca || null;
    const okCommons = commons.filter((c) => licencaOk(c.licenca)).sort((a, b) => b.ii.width * b.ii.height - a.ii.width * a.ii.height).slice(0, 3);
    for (const c of okCommons) {
      const r = await baixar(5, "commons", c.ii.thumburl || c.ii.url, ["--pagina", c.ii.descriptionurl], { licenca: c.licenca, autor: c.autor });
      if (r.parar) break;
      if (r.erro) notas.push(`Commons ${c.titulo}: ${r.erro}`);
    }
    // Openverse
    const ov = [];
    try {
      for (const q of qs) {
        const j = await api(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(frase(q))}&license=by,by-sa,cc0,pdm&page_size=6&mature=false`);
        for (const r of j?.results || []) if (!ov.some((o) => o.url === r.url)) ov.push(r);
      }
    } catch (e) {
      notas.push(`Openverse: ${e.message}`);
    }
    const FONTE = { flickr: "Flickr", wikimedia: "Wikimedia Commons" };
    const nomeLic = (r) => `${r.license === "cc0" ? "CC0" : r.license === "pdm" ? "PDM" : `CC ${r.license.toUpperCase()}`}${r.license_version ? ` ${r.license_version}` : ""}`;
    const okOv = [];
    const arquivoWiki = (u) => {
      try {
        return decodeURIComponent(new URL(u).pathname.split("/").pop()).toLowerCase();
      } catch {
        return u;
      }
    };
    const doCommons = new Set(commons.map((c) => arquivoWiki(c.ii.url)));
    for (const r of ov) {
      if (/(^|\.)wikimedia\.org$/.test(host(r.url)) && doCommons.has(arquivoWiki(r.url))) continue; // o Commons já trouxe

      const lic = nomeLic(r);
      const ag = hostRecusado(r.url) || hostRecusado(r.foreign_landing_url);
      if (ag) recusarSemAbrir(5, "openverse", r.foreign_landing_url || r.url, `${/Unsplash|Pexels/.test(ag) ? "banco genérico" : "agência paga"}: ${ag} (host)`);
      else if (!licencaOk(lic)) recusarSemAbrir(5, "openverse", r.foreign_landing_url || r.url, `licença fora da lista: ${lic}`).licenca = lic;
      else okOv.push(r);
    }
    for (const r of okOv.sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0)).slice(0, 3)) {
      const lic = nomeLic(r);
      const fonte = FONTE[r.source] || (r.source ? r.source[0].toUpperCase() + r.source.slice(1) : "Openverse");
      const autor = r.creator || "autor desconhecido";
      const extras = ["--credito", `${px("Foto:")} ${autor}/${fonte} (${lic})`, "--licenca", lic, ...(r.foreign_landing_url ? ["--pagina", r.foreign_landing_url] : [])];
      const res = await baixar(5, "openverse", r.url, extras, { licenca: lic, autor });
      if (res.parar) break;
      if (res.erro) notas.push(`Openverse ${host(r.url)}: ${res.erro}`);
      else if (!res.c.recusada) res.c.autor = autor;
    }
    return notas.length ? { motivo: notas.join("; ") } : {};
  });

// ---------- degrau 6: Google Imagens, só para descobrir a página de origem ----------
const DO_GOOGLE = /(^|\.)(google\.[a-z.]+|gstatic\.com|googleusercontent\.com)$/;
function origensDoHtml(html) {
  const dec = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const urls = [...html.matchAll(/data-lpage="([^"]+)"/g)].map((m) => dec(m[1]));
  if (!urls.length) for (const m of html.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+)"/g)) urls.push(dec(m[1]));
  return urls;
}
if (!basta())
  await degrau(6, "google", async () => {
    const q = pessoa || termos;
    if (!q) return { estado: "pulado", motivo: "sem --pessoa nem --termos" };
    let html;
    if (process.env.BUSCAR_GOOGLE_HTML) {
      html = await readFile(process.env.BUSCAR_GOOGLE_HTML, "utf8");
    } else {
      const t = Math.min(45000, resta());
      if (t <= 5000) return { estado: "timeout", motivo: "teto de 8 min da execução" };
      const { chromium } = await import("playwright-core");
      const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), headless: true });
      try {
        const page = await browser.newPage();
        await page.goto(`https://www.google.com/search?udm=2&hl=${encodeURIComponent(IDIOMA)}&q=${encodeURIComponent(q)}`, { waitUntil: "domcontentloaded", timeout: t });
        await page.waitForTimeout(2500);
        const u = page.url();
        if (/\/sorry\//.test(u) || (await page.locator("form#captcha-form, #recaptcha").count())) return { estado: "pulado", motivo: "captcha" };
        if (/consent\.google\./.test(u)) return { estado: "pulado", motivo: "consentimento" };
        html = await page.content();
      } finally {
        await browser.close();
      }
    }
    const vistas = new Set();
    const lista = [];
    for (const u of origensDoHtml(html)) {
      const h = host(u);
      if (!h || DO_GOOGLE.test(h) || /encrypted-tbn|^data:/.test(u) || vistas.has(h)) continue;
      vistas.add(h);
      if (SOCIAIS.test(h) || tentadosHosts.has(h)) continue;
      lista.push(u);
      if (lista.length >= 8) break;
    }
    if (!lista.length) return { motivo: "nenhuma página de origem nos resultados" };
    let baixou = 0;
    const falhas = [];
    for (const u of lista) {
      if (baixou >= 4 || basta()) break;
      const ag = hostRecusado(u);
      if (ag) {
        recusarSemAbrir(6, "google", u, `${/Unsplash|Pexels/.test(ag) ? "banco genérico" : "agência paga"}: ${ag} (host)`);
        continue;
      }
      const r = await baixar(6, "google", u);
      if (r.parar) break;
      if (r.erro) falhas.push(`${host(u)}: ${r.erro}`);
      else baixou++;
    }
    return { motivo: `${lista.length} página(s) de origem${falhas.length ? `; ${falhas.join("; ")}` : ""}` };
  });

// ---------- degrau 7: capa tipográfica ----------
degraus.push({ n: 7, nome: "tipografica", estado: "ok", motivo: null, ms: 0 });
candidatos.push({ n: candidatos.length + 1, degrau: 7, origem: "tipografica", pagina: null, url: null, arquivo: null, credito: null, licenca: null, autor: null, confianca: null, largura: null, altura: null, util_capa: null, tipo_estimado: null, recusada: false, motivo_recusa: null, avisos: [] });

// ---------- saída ----------
const parouEm = degraus.filter((d) => d.n < 7).at(-1)?.n ?? null;
const saida = { gerado_em: new Date().toISOString(), modo, prova, empresa, pessoa, termos, estado: estourou ? "timeout" : "ok", degraus, parou_em: parouEm, candidatos, folha: [] };
await writeFile(join(IMG, "candidatos.json"), JSON.stringify(saida, null, 2) + "\n");
const f = spawnSync(process.execPath, [join(AQUI, "folha.mjs"), TRAB, "--candidatos"], { encoding: "utf8", timeout: 120000 });
if (f.status !== 0) log(`folha de candidatos não saiu: ${(f.stderr || "").trim().split("\n").pop()}`);
saida.folha = (await readdir(IMG)).filter((x) => /^folha-candidatos-\d+\.jpg$/.test(x)).sort().map((x) => `imagens/${x}`);
await writeFile(join(IMG, "candidatos.json"), JSON.stringify(saida, null, 2) + "\n");

const validos = candidatos.filter((c) => c.arquivo && !c.recusada);
for (const c of candidatos) console.log(`#${c.n} · degrau ${c.degrau} · ${c.origem} · ${c.recusada ? `RECUSADA: ${c.motivo_recusa}` : c.arquivo ? `${c.arquivo} · ${c.largura}×${c.altura} · ${c.tipo_estimado} · ${c.credito}` : "capa tipográfica"}`);
console.log(`candidatos: imagens/candidatos.json · folha: ${saida.folha.join(", ") || "nenhuma"} · ${Math.round((Date.now() - INICIO) / 1000)} s`);
process.exit(validos.length ? 0 : 3);
