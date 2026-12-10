---
name: editorial-carrossel
description: Instagram carousel maker. Turns a news item (an X/Twitter post URL, an article or blog URL, or pasted text) into a fact-checked editorial carousel saved as files in ./carousels/. Reads the source, confirms every fact in independent sources, proposes 5 angles with a format each (explained news, data dossier, thesis and method, curated list, themed zine) for the user to pick, writes dense copy with a triple hook, an application slide and a share or comment CTA, finds credited press, official or open-license images, captures tweets, page excerpts and official video as proof, renders 4:5 PNG/JPG slides, mp4 video slides and a 9:16 sequence video, runs automated QA and a phone-size review, and delivers slides, caption and image credits. Use whenever the user shares a news link, an X post or an article and asks for a carousel, an Instagram post, "turn this into a post", slides about a launch, or wants to adjust slides of a carousel already made, even without naming the skill. Never publishes.
compatibility: Needs Node 18+, Google Chrome (or CHROME_PATH), ffmpeg, ffprobe, yt-dlp, tesseract and network access (web search/fetch, image downloads).
---

# Editorial carousel

Takes one news item and delivers an Instagram carousel that **adds something**: its own angle,
context and fact-checking, in an editorial visual style. Output is files only. Nothing is posted.

- `<skill-dir>` = the folder that contains this SKILL.md. Every script path below is relative to it
  (`node <skill-dir>/scripts/render.mjs ...`); write the real path when you run the command.
- `<work>` = `./carousels/<YYYY-MM-DD>-<slug>/`, relative to the current working directory (today's
  date, a short kebab-case slug of the topic). Never write outside the working directory.
- The carousel is written in the language of `idioma` in `<skill-dir>/brand.json` (pt-BR and
  English are tested). If it is missing or the user asks for another language, ask the user.
- File names and JSON field names in `<work>` (`roteiro.json`, `fatos.md`, `tipo`, `prova`,
  `abertura`...) are in Portuguese because the scripts read them. Keep them exactly as written here.

## Why the carousel must add something

Since 30 Apr 2026, accounts that mostly post **non-original** photos and carousels drop out of
recommendations to non-followers (rolling 30-day window). Credit in the caption, borders or
watermarks do not count. What counts is **original text on the slide** with context, new information
or a point of view. In this skill's neutral voice (`references/copy.md`, "Voice"), what adds is
context, fact-checking, comparison and the implication for the reader, never an opinion line.
Reposting the tweet in new clothes is the fastest way to kill the page's reach. Every rule below
serves this. (Platform rules as of late 2026; re-check if Instagram changes ranking or policy.)

## First run: setup and brand

1. Dependencies: `node <skill-dir>/scripts/check_deps.mjs`. Exit 1 lists what is missing (Node 18+,
   `npm install` in `<skill-dir>/scripts`, Chrome or `CHROME_PATH`, ffmpeg, ffprobe, yt-dlp,
   tesseract) with install hints: fix it or tell the user before going on.
2. Brand: if `<skill-dir>/brand.json` does not exist, copy `assets/brand.exemplo.json` to it and
   ask the user for display name, Instagram handle, profile photo (copy to `<skill-dir>/avatar.jpg`),
   brand symbol (SVG, `<skill-dir>/symbol.svg`), colors and carousel language (`idioma`). The
   editorial visual reads `fontes_editorial` and the editorial colors from `brand.json` (fields in
   `references/design.md`); without `fontes_editorial`, `montar_slides.mjs` exits 2.

## Flow

```
source → read and check → score → 5 angles with format (STOP 1) → script → images
       → slides → render + QA → review (STOP 2) → deliver files
```

Two mandatory stops: **angle choice** and **review approval**. Between them, do not ask.

### 1. Read the source and check the facts

To adjust an existing carousel, go to step 8. A new one starts in a clean folder (a stale
`imagens/<name>.json` makes the QA read an old credit):

```bash
mkdir -p "<work>"
if [ -n "$(ls -A "<work>" | grep -vx _previous)" ]; then
  d="<work>/_previous/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$d"
  find "<work>" -mindepth 1 -maxdepth 1 ! -name _previous -exec mv {} "$d"/ \;
fi
```

Then read the source:
- **X/Twitter post URL**: `node <skill-dir>/scripts/buscar_tweet.mjs "<url>" "<work>"`. Writes
  `tweet.json` (text, author, handle, date, photos, quoted tweet) and downloads photos to `imagens/`
  and videos to `videos/`, through the official embed endpoint (no login, no scraping). **Exit 3** =
  deleted, protected or blocked tweet: ask the user for a screenshot or the text and go on with it.
  For a thread, run it for each tweet that matters. If `editado: true` or the tweet is under 30 min
  old, warn that the text may still change.
- **Article or blog URL**: read it with your web fetch tool. If the news is an X post embedded in
  the article, also run `buscar_tweet.mjs` on that post.
- **Pasted text**: use it, and find the original source with web search.

Then **check**: confirm every number and every name in at least 2 independent sources (web search)
and find the primary source (official blog, paper, changelog). Unchecked, the model invents launches
that do not exist. If it does not confirm, tell the user instead of going on. An official page that
blocks you (403) is not a confirmation: find another primary source (docs, changelog, help center)
or treat the data as unconfirmed and keep it off the slides.

Before writing, gather 5 to 10 **checked facts** beyond the source: what the product does in
practice, price and who has access, a concrete case, an independent number (third-party benchmark,
not only the announcer's), what competitors have. The editorial formats need one fact per slide,
and a carousel made only of the source fails the originality rule. Save to `<work>/fatos.md`:

```markdown
# Facts: <topic> (checked on YYYY-MM-DD)

## Facts
| # | Fact (with number, date, name) | Status | Sources (URL) | Read on |
|---|---|---|---|---|
| 1 | … | confirmado | <primary source URL>; <independent source URL> | YYYY-MM-DD |
| 2 | … | só na primária | <announcement URL> | YYYY-MM-DD |
| 3 | … | só em secundária | <outlet URL> (primary returned 403) | YYYY-MM-DD |
| 4 | … | inferido | from 1 and 3: <the math or reasoning> | n/a |

## Não confirmado
- <what you looked for and did not find, and where you looked>

## Páginas com imagem
| URL | O que tem |
|---|---|
| <URL> | <photo of the protagonist, product screen, chart; vídeo oficial, with duration> |
```

`buscar_imagens.mjs` (step 5) parses the "Páginas com imagem" table: keep that heading and the
`| URL | O que tem |` columns, one row per page. Write "oficial" in the second column for the
announcer's page when its address does not contain the company name, and "vídeo oficial" on the
row of the company's own video (YouTube, launch page).

The status (keep these labels: scripts and references use them) decides what may go on a slide or
in the caption:
- `confirmado` (primary + at least one independent): stated as fact;
- `só na primária` (primary only): "according to <company>";
- `só em secundária` (secondary only; primary silent or unreachable): "according to <outlet>";
- `inferido` (inferred) and anything under "Não confirmado": **never** stated as fact; if it is the
  point of the carousel, it goes in as a marked hypothesis ("the hypothesis is...").

The cover and the giant number of a `numero` slide have no room for "according to": only
`confirmado` facts, or a count the product itself shows on screen in an image of the carousel (the
cover or a slide's proof, e.g. a gallery header reading "All 144"). The attribution goes in the
subtitle, body or `fonte` of the slide that picks the number up. Availability by country only goes
in as `confirmado`. Every `fonte` in a slide footer must be in `fatos.md` with its URL: if not, read
the page before citing it.

### 2. Score the story

Score 1 to 10: surprise or counterintuitive (0–3), relevance to the audience in `brand.json`
`nicho`/`publico` (0–3), actionability (0–2), timeliness (0–2). An average story is 5–6; be honest.
Below 5, say it may not be worth a carousel and suggest another format (story, short note).

### 3. Angles and format (STOP 1)

Show the user, briefly:
- the **anchor fact** (the strongest number or fact, which opens slide 1);
- the score;
- **5 angles** on the same story, each with its slide 1 hook already written within the cover limit
  (`verificacao.capa` in `references/formatos/dom-digital.json`): revealing, comparative,
  uncomfortable question, trend, step by step (for a launch with several products, swap one for a
  comparative ranking);
- **each angle's format**, one of `noticia`, `dossie`, `tese`, `lista`, `zine` (when to use each:
  `references/copy.md`, "The 5 formats"), the slide count within the format's range
  (`formatos.<format>.slides` in the same file) and the CTA type.

Stop and wait for the user to choose, adjust or write their own angle (and change the format if they
want). Never ask for proof or opinion. If the user sends their own proof anyway, it goes in at
step 5.

An angle the user wrote without a format: pick by `estrutura.quando_usar` in the DNAs (summarized in
`copy.md`). The format's slide range beats any suggested count. A hook over the cover limit is
rewritten keeping the anchor (number, name, date), noted under `angulo` in `revisao.json`.

### 4. Script

Read, in this order:
1. `references/copy.md` (formats, density, cover, slide 2, application, CTA, caption, Anti-AI);
2. `references/formatos/dom-digital.json`: the limits the QA checks (words per slide type, cover,
   prefixes, slide range per format);
3. the format DNA (file named in `formatos.<format>.dna`, same folder): `estrutura.quando_usar`,
   `estrutura.sequencia[].tipo_roteiro`, then the top-level `regras`, `marca` and `nao_usar`;
   `dom-digital.json` wins over the DNA's `verificacao` (`references/formatos/LEIA.md`, "Precedence");
4. `references/design.md`: "Proof", "Script summary (`roteiro.json`)" and, for `zine`, "Zine".

Write `<work>/roteiro.json` (v2):

```json
{
  "visual": "editorial",
  "formato": "noticia",
  "data": "2026-10-23",
  "slides": [
    {"tipo": "capa", "texto": "At Anthropic, juniors are now ==9%== of technical hires", "imagem": "imagens/capa.jpg", "credito": "Photo: Name/Outlet", "foco": "50% 30%", "mostra": "pessoa"},
    {"tipo": "fato", "abertura": "On October 16, Anthropic opened its own data: ==the junior share of technical hires fell from 27% to 9%==.", "prova": {"tipo": "barras", "itens": [{"rotulo": "Early 2025", "valor": 27, "exibir": "27%"}, {"rotulo": "Today", "valor": 9, "exibir": "9%", "destaque": true}]}, "corpo": "…", "fonte": "Source: Anthropic, Oct 16, 2026"},
    {"tipo": "fato", "abertura": "… ==…== …", "prova": {"tipo": "print", "imagem": "print.png", "mostra": "the post says that …"}, "corpo": "…"},
    {"tipo": "fato", "abertura": "… ==…== …", "prova": {"tipo": "imagem", "imagem": "imagens/materia.jpg", "credito": "Photo: Name/Outlet", "ajuste": "cover", "foco": "50% 40%", "mostra": "the photo shows …"}, "corpo": "…"},
    {"tipo": "aplicacao", "abertura": "If you use AI at work, ==give a paid agent a multi-day task you can verify this week==", "corpo": "…", "prova": {"tipo": "imagem", "imagem": "imagens/product-screen.png", "ajuste": "contain", "credito": "Screenshot: <site>", "mostra": "the screen shows where to do it"}},
    {"tipo": "cta", "texto": "Send this to someone who ==still== thinks…", "apoio": "optional smaller line"}
  ],
  "legenda": "…"
}
```

Shortened example: a real carousel fills the format's slide range, one fact per slide. Credit and
source prefixes follow the carousel language ("Foto:"/"Fonte:", "Photo:"/"Source:"; see
`verificacao.prefixos`).

Types: `capa`, `fato`, `numero`, `tese`, `item`, `resumo`, `aplicacao`, `cta`. Proof types:
`imagem`, `print`, `video`, `funil`, `barras`, `comparativo`, `colagem`. Fields of each, and the
`zine` block: `references/design.md`.

- **Slide 2 is the second cover** (Instagram shows slides 1 and 2 to people who did not swipe): the
  strongest proof goes there, with self-explanatory text. Strongest, in order: product screen in use
  or photo of the protagonist, chart of the anchor fact, screenshot of the post that broke the news.
- **Middle proofs** follow step 5's order and limits: at most 2 text proofs (tweet screenshot or page
  capture), never on consecutive slides, never the same proof on two slides.
- **`aplicacao` is mandatory** and sits right before `cta`; `cta` is last; hard cap of 10 slides.
  The concrete action is its claim: in the opening, inside the highlight, right after the audience.
- **Dense**: each text slide within its type's word range (`verificacao.palavras_por_tipo`), with a
  concrete fact (date, number, name, place), proof, and a `fonte` on every data point. Comparable
  numbers become a chart.
- **One `==highlight==` per slide** where the type asks for it (`references/copy.md`, "Highlight by
  slide type"): opening of `fato` and `aplicacao`; body of `numero`; body of `tese`, on the sentence
  the proof supports (headline has none); the differentiator of `item`; none in `resumo`; 1 to 3
  words on the cover.
- **No `rotulo` and no em dash** on any slide. `item` title: "name · author".
- `credito` and `fonte` carry the prefix in the value ("Photo: Name/Outlet", "Source: OpenAI, Feb
  2026"). `"propria": true`, without credit, only for material the user made and sent (their
  screen, test, photo). A capture of a third-party page carries `"credito": "Screenshot: <site or
  author>"` even when you captured it. `fonte` goes on the slide, never inside `prova`
  (`prova.fonte` makes `montar_slides.mjs` exit 2).
- `fundo` only when needed: the generator alternates paper and ink and inserts the breather itself.
- **Tutorial/tool posts end in "Comment WORD"**, and the step by step stays out of slides and caption,
  in `<work>/dm.md`; news ends in a share CTA. Rules in `references/copy.md`.
- `**bold**`, `==highlight==` and `\n` work in any text field.

**Anti-AI pass.** Before building, check every slide text and the caption against "Anti-AI check" in
`references/copy.md` and fix by hand, with the rest of `copy.md` taking precedence:
- no opinion and no first person (`copy.md`, "Voice"), except on a slide carrying the user's own proof;
- keep the micro-hook at the end of each slide, even if it reads like a rhetorical setup;
- keep `==…==` and `**`; the thesis sentence and the `x`/`v` marks of a list do not change.

Then recount the word ranges and log each fix (slide, before, after, pattern) in `revisao.json`
(field described in `references/revisao.md`).

The **caption gets the same checking as the slides**: anything cut from a slide for lack of a source
cannot reappear in the caption as fact. Cite as a source only what you actually read.

### 5. Images and proof

Read `references/direitos.md` ("Press photos", "Free licenses: Wikimedia Commons and Openverse",
"Google Images only to find the source page") before using any third-party image. In short:
- Press photos are allowed **with mandatory credit** on the slide, but **never from agencies or paid
  stock** (Getty, Reuters, AP, AFP, Bloomberg, EFE, Shutterstock, Alamy, Folhapress, Estadão
  Conteúdo, Agência O Globo and similar, including "via Getty Images"). Unsplash and Pexels are out.
- Wikimedia Commons and Openverse are in, only CC0, PDM, CC BY and CC BY-SA, with author and license
  in the credit.
- Google Images only serves to find the page of origin; never use the thumbnail.
- The company's official launch video is allowed, as a still or a clip.

**Search with the cascade**, once for the cover and once per proof that is not a chart or a tweet
screenshot:

```bash
node <skill-dir>/scripts/buscar_imagens.mjs "<work>" --capa --empresa "<company>" --pessoa "<protagonist>"
node <skill-dir>/scripts/buscar_imagens.mjs "<work>" --prova "<what the image must prove>" --empresa "<company>" --termos "<query>"
```

No flag = `--capa` (both together: exit 2). `--pessoa` only when the story is about the person. It
reads `tweet.json` and the `fatos.md` table and goes down 7 steps: 1. tweet media already
downloaded; 2. official page (host contains the `--empresa` name, or "oficial" in the table); 3.
frames of the official video (ffmpeg, yt-dlp for URLs; needs `--empresa`); 4. other articles in the
table; 5. Wikimedia Commons and Openverse (allowed licenses only); 6. Google Images source lookup
(only with `--pessoa` or `--termos`; opens the page of origin; CAPTCHA = step skipped, not an
error); 7. typographic cover, always last. It stops at 3 good cover photos or 4 proof candidates of
976 px+; steps 1 and 2 always run; 8 min cap. Output: `imagens/cand-NN-<origin>.<ext>` + credit
`.json`, `imagens/candidatos.json` (state per step; credit, license, size, `tipo_estimado`, refusals
per candidate) and the contact sheet `imagens/folha-candidatos-N.jpg`. Each run deletes the previous
`cand-*`: copy a chosen candidate to its own name first (`imagens/capa.jpg` + `.json`). Exit 0 = a
usable candidate; 3 = only the typographic cover; 2 = usage error.

**View the contact sheet** before choosing, then the chosen file in full: `tipo_estimado` is only an
estimate.

**Cover.** Record what the photo shows in `capa.mostra` (`references/design.md`, "Cover"). Usable,
in order of preference: `pessoa` (protagonist or maker; only in a story about them),
`produto_em_uso` (device, hand or person using it, photo or video frame), `resultado_visual` (what
the product makes, little text), `lugar`. **Not usable:** `arte` (mascot, illustration, abstract),
`tela_texto` (chat, document, notification, README, text page) and `logo`, unless the logo is the
news (new brand, logo change) with `capa.logo_e_noticia: true`. The QA errors `capa_fraca` on those.
No usable candidate: typographic cover (omit `imagem`; QA warns `capa_sem_foto`). The lower half
must be plain or dark for the title; if not, change the horizontal `foco`, crop or swap. List
carousels: the strongest item's image (not the proof it has in the middle) or the typographic cover
with the anchor fact. A tweet screenshot never becomes the cover.

**Framing.** `foco` is the object-position; the face goes in the top third. A square or
wider-than-4:5 photo only has slack in width, so only the horizontal `foco` changes anything. To
raise the face, crop a strip off the top first (face in the middle: cut ~25% of the height; less if
it is already above the middle), with the skill's `sharp`:

```bash
(cd <skill-dir>/scripts && node -e 'const [i,o,x,y,w,h]=process.argv.slice(1); require("sharp")(i).extract({left:+x,top:+y,width:+w,height:+h}).toFile(o).then(m=>console.log(m.width+"x"+m.height))' \
  "<work-abs>/imagens/capa.jpg" "<work-abs>/imagens/capa-recorte.jpg" 0 260 1024 764)
```

(`<work-abs>` = absolute path of `<work>`, since the command runs inside `scripts/`.) Cropping also
zooms and lowers resolution: view the cover PNG (a cut-off head is too much) and check the
`resolucao` warning.

**Cover resolution:** target `min(width, height × 0.8)` ≥ 1080 px (ideal 2160); below it the QA
warns `resolucao`. First look for a bigger version and the other candidates (page `candidatos`
without `medida` were not downloaded: fetch one with `buscar_imagem.mjs` as `capa-2` and view it;
bigger may be a different picture). Nothing better: keep the biggest and justify in `revisao.json`,
saying where you looked. Typographic cover only if the photo is blurry in the cover PNG.

**Download from a URL you already have** (page or image; the cascade uses the same script):

```bash
node <skill-dir>/scripts/buscar_imagem.mjs "<page or image url>" "<work>" capa
node <skill-dir>/scripts/buscar_imagem.mjs "<official page url>" "<work>" capa --empresa "<company>"
```

The third argument is the file name without extension. On the announcer's own page or CDN, pass
`--empresa`: the suggested credit becomes "Image: <company>" with medium confidence; without it, the
site name with low confidence (QA warns `credito_baixa_confianca`). It saves the largest image to
`imagens/<name>.<ext>` plus `imagens/<name>.json` (`arquivo` = the path for the script,
`credito_sugerido`, `confianca`, size, `avisos` and, for pages, up to 8 `candidatos`). Exit 0 = ok;
3 = nothing found or download failed; 4 = agency, paid stock or disallowed license (pick another
photo); 2 = usage error. It reads only served HTML: for a JavaScript-only image, or another image of
the same page (chart, screenshot), run it on the image's direct URL with another name and take the
credit from the caption shown next to it.

**Check the credit on the page**: prefer the photographer; "Photo: <outlet>" only when the page
gives no clue. An agency or paid-stock name in the credit, caption or file name means another photo,
never another credit (QA error `credito_agencia_paga`). Announcer's own art: "Image: <company>";
republished by an outlet without credit: "Image: <company>/<outlet>", justified in `revisao.json`.
Then put each `arquivo` and checked `credito` into the script.

**Middle proof: order and limits.**
1. Preference: product screen in use (app capture, official video frame) or photo of the protagonist;
   then a chart with the slide's number; then a screenshot of the cited post or headline; last, a
   paragraph capture (article, help center). Product in use beats promotional art.
2. At most **2 text proofs** per carousel (tweet screenshot, or page capture whose proof is a
   paragraph), never on consecutive slides. In `lista` and `zine`, the tool capture is the item
   itself and does not count.
3. **Never the same proof on two slides**, cover included: same image, same post, same chart with the
   same numbers. Someone already shown in a screenshot appears elsewhere as a quote in the body, with
   who said it.
4. `imagem` proofs 976 px wide or more; below that, once upscaling passes 1.2× (without
   `png/medidas.json`, below 814 px), the QA warns `resolucao` and the cover rule applies.
5. **Proof that proves** (`references/design.md`, "Proof"): for every image, video, screenshot or
   collage proof, write in `prova.mostra` what the reader **sees** that confirms the slide's sentence
   ("the screenshot shows 257.4k stars and MIT"). Test: cover the slide text; if the image alone does
   not show what `mostra` says, swap it. Not proof: logo or site art, mascot, a portrait when the text
   is not about what the person said or did, stock photo or generic render, the cover image again, a
   screen where the cited thing does not appear. QA warns `prova_mostra` and `prova_decorativa`.
6. **Text proof readable on a phone** (tweet screenshot, `capturar_pagina.mjs` capture, or any proof
   you mark `"de_texto": true`). On the 1080 canvas (× 0.361 = a 390 px phone): text 30 px or more
   (target 32–37.5; under 26 is an error), at most 40 visible words (over 80 is an error), and no line
   or sentence cut at the edge. Prove with **the excerpt**, never the page: 1 to 3 sentences, with
   the proving sentence highlighted; whole pages, spec sheets, READMEs and long terminals do not go
   in. Proof text in a language other than the carousel's: prefer a version of the page in the
   carousel language; otherwise an excerpt of at most 25 words, and the body says in the carousel
   language what it proves (QA warning `prova_idioma`). A video frame with tiny text is not a text
   proof: use it for what it shows and put the text in the body. Full table and QA ids:
   `references/design.md`, "Text proof".

**Page capture** (product screen, help center, article):

```bash
node <skill-dir>/scripts/capturar_pagina.mjs "<url>" "<work>/imagens/captura-1.png" --frase "<exact sentence that proves>"
node <skill-dir>/scripts/capturar_pagina.mjs "<url>" "<work>/imagens/captura-1.png" --texto "<text inside the block>"
```

`--frase` (text proofs): finds the block, highlights the sentence and keeps only whole sentences
around it (at most one more each side, 40 words, 25 for a foreign-language source); never cuts a
sentence. `--texto` (or `--seletor "<css>"`): the whole block (list item, table, card, product
screen). `--tema escuro` for dark theme; `--largura N` (280–1600) fixes the viewport, otherwise it
is chosen so the text lands at ~32 px on the slide. Exit 3 = text not found or page did not open.
The `.json` beside it records the credit, `letra_no_slide_px` (warns outside 23–37), words, language
and `cortada`. Copy the excerpt exactly as on the page. QA remedies: `hierarquia_prova` (type too
big) → larger `--largura` or `"largura_max"`; `prova_texto_letra` / `prova_ilegivel` (too small) →
smaller `--largura` or a shorter `--frase`; too many words or `prova_idioma` → shorter excerpt;
`prova_cortada` → recapture with `--frase`. Never add paragraphs to fill the box. A desktop page
screenshot only goes in cropped to 1–3 blocks. Third-party captures go in as `imagem` with
`"ajuste": "contain"` and `"credito": "Screenshot: <site>"`.

**Quoted tweet from someone else**: a real screenshot through the official embed (handle, date and X
logo, as X's terms require):

```bash
node <skill-dir>/scripts/print_tweet.mjs "<url>" "<work>/print.png" dark
```

In the script: `"prova": {"tipo": "print", "imagem": "print.png"}`, only when the tweet is the
proof, always with your own commentary on the slide. **View the PNG**: long posts get truncated at
"Show more" (the script warns); a truncated post missing the proving sentence does not serve. The
text-proof rule applies (`print.json`). Width caps at 750 px (QA: `print_pequeno` too narrow,
`hierarquia_prova` when a `largura_max` over 750 widens it). 4th argument `sem-midia` hides media
and link cards that are not the point. A quote tweet keeps the quoted post, which makes it tall and
narrow: screenshot the quoted one (`citado.url` in `tweet.json`) if it is the proof, or quote the
sentence in the body and use another proof. Tweet with 2+ photos where a photo is the proof: the
file from `imagens/` as `imagem`, `"ajuste": "contain"`, credit "Image: @handle on X".

#### Official company video

From the announcer's tweet, official page or official channel; never third-party video
(`references/direitos.md`, "Official launch video"). A still goes in as `imagem`, credit "Image:
<company>"; a clip as a `video` proof when the motion is the point, credit "Video: <company>".
`buscar_tweet.mjs` already saves each video's poster (`imagens/<tweet|citado>-video-N.<ext>`) and
mp4 (`videos/<tweet|citado>-video-N.mp4`), valid only if that tweet's author is the company's
official account; fix the suggested credit from the account name to the company name. Frames and
clips:

```bash
node <skill-dir>/scripts/quadros_video.mjs "<official video url or <work>/videos/tweet-video-1.mp4>" "<work>" lancamento --empresa "<company>"
node <skill-dir>/scripts/quadros_video.mjs "<work>/<the 'video' field printed by the first run>" "<work>" lancamento --empresa "<company>" --trecho 0:24-0:30
```

The first saves up to 12 frames (`--max N`) in `imagens/lancamento-qNN.jpg` with credit `.json`s:
view and choose. A URL is downloaded to `videos/` (often `.webm`): pass the printed `video` path to
the second run, which cuts a silent `videos/lancamento-trecho.mp4`. The slide plays the whole file:
cut 4 to 10 s. Prefer the official channel or page over X (often 360p/720p). In the script:
`"prova": {"tipo": "video", "video": "videos/lancamento-trecho.mp4", "poster_em": 1, "ajuste":
"cover", "foco": "50% 50%", "credito": "Video: <company>"}`. A 16:9 video in a `fato` uses
`"ajuste": "cover"` and a horizontal `foco` picked from the poster; `contain` shows it whole at ~41%
of slide height. Without `ffmpeg` there are no frames and no `video` proofs: use the poster
`buscar_tweet.mjs` downloaded, as an image.

**Your own screen recording** of the product page or app (Chrome screencast, visible cursor, narrow
window at 2× scale) is a third-party screen and carries credit: run the same script with `--gravacao
"<site or url>"` (local files only) on both the frames and the `--trecho` run. A local file with no
`--gravacao`, no `--empresa` and no `.json` beside it gets no suggested credit.

**The user's own proof**: never requested. If the user sends one (screenshot, capture, recording),
it goes in with `"propria": true`, without credit, and only that slide may use first person.

Never: third-party video that is not the announcing company's, a generic SVG or emoji in place of a
logo, text inside AI-generated images, AI imitating a real person. Photos of a person only in a
story about them, never on the CTA slide.

### 6. Slides and render

```bash
node <skill-dir>/scripts/montar_slides.mjs "<work>"
node <skill-dir>/scripts/render.mjs "<work>" 01     # check the cover first
node <skill-dir>/scripts/render.mjs "<work>"        # then the whole set; QA runs at the end
```

`montar_slides.mjs` exits 2 on an invalid script (unknown type, no `formato`, `brand.json` without
`fontes_editorial`, `fonte` inside `prova`, missing image): read the message and fix. It also writes
`legenda.txt` from `legenda`. Slides are designed at 1080×1350 (4:5) and exported at 2× (2160×2700):
`png/` is the master, `jpg/` is for posting. Video slides also produce `mp4/slide-NN.mp4`, and
`mp4/sequencia.mp4` is the whole carousel as a 9:16 video (for TikTok, which does not mix photo and
video in one post). The visual: photo cover, handle only on the cover, alternating backgrounds, n/N
progress bar on every slide, no label above the text (`references/design.md`). Render warnings:
- element outside the safe area, or cover title over 4 lines: shorten the slide text (do not shrink
  the font);
- proof below its type's floor (`verificacao.prova_altura_por_tipo`: 55–62% in `fato` and `aplicacao`,
  45–55% in `numero` and `tese`, 40% elsewhere and for proofs already at max width): with "too much
  text on the slide", cut text; with "the rest of the box stays empty", cutting text only grows the
  box: use a taller, cropped or `cover` image, more chart items (same series only) or another proof.
  Not in `qa.json`: fix or justify in `revisao.json` under `render.avisos` (`references/revisao.md`).

### 7. QA

The render runs `qa_slides.mjs` at the end and writes `<work>/qa.json` (the log ends with "QA: N
errors, M warnings"). If `qa.json` is missing or older than the render, run `node
<skill-dir>/scripts/qa_slides.mjs "<work>"`. Exit 1 = the QA could not read the script (unreadable,
no `slides`, unknown format) and deleted the old `qa.json`: fix what the message says and rerun. A
filtered render also writes `qa.json`, but other slides' PNGs may be stale: before showing the user,
run the full render and read its `qa.json`. Every **error** is fixed before showing; every
**warning** is fixed or justified in `revisao.json`.

The QA also runs the `impeccable` detector through `npx` (needs network; if it cannot run, the QA
says so and goes on) and OCRs proof text with `tesseract` when the render could not measure it. Rule
meanings and fixes: `references/revisao.md`, "1. The `qa.json`". To fix: edit `roteiro.json`, rerun
`montar_slides.mjs` and `render.mjs`, read the new `qa.json`.

### 8. Review (STOP 2)

Follow `references/revisao.md`. Build the phone sheet with `node <skill-dir>/scripts/folha.mjs
"<work>"` and view the sheet, the blurred sheet and every PNG. Log under `defeitos` everything that
fails a question of the rubric: an open defect caps that criterion at 5 and must be fixed before
showing. Score each criterion 1 to 10 (cover hook weighted 1.5, density, proof, proof variety,
hierarchy, rhythm, one highlight, micro-hook, application, `reader_would_stop` and the rest; in
`tese`, also the thesis sentence), run the impeccable checklist (section 3) and save `revisao.json`.
A hook scored 3 or less: rewrite before showing. Show the user only with 0 errors in `qa.json`,
every warning (QA and render proof warnings) fixed or justified, no open defect, average 7 or more
and no score below 4.

Show the slides and the caption and ask **which slides need changes**. Fix only those: edit
`roteiro.json`, rerun `montar_slides.mjs` and `render.mjs "<work>" 03,05`. **Changed the slide
count, order or any background: full render, no filter** (background and n/N come from position).
The 9:16 sequence does not need a full render: a filtered render rebuilds `mp4/sequencia.mp4` (and
deletes it if no video is left). Before showing again: full render and its `qa.json`. Do not rewrite
slides the user did not point at unless the direction changes. Before each round, copy `png/` and
`jpg/` to `v1/`, `v2/`... so you can go back. If the user asks for a change meant to stick ("never
use X", "color Y"), offer to save it in `brand.json` or in this skill.

### 9. Deliver

When the user approves, write `<work>/credits.md`: one line per slide with an image or video, with
the credit as printed and the source page URL (from each image `.json` and `fatos.md`), plus the
primary sources cited in the caption. Then report the folder and its contents:
- `jpg/slide-NN.jpg` (to post) and `png/` (2160×2700 masters);
- `mp4/slide-NN.mp4` for video slides (post the mp4 in place of that slide's image) and
  `mp4/sequencia.mp4` (9:16, for TikTok or Reels), when there is video;
- `legenda.txt` (caption), `dm.md` (when the CTA is "Comment WORD"), `credits.md`;
- `qa.json`, `revisao.json` and the phone review sheet in `folha/`.

Tip for the user: at 24 h and 48–72 h check sends, saves, swipe-through (under 50% = weak hook).

## Limits

- **Never publishes.** Output is files in `<work>`. **No X scraping**: input is what the user gives.
- **No hashtags and no music.**
- A story that does not confirm does not become a carousel.
- Third-party images only with credit on the slide (`references/direitos.md`).
- Slide count follows the story within the format's range; hard cap of 10.
