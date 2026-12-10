// Lê um tweet pelo endpoint público de embed do X (o mesmo que os embeds oficiais usam).
// Não precisa de login nem de API paga.
// Uso: node buscar_tweet.mjs <url-do-tweet> <pasta-de-saida>
// Grava <saida>/tweet.json e baixa as fotos em <saida>/imagens/tweet-foto-N.jpg, cada uma com um .json de
// origem (formato do buscar_imagem.mjs, com tipo_estimado). De cada vídeo (ou gif) do tweet e do
// citado, baixa o pôster em imagens/<tweet|citado>-video-N.<ext> e a variante mp4 de maior bitrate em
// videos/<tweet|citado>-video-N.mp4, cada um com um .json de origem e crédito sugerido. Vídeo e pôster só
// entram no carrossel se o autor é a conta oficial da empresa do anúncio (direitos.md).
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { tipoEstimado } from "./tipo_imagem.mjs";
import { LINGUA, prefixo as px } from "./lingua.mjs";

const [url, out] = process.argv.slice(2);
if (!url || !out) {
  console.error("uso: node buscar_tweet.mjs <url-do-tweet> <pasta-de-saida>");
  process.exit(2);
}
const id = url.match(/status(?:es)?\/(\d+)/)?.[1];
if (!id) {
  console.error("não achei o id do tweet na URL");
  process.exit(2);
}

// token exigido pelo endpoint de syndication (mesma conta que o widget do X faz)
const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
const r = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=${LINGUA}&token=${token}`);
if (!r.ok) {
  console.error(`syndication respondeu ${r.status}; tweet apagado, protegido ou com restrição de idade. Peça o print ao usuário.`);
  process.exit(3);
}
const t = await r.json();
if (!t.text && !t.full_text) {
  console.error("resposta sem texto (tombstone). Peça o print ao usuário.");
  process.exit(3);
}

const resumo = (x) => ({
  id: x.id_str,
  url: `https://x.com/${x.user?.screen_name}/status/${x.id_str}`,
  autor: x.user?.name,
  handle: x.user?.screen_name,
  verificado: Boolean(x.user?.is_blue_verified || x.user?.verified),
  avatar: x.user?.profile_image_url_https?.replace("_normal", "_400x400"),
  data: x.created_at,
  editado: Boolean(x.edit_control && x.edit_control.edit_tweet_ids?.length > 1),
  texto: x.text,
  fotos: (x.mediaDetails || []).filter((m) => m.type === "photo").map((m) => m.media_url_https),
  videos: (x.mediaDetails || []).filter((m) => m.type !== "photo").map((m) => m.media_url_https),
  links: (x.entities?.urls || []).map((u) => u.expanded_url),
});

const dados = { ...resumo(t), citado: t.quoted_tweet ? resumo(t.quoted_tweet) : null, em_resposta_a: t.in_reply_to_screen_name || null };

// tweet longo (note_tweet): o embed só entrega os primeiros ~280 caracteres.
// Completa o texto pelo fxtwitter (API pública, sem login); se falhar, avisa que está truncado.
if (t.note_tweet || (t.quoted_tweet && t.quoted_tweet.note_tweet)) {
  try {
    const fx = await (await fetch(`https://api.fxtwitter.com/${dados.handle}/status/${id}`)).json();
    if (fx.tweet?.text) dados.texto = fx.tweet.text;
    if (dados.citado && fx.tweet?.quote?.text) dados.citado.texto = fx.tweet.quote.text;
    dados.texto_completo_via = "fxtwitter";
  } catch {
    dados.texto_truncado = true;
  }
}
await mkdir(join(out, "imagens"), { recursive: true });
await writeFile(join(out, "tweet.json"), JSON.stringify(dados, null, 2));

const sharp = await import("sharp").then((m) => m.default).catch(() => null);
let n = 0;
for (const f of dados.fotos) {
  const img = await fetch(`${f}?name=large`);
  if (!img.ok) continue;
  const buf = Buffer.from(await img.arrayBuffer());
  const nome = `tweet-foto-${++n}`;
  await writeFile(join(out, "imagens", `${nome}.jpg`), buf);
  const medida = sharp ? await sharp(buf).metadata().catch(() => null) : null;
  await writeFile(
    join(out, "imagens", `${nome}.json`),
    JSON.stringify({ arquivo: `imagens/${nome}.jpg`, pagina: dados.url, url_imagem: f, veiculo: "X", credito_sugerido: `${px("Imagem:")} ${dados.autor}`, confianca: "media", pistas: [{ tipo: "tweet", texto: `foto do post de @${dados.handle}` }], largura: medida?.width ?? null, altura: medida?.height ?? null, tipo_estimado: await tipoEstimado(buf, { nome: f }), avisos: [`foto do post de @${dados.handle}: vale se é a conta oficial da empresa ou do autor da foto; de terceiro, confira o direito (direitos.md)`] }, null, 2) + "\n"
  );
}

// vídeos: o pôster vem no maior tamanho que o X serve (?name=orig; nem sempre o do vídeo, então mede o arquivo);
// o mp4, sem login, às vezes só vem até 640x360
const extensao = (b) => (b[0] === 0xff && b[1] === 0xd8 ? "jpg" : b.subarray(1, 4).toString("latin1") === "PNG" ? "png" : b.subarray(8, 12).toString("latin1") === "WEBP" ? "webp" : "jpg");
const json = (obj) => JSON.stringify(obj, null, 2) + "\n";
let v = 0;
for (const [prefixo, x] of [["tweet", t], ["citado", t.quoted_tweet]]) {
  let k = 0;
  for (const m of (x?.mediaDetails || []).filter((m) => m.type === "video" || m.type === "animated_gif")) {
    const nome = `${prefixo}-video-${++k}`;
    const autor = x.user?.name || x.user?.screen_name;
    const pagina = `https://x.com/${x.user?.screen_name}/status/${x.id_str}`;
    const regra = `vale só se @${x.user?.screen_name} é a conta oficial da empresa do anúncio; vídeo de terceiro continua proibido (direitos.md)`;
    let poster = null;
    try {
      const p = await fetch(`${m.media_url_https}?name=orig`);
      if (!p.ok) throw new Error(`respondeu ${p.status}`);
      const buf = Buffer.from(await p.arrayBuffer());
      poster = `imagens/${nome}.${extensao(buf)}`;
      await writeFile(join(out, poster), buf);
      const medida = sharp ? await sharp(buf).metadata().catch(() => null) : null;
      await writeFile(
        join(out, "imagens", `${nome}.json`),
        json({ arquivo: poster, pagina, url_imagem: m.media_url_https, veiculo: "X", credito_sugerido: `${px("Imagem:")} ${autor}`, confianca: "media", pistas: [{ tipo: "tweet", texto: `pôster do vídeo de @${x.user?.screen_name}` }], largura: medida?.width ?? null, altura: medida?.height ?? null, tipo_estimado: await tipoEstimado(buf, { nome: m.media_url_https }), avisos: [regra, ...(sharp ? [] : ["sharp não carregou: sem largura e altura"])] })
      );
    } catch (e) {
      console.error(`pôster do ${nome} não baixou (${e.message})`);
    }
    const mp4 = (m.video_info?.variants || []).filter((q) => q.content_type === "video/mp4").sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
    if (!mp4) continue;
    try {
      const resp = await fetch(mp4.url);
      if (!resp.ok) throw new Error(`respondeu ${resp.status}`);
      const arquivo = `videos/${nome}.mp4`;
      await mkdir(join(out, "videos"), { recursive: true });
      await pipeline(Readable.fromWeb(resp.body), createWriteStream(join(out, arquivo)));
      const [, l, a] = (mp4.url.match(/\/(\d+)x(\d+)\//) || []).map(Number);
      const duracao = m.video_info?.duration_millis ? m.video_info.duration_millis / 1000 : null;
      const avisos = [regra];
      if (l && l < 976) avisos.push(`mp4 em ${l}x${a}: sem login o X não entrega mais que isso; para quadro parado use o pôster (${poster || "não baixou"}) ou o vídeo oficial da empresa em 1080p (quadros_video.mjs)`);
      if (duracao > 60) avisos.push(`vídeo de ${Math.round(duracao)} s: para prova, corte um trecho (quadros_video.mjs --trecho)`);
      await writeFile(join(out, "videos", `${nome}.json`), json({ arquivo, pagina, url_video: mp4.url, poster, autor, handle: x.user?.screen_name, data: x.created_at, largura: l || null, altura: a || null, bitrate: mp4.bitrate ?? null, duracao_s: duracao, credito_sugerido: `${px("Vídeo:")} ${autor}`, confianca: "media", avisos }));
      v++;
    } catch (e) {
      console.error(`mp4 do ${nome} não baixou (${e.message})`);
    }
  }
}
console.log(`ok: @${dados.handle} · ${dados.data} · ${dados.texto.length} caracteres · ${n} foto(s) · ${v} vídeo(s)${dados.editado ? " · ATENÇÃO: tweet editado" : ""}`);
