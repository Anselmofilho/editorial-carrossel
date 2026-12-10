// Tira quadros parados de um vídeo para a capa ou o miolo, ou corta um trecho dele para prova de vídeo.
// Vídeo oficial do anúncio (o do tweet da empresa, o da página oficial ou o do canal oficial): --empresa "Nome",
// crédito "Imagem: <empresa>" no quadro e "Vídeo: <empresa>" no trecho. Vídeo de terceiro (que não é da empresa)
// continua proibido (direitos.md).
// Gravação sua da página ou do app do produto (tela de terceiro, arquivo local): --gravacao <site ou url>, crédito
// "Print: <site>" no quadro e "Vídeo: <site>" no trecho. Gravação do próprio autor do carrossel: "propria": true no roteiro.
// Prefixos em inglês (Screenshot:, Image:, Video:) quando o brand.json tem idioma "en".
// Uso: node quadros_video.mjs <url-ou-arquivo> <pasta> [nome] [--empresa "Nome" | --gravacao <site>] [--max 12] [--trecho 0:12-0:20]
// URL (YouTube, X, página com vídeo): baixa pelo yt-dlp em <pasta>/videos/, em 1440p quando há (1080p ou mais), e
// grava videos/<nome>.json com a origem (página, título, canal, empresa), que a rodada com o arquivo (--trecho) herda.
// Arquivo local (ex.: videos/tweet-video-1.mp4 do buscar_tweet.mjs): usa como está e lê o .json ao lado, se houver;
// sem .json, sem --empresa e sem --gravacao, a origem é desconhecida e o crédito sugerido fica vazio (null).
// Quadros: um por tela parada e um por cena (ffmpeg freezedetect e detecção de corte), no meio de cada uma, as
// mais longas primeiro, até --max; vídeo sem nenhuma das duas sai em quadros espaçados. Grava
// <pasta>/imagens/<nome>-qNN.jpg e um .json por quadro no formato do buscar_imagem.mjs (o QA lê o "confianca"),
// com tipo_estimado "foto" ou "tela" (tipo_imagem.mjs; quadro de vídeo nunca sai "arte").
// --trecho início-fim: só corta esse pedaço em <pasta>/videos/<nome>-trecho.mp4 (H.264, sem áudio), com .json.
// Precisa de ffmpeg e ffprobe; de yt-dlp só para URL. Códigos: 0 ok · 2 uso errado · 3 falhou.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { tipoEstimado } from "./tipo_imagem.mjs";
import { prefixo as px } from "./lingua.mjs";

const args = process.argv.slice(2);
const opcao = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? null : (args.splice(i, 2)[1] ?? "").trim();
};
const empresaOp = opcao("--empresa");
const gravacaoOp = opcao("--gravacao");
const maxTxt = opcao("--max");
const trechoTxt = opcao("--trecho");
const [entrada, pasta, nomePedido] = args;
const max = maxTxt === null ? 12 : Number(maxTxt);
const segundos = (s) => s.split(":").reduce((acc, p) => acc * 60 + Number(p), 0); // "75", "1:15", "0:01:15"
const trecho = trechoTxt === null ? null : trechoTxt.split("-").map(segundos);
const ehUrl = (s) => /^https?:\/\//i.test(s || "");
if (!entrada || !pasta || empresaOp === "" || gravacaoOp === "" || (empresaOp && gravacaoOp) || !(Number.isInteger(max) && max > 0) || (trecho && !(trecho.length === 2 && trecho.every(Number.isFinite) && trecho[1] > trecho[0]))) {
  console.error('uso: node quadros_video.mjs <url-ou-arquivo> <pasta> [nome] [--empresa "Nome" | --gravacao <site>] [--max 12] [--trecho 0:12-0:20]');
  process.exit(2);
}
// vídeo baixado de URL não é gravação sua: é o oficial da empresa (--empresa) ou de terceiro (proibido)
if (gravacaoOp && ehUrl(entrada)) {
  console.error("--gravacao vale só para arquivo local (a gravação que você fez da página ou do app); vídeo de URL é o oficial da empresa (--empresa)");
  process.exit(2);
}
const falhar = (msg) => {
  console.error(msg);
  process.exit(3);
};
const roda = (cmd, a) => spawnSync(cmd, a, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const ultima = (s) => (s || "").trim().split("\n").pop();
for (const c of ["ffmpeg", "ffprobe"]) if (roda(c, ["-version"]).error) falhar(`${c} não está instalado`);
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
const rel = (p) => (resolve(p).startsWith(resolve(pasta)) ? relative(resolve(pasta), resolve(p)) : resolve(p));

await mkdir(join(pasta, "videos"), { recursive: true });
await mkdir(join(pasta, "imagens"), { recursive: true });

// ---- o vídeo: baixa a URL ou usa o arquivo ----
let video;
let nome;
let origem = { pagina: null, titulo: null, canal: null };
let herdado = {}; // empresa ou gravação que uma rodada anterior gravou no .json ao lado do vídeo
if (ehUrl(entrada)) {
  if (roda("yt-dlp", ["--version"]).error) falhar("yt-dlp não está instalado: baixe o vídeo de outro jeito e passe o arquivo");
  const info = roda("yt-dlp", ["--no-playlist", "--no-warnings", "-J", entrada]);
  if (info.status !== 0) falhar(`yt-dlp não leu ${entrada}: ${ultima(info.stderr)}`);
  const j = JSON.parse(info.stdout);
  origem = { pagina: j.webpage_url || entrada, titulo: j.title || null, canal: j.channel || j.uploader || null, canal_url: j.channel_url || j.uploader_url || null, publicado: j.upload_date || null };
  nome = slug(nomePedido || j.title || "") || "video";
  // 1440p quando há (a capa 4:5 tirada de quadro 16:9 só chega a 1080 úteis com 1440 de altura); VP9 ou H.264,
  // que o ffmpeg decodifica sem biblioteca extra; só a imagem (o render usa o vídeo sem áudio)
  const d = roda("yt-dlp", ["--no-playlist", "--no-warnings", "-f", "bv*[height>=1080]/bv*/b", "-S", "res:1440,vcodec:vp9", "-o", join(pasta, "videos", `${nome}.%(ext)s`), "--no-simulate", "--print", "after_move:filepath", entrada]);
  video = ultima(d.stdout);
  if (d.status !== 0 || !video || !existsSync(video)) falhar(`yt-dlp não baixou ${entrada}: ${ultima(d.stderr)}`);
} else {
  video = resolve(entrada);
  if (!existsSync(video)) falhar(`arquivo não existe: ${entrada}`);
  nome = slug(nomePedido || basename(video).replace(/\.[^.]+$/, "")) || "video";
  // o .json ao lado diz de onde veio: do buscar_tweet.mjs (pagina, autor) ou de uma rodada anterior deste script
  // (pagina, titulo, canal e a empresa ou a gravação)
  const lado = video.replace(/\.[^.]+$/, ".json");
  if (existsSync(lado)) {
    try {
      const j = JSON.parse(readFileSync(lado, "utf8"));
      origem = { pagina: j.pagina || null, titulo: j.titulo || null, canal: j.canal || j.autor || null, canal_url: j.canal_url || null, publicado: j.publicado || null };
      herdado = { empresa: j.empresa || null, gravacao: j.gravacao || null };
    } catch {}
  }
}

const sonda = JSON.parse(roda("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", video]).stdout || "{}");
const largura = sonda.streams?.[0]?.width;
const altura = sonda.streams?.[0]?.height;
const duracao = Number(sonda.format?.duration);
if (!largura || !altura || !duracao) falhar(`ffprobe não leu o vídeo ${video}`);

const empresa = empresaOp || (gravacaoOp ? null : herdado.empresa) || null;
const gravacao = gravacaoOp || (empresaOp ? null : herdado.gravacao) || null;
// gravação sua: o site da tela gravada vai no crédito; com url, ela vira a página de origem
const site = gravacao && (ehUrl(gravacao) ? new URL(gravacao).hostname.replace(/^www\d*\./, "") : gravacao);
if (gravacao && ehUrl(gravacao)) origem.pagina ||= gravacao;
const dono = empresa || origem.canal;
// quadro: "Print: <site>" na gravação sua, "Imagem: <empresa>" no vídeo oficial; trecho: "Vídeo: …" nos dois.
// Origem desconhecida: nenhum crédito (null), e o aviso diz o que fazer
const credito = (quadro) => (site ? `${px(quadro ? "Print:" : "Vídeo:")} ${site}` : dono ? `${px(quadro ? "Imagem:" : "Vídeo:")} ${dono}` : null);
const confianca = empresa || site ? "media" : "baixa";
const regra = site
  ? null
  : dono
    ? "vale só se o vídeo é da própria empresa do anúncio (tweet, página ou canal oficial); vídeo de terceiro continua proibido (direitos.md)"
    : 'origem desconhecida (arquivo sem .json ao lado): vídeo oficial da empresa, rode com --empresa "<empresa>" ("Imagem: <empresa>" no quadro, "Vídeo: <empresa>" no trecho); gravação sua da página ou do app, com --gravacao <site> ("Print: <site>" no quadro, "Vídeo: <site>" no trecho); gravação do próprio autor do carrossel, "propria": true na prova, sem crédito; vídeo de terceiro que não é da empresa continua proibido (direitos.md)';
const avisosBase = regra ? [regra] : [];
const pistas = [
  ...(origem.titulo || origem.canal ? [{ tipo: "video", texto: [origem.titulo, origem.canal && `canal ${origem.canal}`].filter(Boolean).join(" · ") }] : []),
  ...(empresa ? [{ tipo: "empresa", texto: empresa }] : []),
  ...(site ? [{ tipo: "gravacao", texto: `gravação sua de ${site}` }] : []),
];
// a origem que vai nos .json (e que a próxima rodada com o arquivo herda)
const deOnde = { pagina: origem.pagina, titulo: origem.titulo, canal: origem.canal, ...(origem.canal_url && { canal_url: origem.canal_url }), ...(origem.publicado && { publicado: origem.publicado }), ...(empresa && { empresa }), ...(gravacao && { gravacao }) };
const json = (o) => JSON.stringify(o, null, 2) + "\n";
// baixado de URL: grava a origem ao lado do vídeo, para o --trecho (e mais quadros) com o arquivo não perder a página
if (ehUrl(entrada)) await writeFile(video.replace(/\.[^.]+$/, ".json"), json({ arquivo: rel(video), ...deOnde, largura, altura, duracao_s: Number(duracao.toFixed(2)), credito_sugerido: credito(false), confianca, avisos: avisosBase }));

// ---- trecho para prova de vídeo ----
if (trecho) {
  const [ini, fim] = [trecho[0], Math.min(trecho[1], duracao)];
  if (ini >= duracao) falhar(`o trecho começa depois do fim do vídeo (${duracao.toFixed(1)} s)`);
  const arquivo = `videos/${nome}-trecho.mp4`;
  const r = roda("ffmpeg", ["-v", "error", "-y", "-ss", String(ini), "-i", video, "-t", String(fim - ini), "-an", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(pasta, arquivo)]);
  if (r.status !== 0) falhar(`ffmpeg não cortou o trecho: ${ultima(r.stderr)}`);
  const dados = {
    arquivo,
    video_origem: rel(video),
    ...deOnde,
    inicio_s: ini,
    fim_s: fim,
    duracao_s: Number((fim - ini).toFixed(2)),
    largura,
    altura,
    credito_sugerido: credito(false),
    confianca,
    pistas,
    avisos: [...avisosBase, ...(fim - ini > 60 ? [`trecho de ${Math.round(fim - ini)} s: o Instagram aceita até 60 s por vídeo do carrossel`] : [])],
  };
  await writeFile(join(pasta, "videos", `${nome}-trecho.json`), json(dados));
  console.log(json(dados).trim());
  process.exit(0);
}

// ---- quadros: tela parada (freezedetect) e cena (corte), no meio de cada uma ----
// vídeo de lançamento de app costuma trocar de tela com animação, sem corte seco: aí o que separa as telas é o
// trecho em que a imagem para (no "Introducing Claude Duet", 0 cortes e 12 telas paradas)
const det = roda("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-an", "-sn", "-vf", "scale=320:-2,freezedetect=n=0.003:d=0.6,select='gt(scene,0.3)',showinfo", "-f", "null", "-"]);
if (det.status !== 0) falhar(`ffmpeg não leu o vídeo: ${ultima(det.stderr)}`);
const cortes = [...det.stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > 0 && t < duracao);
const paradas = [];
for (const m of det.stderr.matchAll(/freeze_(start|end): ([\d.]+)/g)) {
  if (m[1] === "start") paradas.push([Number(m[2]), duracao]);
  else if (paradas.length) paradas.at(-1)[1] = Number(m[2]);
}
const limites = [0, ...cortes, duracao];
const cenas = [];
for (let i = 0; i + 1 < limites.length; i++) if (limites[i + 1] - limites[i] >= 1) cenas.push([limites[i], limites[i + 1]]); // menos de 1 s é transição
// telas paradas primeiro (as mais longas), depois cenas; um quadro a menos de 1 s de outro é repetido
const porTamanho = (l) => l.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).map(([a, b]) => (a + b) / 2);
const tempos = [];
for (const t of [...porTamanho(paradas), ...porTamanho(cenas)]) if (tempos.length < max && tempos.every((x) => Math.abs(x - t) >= 1)) tempos.push(t);
// sem tela parada nem corte (plano único em movimento): quadros espaçados, no máximo um a cada 2 s
if (tempos.length < 3) {
  const n = Math.max(1, Math.min(max, Math.floor(duracao / 2)));
  tempos.splice(0, tempos.length, ...Array.from({ length: n }, (_, i) => duracao * (0.02 + (0.96 * (i + 0.5)) / n)));
}
tempos.sort((a, b) => a - b);

const util = Math.floor(Math.min(largura, altura * 0.8)); // resolução útil da capa 4:5, como no qa_slides.mjs
const avisosTamanho = [
  ...(util < 1080 ? [`abaixo da resolução útil para capa: min(largura, altura × 0,8) = ${util} px, precisa de 1080`] : []),
  ...(largura < 976 ? [`abaixo da resolução útil para prova: largura ${largura} px, precisa de 976`] : []),
];
const quadros = [];
for (const [i, t] of tempos.entries()) {
  const nomeQ = `${nome}-q${String(i + 1).padStart(2, "0")}`;
  const r = roda("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-q:v", "2", join(pasta, "imagens", `${nomeQ}.jpg`)]);
  if (r.status !== 0 || !existsSync(join(pasta, "imagens", `${nomeQ}.jpg`))) continue;
  const dados = {
    arquivo: `imagens/${nomeQ}.jpg`,
    pagina: origem.pagina,
    url_imagem: null,
    video: rel(video),
    tempo_s: Number(t.toFixed(2)),
    veiculo: site || origem.canal,
    credito_sugerido: credito(true),
    confianca,
    pistas,
    largura,
    altura,
    tipo_estimado: await tipoEstimado(join(pasta, "imagens", `${nomeQ}.jpg`), { soFotoOuTela: true }),
    avisos: [...avisosBase, ...avisosTamanho],
  };
  await writeFile(join(pasta, "imagens", `${nomeQ}.json`), json(dados));
  quadros.push({ arquivo: dados.arquivo, tempo_s: dados.tempo_s });
}
if (!quadros.length) falhar("nenhum quadro saiu do vídeo");
console.log(
  json({ video: rel(video), origem: deOnde, largura, altura, duracao_s: Number(duracao.toFixed(2)), telas_paradas: paradas.length, cortes_de_cena: cortes.length, quadros, credito_sugerido: credito(true), confianca, avisos: [...avisosBase, ...avisosTamanho] }).trim()
);
