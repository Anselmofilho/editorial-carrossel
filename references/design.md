# Design and render

## The editorial look

Every carousel is editorial and never looks like a tweet: a cover with a photo of the protagonist,
middle slides with opening line + proof + body, alternating backgrounds, and a progress bar on
every slide. From slide 2 onward there is no avatar, name, @ or series name, and no slide carries a
label or kicker above the title or the opening line. The @ appears only on the cover. No X logo, X
buttons or engagement numbers in the slide design: the carousel is not an X post and must not
pretend to be one. This does not apply to the tweet screenshot (`print_tweet.mjs`), which shows the
X logo because X's display terms require it.

Files: `assets/slide.css` (the system) and `scripts/montar_slides.mjs` (the generator). A script
without `"visual": "editorial"` is rejected: `montar_slides.mjs` exits with code 2.

The values below are the ones `slide.css` applies. `dom-digital.json` repeats tokens, sizes and
margins for reference only: if anything differs, `brand.json` and `slide.css` win.

## Canvas, margins and footer

- Designed at 1080×1350 (4:5), exported at 2x (2160×2700).
- Side margins 52 px, top 64 px, bottom 72 px. The bottom 72 px belong to the progress bar only.
- The footer (credit and source) ends at y = 1278. The bar sits at y = 1306–1310, with n/N on the
  same line, on the right.
- Usable width 976 px: at the 32 px body size that is about 60 characters per line. Lines of 45 to
  75 characters.
- The profile grid shows only the central square of the 4:5 slide: whatever matters on the cover
  stays in the vertical middle.

## Fonts

- **Title**: **Anton** (`anton.ttf`, family `"Anton"`, OFL in `OFL-anton.txt`), single weight:
  cover title, headline, zine sticker, number and chart values. **Uppercase only in the cover title,
  the headline and the sticker.** The number and chart values keep the spelling from the script
  (`"~6 bi"` stays lowercase).
- **Text**: **Archivo** (`archivo.woff2`, OFL 1.1 in `OFL-archivo.txt`), variable on the wght axis
  from 100 to 900. A single `@font-face` with `font-weight: 100 900` (the file's default instance is
  SemiBold; without the range Chrome locks at 600). Weights: 400 for body, list and lesson; 500 for
  the opening line, subtitle, n/N and @handle.
- Archivo **has no ✓ or ✕**: list marks (`x`, `v`, `seta`) are inline SVG, never glyphs. They are
  a slanted highlighter stroke with no ✓/✕ boxes: `v` = stroke in the background's highlight colors
  (lime with the check in tinta on papel and tinta; tinta with the check in papel on respiro and
  lime); `x` = faded stroke with the cross in the text color; `seta` = a bare arrow.
- **Switching to Schibsted Grotesk** (OFL, wght axis 400 to 900, also without ✓ and ✕): download the
  woff2 from the Google Fonts CSS2 API (family Schibsted Grotesk, with the glyph subset for your
  language and a Chrome User-Agent so it returns woff2) and the license from
  `https://raw.githubusercontent.com/google/fonts/main/ofl/schibstedgrotesk/OFL.txt`, save them as
  `SKILL_DIR/schibsted-grotesk.woff2` and `SKILL_DIR/OFL-schibsted-grotesk.txt`, and change one line
  of `brand.json`, the body entry in `fontes_editorial`:
  `"corpo": {"familia": "Schibsted Grotesk", "arquivo": "schibsted-grotesk.woff2", "pesos": "400 900"}`.

## Sizes (px on the 1080 canvas)

| Role | Size | Line height | Font |
|---|---|---|---|
| Cover title | 104 (up to 4 lines) | 1.25 | Anton uppercase |
| Headline (`tese`, `cta`) | 88 | 1.25 | Anton uppercase |
| Number (`numero`) | 230 | 0.9 | Anton |
| Subtitle (`numero`) | 46 | 1.1 | Archivo 500 |
| Opening line | 42 | 1.24 | Archivo 500 |
| Body, list, lesson | 32 | 1.36 | Archivo 400 |
| Chart labels | 30–34 | 1.15 | Archivo |
| Chart values | 56–160 | 0.9–1 | Anton |
| Credit and source | 22 | 1.3 | Archivo, secondary color |
| Bar n/N | 22 | 1 | Archivo 500 |
| @handle on the cover | 26 | 1 | Archivo 500 |

Nothing below 22 px. Opening line and body are never the same size (ratio close to 1.3). If the
text does not fit, **shorten the text**, not the font.

**Why 1.25 for the uppercase title font**: in Anton the capital is about 0.85 em tall, accents rise
about 0.24 em above it and the cedilla drops about 0.30 em. Below 1.15 the cedilla of one line hits the
capitals of the next, and an accent (Á, Ã, É, Ó) hits the baseline of the line above; 1.25 leaves a
margin. The zine sticker still uses 1.05 (not re-checked with Anton). For
the same reason, the highlight band on the title font extends below the baseline to cover the
cedilla (without it, on the tinta background, "DIFERENÇA" would read "DIFERENCA") and sits behind
the text of neighboring lines. One accepted limit remains: on the tinta background, the tip of the
cedilla inside the highlight disappears, but the hook shows.

## Backgrounds

Fixed classes on `<body>`: `fundo-foto` (cover with photo), `fundo-papel`, `fundo-tinta`,
`fundo-respiro`, `fundo-lime`, `fundo-zine`. Cover without a photo: `fundo-tinta capa-tipografica`.
The background color lives on `.slide` (`render.mjs` reads the pad color of the 9:16 sequence from
there).

The script can set `fundo` (`"papel"`, `"tinta"`, `"respiro"` or `"lime"`) on a slide, and it
applies to that slide only. Otherwise the generator decides. For `noticia`, `dossie` and `tese`,
with N slides:

1. Slide 1 = cover (`fundo-foto`, or `fundo-tinta capa-tipografica`).
2. Slides 2 to N−1 (including `aplicacao`) alternate by slide number: **even = papel, odd = tinta**.
3. Slide N (`cta`) = tinta.
4. Breathing slide (respiro): replaces the papel slide (even number) closest to 0.6 × N, with
   `3 ≤ r ≤ N−2` (never slide 2, which is the second cover, nor `aplicacao`, nor `cta`). On a tinta
   slide it would produce papel, sage, papel: three light slides in a row. A short carousel with no
   free papel slide falls back to `round(0.6 × N)`.
5. If any slide in the script already has `fundo` `respiro` or `lime`, the generator does not add
   the automatic breathing slide. An explicit respiro or lime on a tinta slide (odd number) flips the
   alternation from the next slide on.

| N | Backgrounds, slide 1 to N |
|---|---|
| 6 | photo, papel, tinta, respiro, tinta, tinta |
| 7 | photo, papel, tinta, respiro, tinta, papel, tinta |
| 8 | photo, papel, tinta, respiro, tinta, papel, tinta, tinta |
| 9 | photo, papel, tinta, papel, tinta, respiro, tinta, papel, tinta |
| 10 | photo, papel, tinta, papel, tinta, respiro, tinta, papel, tinta, tinta |

Format `lista`: cover with photo, every `item` on tinta (gallery), `resumo` on respiro,
`aplicacao` on papel, `cta` on tinta. Format `zine`: `fundo-zine` on every slide, cover included.

For the QA, a "breathing slide" is one with `fundo-respiro` or `fundo-lime`: it expects 1 (0 in the
zine). Background checks ignore the cover and do not run on the zine.

**Background depends on position.** Removing, adding or moving a slide changes the background of
the following slides and the n/N of all of them: after that, do a full render, with no filter.

## Text, highlight and bar colors

Tokens: tinta `#30332c`, papel `#f8f9f0`, sage `#b0cc87`, oliva `#5b664b`, lime `#b4ff42`.

| Background | Text | Secondary (credit, source, n/N) | Highlight `==x==` | Bar: track / fill |
|---|---|---|---|---|
| papel | tinta | oliva `#5b664b` | lime band, tinta text | tinta 15% / tinta |
| tinta | papel | sage `#b0cc87` | lime band, tinta text | papel 18% / lime |
| respiro (sage) | tinta | tinta 85% | tinta band, papel text | tinta 20% / tinta |
| lime | tinta | tinta 85% | tinta band, papel text | tinta 20% / tinta |
| photo (cover) | papel | papel (credit in a tinta 60% pill) | **lime text**, no band | white 25% / lime |
| zine | `zine.tinta` | `zine.tinta` | `zine.destaque` band, `zine.tinta` text | `zine.tinta` 20% / `zine.tinta` |

One highlight per middle slide (8 to 15 words), where the slide type asks for it: in the opening
line of `fato` and `aplicacao`, in the body of `numero` and `tese` (the headline gets none), in the
differentiator of `item`, none in `resumo` (`copy.md`, "Highlight by slide type"); on the cover, 1
to 3 words. `**bold**` and `\n` also work in text.

## Progress bar

On **every** slide, cover included: a 4 px track from the left margin to 70 px before the right
margin, a fill proportional to n/N, and the `n/N` label on the right, on the same line. There is no
"swipe →" arrow anymore.

## Cover (`tipo: "capa"`)

- Photo bleeding on all 4 sides (`imagem`), with `foco` as object-position (default `"50% 30%"`:
  face in the top third). A square photo, or one wider than 4:5, only has slack in width: then only
  the horizontal value of `foco` changes the crop (to move the face up, crop the photo first, step 5
  of `SKILL.md`). An app screen or a capture with text only works as a cover if its bottom half is
  plain or dark: the screen's text shows between the title lines.
- Tinta gradient on top: transparent down to 35% of the height, 60% at 47%, 94% already at 59% and
  96% at the bottom (so a light app screen or capture does not show between the title lines).
- Photo credit (22 px, in a tinta 60% pill) in the top-right corner.
- At the foot, the signature: brand symbol (`brand.simbolo`, 44 px) + `@handle` (26 px, papel), on
  the left. This is the only place the @ appears. No avatar pill above the title.
- Title in Anton 104 px, papel, left-aligned, up to 4 lines. Beyond that, the render warns.
- **What the photo shows** (`capa.mostra`, required on a cover with an image; without it the QA
  warns `capa_mostra`). In testing, the cover was the weakest-scoring slide: portrait covers scored
  7 to 8 on attention; logo, art and text screens, 6 to 6.5.

  | `mostra` | What it is | Usable? |
  |---|---|---|
  | `pessoa` | the protagonist or the maker (only in news about the person, `direitos.md`) | yes, 1st choice |
  | `produto_em_uso` | the device, the hand or the person using it, in a photo or video frame | yes, 2nd |
  | `resultado_visual` | what the product produces (image, video, gallery of animations), with little text | yes, 3rd |
  | `lugar` | the place of the news | yes, 4th |
  | `logo` | company logo | only when the logo is the news (new brand, logo change), with `"logo_e_noticia": true` |
  | `arte` | mascot, illustration, abstract | no |
  | `tela_texto` | chat, document, notification, README, text page | no |

  The QA gives an **error** `capa_fraca` for `arte`, `tela_texto` and `logo` without
  `logo_e_noticia`, and warns `capa_mostra` when `mostra` says `pessoa`, `produto_em_uso` or `lugar`
  and the image's `.json` estimates `tipo_estimado: "arte"` (check it: the file looks like art).
  Choose from the `buscar_imagens.mjs` contact sheet (step 5 of `SKILL.md`), in this order; with no
  usable candidate, use a typographic cover.
- **Typographic cover** (`fundo-tinta capa-tipografica`): when the step 5 search found no usable
  photo, the script omits `imagem` and the cover comes out with the title in Anton and the signature
  at the foot, with no photo and no gradient. The QA warns (`capa_sem_foto`). A tweet screenshot
  never becomes a cover.
- Photo resolution: the target is `min(width, height × 0.8)` of 1080 px or more (ideally 2160).
  Below that the QA warns `resolucao`; what to do is in step 5 of `SKILL.md`.

## Proof

Each middle slide has a `prova` that fills the space left between the texts, across the full
usable width, with 6 px corners. The order depends on the type: in `fato` and `aplicacao`, opening
line, proof and body; in `numero`, number, subtitle, body and the proof below; in `tese`, headline,
body, list and the proof below; in `item`, title, proof and lesson; in `resumo`, title, items and
the (optional) proof below. The height target is also per type (`verificacao.prova_altura_por_tipo`:
55 to 62% in `fato` and `aplicacao`, 45 to 55% in `numero` and `tese`). The HTML marks
`.prova[data-tipo]`.

| `prova.tipo` | Fields |
|---|---|
| `imagem` | `imagem`, `credito`, `ajuste` (`"cover"`, default, or `"contain"`), `foco`, `propria`, `mostra`, `de_texto`, `largura_max`, `grifo` |
| `print` | `imagem` (tweet screenshot from `print_tweet.mjs`); `ajuste` defaults to `"contain"`; no credit needed; `mostra`, `largura_max`. A long post is truncated at "Show more" (the script warns and writes `truncado` to the `.json`): open the PNG and check that the sentence that proves the point is in it |
| `video` | `video`, `poster_em`, `credito`, `ajuste` (`"contain"`, the default: the whole video, in its own aspect ratio; `"cover"`: fills the box like a photo, and the render crops the video with the same `foco`), `foco` (with `"cover"`; in `fato`, a 16:9 video only has slack in width, and only the horizontal value changes the crop), `propria` (a recording the user supplied), `mostra`, `de_texto`. The HTML keeps `.foto.video[data-video] > img`. A 16:9 video in `contain` takes ~41% of the height and does not reach the `fato` target: use `"cover"`. The QA measures the lettering in 3 frames of the clip (start, middle and end), and the fix for large lettering is to change the clip, not the poster (`poster_em`). Only the company's official video or the user's own recording, never a third-party video that is not the company's (`direitos.md`) |
| `funil` | `titulo` (optional), `degraus: [{valor, texto}]` (3 to 5, short `valor` like "~6 bi", `texto` of 2 to 4 words), `destaque` (index of the target step, from 0; without it, the last one), `escala` (optional: `"linear"`, the default, with steps from 100 to 60% aligned left; or `"abrupta"`, each step 55% of the previous one, centered with the text below, so the gap between steps shows) |
| `barras` | `titulo` (optional), `itens: [{rotulo, valor, exibir, destaque}]` (2 to 4 quantities in the same unit and from the same series; `valor` is the raw number, `exibir` is what is shown) |
| `comparativo` | `titulo` (optional), `colunas: [{titulo, valor, texto, vence}]` (A × B; the column with `vence` gets a 4 px outline, tinta on papel and respiro and lime on tinta, with no color block: area lime stays in the highlight only; the others keep only the border). Short `valor` (a number or 1 to 2 words, up to ~8 characters): the longest value sets the value size in every column, so a long value shrinks the other column's strong number; a word value ("stable", "US only") renders at 60% of a numeric one. The explanation goes in `texto` |
| `colagem` | zine only: `imagens: [{imagem, credito, foco, ajuste}]`, 2 to 4, each with `credito` or `propria`; a screenshot takes `"ajuste": "contain"` (see "Zine") |

- `prova.titulo` is the chart title: it appears above the bars, the funnel or the columns and counts
  toward the slide's word limit. Only the three charts draw `titulo`. Do not put `titulo` on an
  image, print, video or collage proof: it does not appear and does not count (the `palavras_miolo`
  warning lists the field under "not shown").
- **Which proof, and how many** (full rules in step 5 of `SKILL.md` and in `copy.md`): the product
  screen in use or a photo of the protagonist first, then a chart, then the post screenshot, and a
  paragraph capture last; at most 2 text proofs per carousel, never on consecutive slides; never the
  same proof on two slides, cover included.
- A photo uses `"cover"` with `foco`. Captures and prints use `"contain"`: a capture used as
  `imagem` takes `"ajuste": "contain"` written out.
- **Text inside the proof:** the lettering that carries the fact sits between the credit size
  (22 px) and the opening-line size (42 px), close to the body (32 px). Smaller disappears on a
  phone; as large as the opening line, it competes with it. Text proofs follow the "Text proof"
  scale just below (`verificacao.prova_texto`); for other proofs the QA measures by OCR
  (`verificacao.prova_letra` in `dom-digital.json`). Also check on the phone contact sheet
  (`references/revisao.md`).
- `largura_max` (optional, on `imagem` or `print` in contain): a cap on the displayed width, in px
  on the 1080 canvas (200 to 976). It keeps a crop of a few lines from ending up with lettering
  larger than the opening line. The tweet screenshot already has a 750 px cap: the post's lettering
  on the slide is 20 × width ÷ 400, and 20 × 750 ÷ 400 = 37.5 px, above the body (32) and below 90%
  of the opening line (37.8), the `hierarquia_prova` limit. A `largura_max` above 750 on a print
  exceeds that limit.
- `grifo` (optional, only on `imagem` with `"ajuste": "contain"`, outside the zine; never on the
  tweet screenshot): lime bands in multiply over the sentence that proves the point,
  `[{"x", "y", "w", "h"}]` in px of the image file. `capturar_pagina.mjs --frase` already
  highlights at capture time: use `grifo` on captures that did not come from it (for example, a
  proof the user supplied).
- **`mostra`** (on `imagem`, `video`, `print` and `colagem`; never on charts): one sentence saying
  what the reader **sees** in the image that confirms the slide's sentence ("the screenshot shows
  257.4k stars and MIT", "the frame shows Duet with the app closed"). Test: cover the slide's text;
  if the image alone does not show what `mostra` says, replace it. **Not proof:** the site's logo or
  art, a mascot, a portrait when the text is not about what the person said or did, a stock photo or
  generic render (rack, mockup), the same image as the cover, a screen where the thing mentioned does
  not appear. The QA warns `prova_mostra` (proof without `mostra`) and `prova_decorativa` (`imagem`
  proof whose `.json` estimates `tipo_estimado: "arte"`).
- **Text proof** = a tweet `print`, an `imagem` with a capture `.json` (`capturar_pagina.mjs`), or a
  proof with `"de_texto": true` (you mark the video frame or image whose point is the text). It
  follows the phone scale (1080 canvas; × 0.361 = a 390 px phone), the same in every format:

  | Measure | ok | warning | error | QA id |
  |---|---|---|---|---|
  | lettering of the proving text | ≥ 30 px (target 32 to 37.5) | 26 to 29.9 | < 26 (≤ 9.4 px on the phone) | `prova_texto_letra` |
  | visible words inside the proof | ≤ 40 | 41 to 80 | > 80 | `prova_texto_palavras` |
  | proof language differs from the carousel language | ≤ 25 visible words | > 25 | — | `prova_idioma` |
  | sentence or line cut at the edge | no | — | yes | `prova_cortada` |

  The hierarchy cap still applies (lettering below 90% of the opening line, 37.8 px:
  `hierarquia_prova`). In testing, what separated legible from illegible was lettering of 30 px or
  more **and** few words: above ~90 words, not even 31 px lettering helped. Rules to get there:
  1. prove with **the excerpt**, never with the page: 1 to 3 sentences, with the proving sentence
     highlighted (`capturar_pagina.mjs --frase`). Whole pages, spec sheets, READMEs, whole help
     centers and terminals with dozens of lines do not go in;
  2. source in a language other than the carousel's: prefer the page's version in the carousel
     language (help center, localized blog, a local article that quotes it); without one, crop to at
     most 25 words and let the body say, in the carousel language, what the sentence proves;
  3. never cut mid-sentence: the crop runs from the start of one sentence to the end of another; if
     the block does not fit the box, crop less text, not the edge;
  4. a video frame with tiny text is not a text proof: use the frame for what it shows (the screen
     in use) and put the text in the body; if the point is the text, capture the page.

  How the measure reaches the QA: the capture's or print's `.json` carries `letra_pagina_px`,
  `largura_css`, `palavras_visiveis`, `idioma` and `cortada`; `montar_slides.mjs` marks the
  `.prova` with `data-texto` (`print`, `captura` or `roteiro`, the latter for `de_texto` without a
  `.json`), copies those fields to the `<img>` (`data-letra-pagina`, `data-largura-css`,
  `data-palavras`, `data-idioma`, `data-cortada`) and, without `largura_max` in the script, applies
  `largura_max = min(976, floor(37.5 × largura_css ÷ letra_pagina))` on its own; `render.mjs` writes
  to `png/medidas.json` (`slides.N.texto`) the displayed lettering (`letra_pagina × displayed width ÷
  largura_css`), the words, the language and the cut, by calculation (no OCR needed). A
  `"de_texto": true` proof without a capture `.json` is measured by `tesseract` OCR when it is
  installed; without it, a `qa_pulado` warning, and the check happens on the 390 px contact sheet.
  In the zine, a text proof comes out without rotation and without tape on top.
- `propria: true` marks material that belongs to the user (a screenshot, capture, photo or
  recording they supplied) and needs no credit. It works on `prova`, on the cover and on each
  `colagem` item. A capture of a third-party page is never `propria`, even if you took it: it takes
  `"credito": "Print: <site or author>"` (or `"Screenshot: <site or author>"` in English).
- Credit is required on: `imagem`, `video`, each `colagem` item and a cover with a photo. The tweet
  screenshot does not need one (the embed already shows the @ and date).
- An `imagem` proof should be 976 px wide or more; below that, when upscaling exceeds 1.2× (without
  `png/medidas.json`, below 814 px), the QA warns `resolucao` and the cover rule applies (step 5 of
  `SKILL.md`). One large screenshot beats a grid of several small ones.
- `credito` and `fonte` appear on one 22 px line at the foot of the slide, above the bar, exactly as
  written, with the prefix. Portuguese prefixes (`Foto:`, `Imagem:`, `Print:`, `Vídeo:`, `Arte:`,
  `Fonte:`) and English ones (`Photo:`, `Image:`, `Screenshot:`, `Video:`, `Art:`, `Source:`) are
  accepted, e.g. "Photo: Name/Outlet", "Source: OpenAI, Feb 2026".

### Page capture

One tool, `scripts/capturar_pagina.mjs`, using the skill's `playwright-core` and the same Chrome as
`print_tweet.mjs` (installed Google Chrome, or a Chromium set in `CHROME_PATH`), no Playwright MCP
(used in step 5 of `SKILL.md`):

- **The proving sentence inside a paragraph** (the text-proof case): `--frase "<exact excerpt>"`.
  It finds the block with the excerpt, highlights the excerpt in lime (marking only, the text is not
  changed) and keeps in the capture only the whole sentences around it: from the start of the
  sentence to the `.`, `!`, `?` or end of the block, at most one extra sentence on each side and 40
  words in total (25 when the page is in a different language from the carousel); the rest of the
  block is left out. The sentence is never cut: if it alone exceeds the limit, the `.json` warns
  (pick a shorter sentence or the page's version in the carousel language). The viewport is chosen so
  the lettering comes out at ~32 px at a width of 976.
- **Whole block** (an item, table, card, title, a product screen): `--texto "<excerpt that is in the
  block>"` or `--seletor "<css>"`. It crops by element, in a viewport chosen by the excerpt's
  lettering, which widens (up to 1600 px) when the excerpt scrolls horizontally; `--largura N` (280
  to 1600) fixes the viewport. No highlight.
- The `.json` next to every capture carries the suggested credit ("Print: <site>"), `largura_css`,
  `letra_pagina_px`, `palavras_visiveis`, `idioma`, `cortada` and, with `--frase`, `frase` (section
  "Proof", "Text proof").
- The excerpt is copied from the page exactly (case, punctuation). Exit 3 = excerpt not found (the
  text differs or only appears after a click: check the page and try a smaller piece) or the page
  did not open.
- A cookie or login banner on top: the capture is unusable; change page or proof.
- A plain-background header (article title, newsletter cover) that comes out narrow and tall for the
  box: extend the background sideways with the color of the image's own corner, instead of capturing
  more text or stretching the image (the last number is how much it grows on each side, in px of the
  file):
  ```bash
  (cd "$SKILL_DIR/scripts" && node -e 'const s=require("sharp"); const [i,o,l]=process.argv.slice(1); s(i).extract({left:0,top:0,width:1,height:1}).raw().toBuffer().then(([r,g,b])=>s(i).extend({left:+l,right:+l,background:{r,g,b}}).toFile(o)).then(m=>console.log(m.width+"x"+m.height))' \
    "$TRABALHO/imagens/captura-1.png" "$TRABALHO/imagens/captura-1-larga.png" 200)
  ```
- In the script: `{"tipo": "imagem", "imagem": "imagens/captura-1.png", "ajuste": "contain", "credito": "Print: <site>", "mostra": "the highlighted excerpt says …"}`.

## Script summary (`roteiro.json`)

`roteiro.json` with `"visual": "editorial"` and `"formato"` (`noticia`, `dossie`, `tese`, `lista` or
`zine`), plus `data`, `slides` and `legenda`. Maximum 10 slides. `aplicacao` comes right before
`cta`, and `cta` is last.

| `tipo` | Fields |
|---|---|
| `capa` | `texto`, `imagem`, `credito`, `foco`, `propria`, `mostra` (`pessoa`, `produto_em_uso`, `resultado_visual`, `lugar`, `logo`, `arte` or `tela_texto`; section "Cover"), `logo_e_noticia` (only with `mostra: "logo"`); in the zine, also `ajuste` (`"contain"` for a screenshot) |
| `fato` | `abertura`, `prova`, `corpo` |
| `numero` | `numero`, `subtitulo`, `corpo`, `prova` |
| `tese` | `manchete`, `corpo`, `lista: [{marca: "x"\|"v"\|"seta", texto}]`, `prova` |
| `item` | `titulo` ("name · author", no em dash), `prova`, `licao` |
| `resumo` | `titulo`, `itens: [{nome, licao}]`, `prova` (optional: only when it adds something; without it, the slide is text-only by design) |
| `aplicacao` | `abertura`, `corpo`, `prova` |
| `cta` | `texto`, `apoio` (optional, smaller lettering) |

On image, video, print and collage proofs: `mostra` (what the reader sees that confirms the slide)
and, when the point is the text and there is no capture `.json`, `de_texto: true` (section
"Proof").

Optional fields on any slide: `fundo`, `fonte` (origin of the data, shown at the foot) and `selo`
(zine only). `fonte` is a **slide** field, never a proof field: `prova.fonte` makes
`montar_slides.mjs` exit with code 2. The `rotulo` field no longer exists at the top of a slide (the
QA gives an error); it only remains inside `prova.itens` of the bar chart, as the chart label.

## Zine (`"formato": "zine"`)

The script carries, at the top:

```json
"zine": {"fundo": "#c8a8f1", "tinta": "#131114", "destaque": "#f9de4e", "elementos": ["fita", "estrelas", "circulo"]}
```

- Colors chosen for the story. Contrast of 4.5:1 or more between `tinta` and `fundo`; below that
  the QA gives an error (`contraste_zine`). Also check `tinta` × `destaque`, which is the
  highlighter. To measure the main photo:
  `node "$SKILL_DIR/scripts/vendor/design-dna/measure-colors.mjs" <image>`.
- One background on every slide (`fundo-zine`); highlight = `zine.destaque` band with `zine.tinta`
  text; bar and credit in `zine.tinta`. Fonts stay Anton + Archivo.
- Image proofs become pasted-on photos: 10 px white border, alternating rotation of −2.5° and
  +2.5°, semi-transparent tape strips on the corners when `elementos` includes `fita`.
- `circulo` makes only a **photo** round (like a vinyl record), that is, an image with `ajuste`
  `"cover"` (the default): the `imagem` proof, the cover photo and the first `colagem` item. Prints
  and screenshots never become vinyl, because the round crop would cut their text.
- **A screenshot in the zine takes `"ajuste": "contain"`** on the proof, the cover and each
  `colagem` item: it comes out pasted on and whole. Without the mark, the generator cannot tell it is
  a screenshot and treats it as a photo (vinyl with `circulo`, cropped without it).
- `estrelas` adds small stars (inline SVG) at fixed positions where there is never text, in 3
  layouts that alternate per slide: 3 in the top band; when the proof is an image, print, video or
  collage, 2 at the top and 2 in the side margins, next to the proof. Charts get no side stars (the
  label touches the margin). The render does not count the stars in the area check.
- `selo` on a slide becomes a round, rotated sticker with the text (Anton uppercase, line height
  1.05).
- A `video` proof in the zine comes out without rotation and without a circle.
- Zine cover: `zine.fundo` background, pasted-on image (vinyl if `circulo` and it is a photo; a
  screenshot with `"ajuste": "contain"` comes out whole), title in Anton in `zine.tinta`, no
  gradient. At the foot, the signature (the symbol in the theme's tinta + @) and the image credit.
- No place or date label above the text.

## Generated HTML

```bash
node "$SKILL_DIR/scripts/montar_slides.mjs" "$TRABALHO" [brand.json]
```

- Deletes old `slide-*.html`, writes `slide-01.html … slide-NN.html` and `legenda.txt` (from
  `roteiro.legenda`). Exits with **code 2** on wrong usage or an invalid script: missing
  `"visual": "editorial"`, unknown type, no `formato`, `brand.json` without `fontes_editorial`,
  `fonte` inside `prova`, an image that does not exist, an `ajuste` that is neither `"cover"` nor
  `"contain"`. The message lists each problem; fix the script.
- Each slide: `<body class="fundo-<fundo> tipo-<tipo> formato-<formato>">` and
  `<main class="slide" data-n="3" data-total="9">` with `.conteudo`, `.rodape` and `.progresso`.
- Fonts and images are embedded as base64: the render depends on no path and no network. Always use
  the generator; HTML hand-written through a shell heredoc corrupts `$` and base64.

## Render

```bash
node "$SKILL_DIR/scripts/render.mjs" "$TRABALHO"          # all
node "$SKILL_DIR/scripts/render.mjs" "$TRABALHO" 03,05    # only these
```

- `png/` is the master (2160×2700) and `jpg/` (quality 92) is for posting. Instagram downscales to
  1080 wide and recompresses; the larger file gives the text margin so it does not blur.
- Without a filter, it deletes from `png/`, `jpg/` and `mp4/` any `slide-NN.*` that no longer has a
  `slide-NN.html`.
- A slide with a `video` proof produces `mp4/slide-NN.mp4` (the video playing inside the slide; the
  `mp4/` folder only exists when there is video). While the folder has video, every render, **with
  or without a filter**, rebuilds `mp4/sequencia.mp4` from the folder's `jpg/` and `mp4/`: the whole
  carousel as a 9:16 video (for TikTok, Reels or Stories), delivered with the rest of the files in
  `./carousels/<YYYY-MM-DD>-<slug>/`. Each slide uses its own background color as the pad and sits
  120 px from the top (leaving 450 px at the bottom for the platform's caption). When no video is
  left, the render deletes the sequence.
- Each `ok:` line reports the proof size as a percentage of the slide height:
  `ok: slide-05 (prova 31,0% da altura, caixa 55,0%)`. The **proof** runs from the top of its first
  visible piece to the bottom of its last (the image or video, the zine's pasted photos, the chart's
  title and items); the **box** is the space between the texts that the proof may occupy. When both
  give the same number (a `cover` photo, which fills the box), only the proof is shown:
  `ok: slide-04 (prova 64,0% da altura)`. The same measures, with the box of each proof image, go to
  `png/medidas.json`, which the QA reads to measure the proof's lettering and resolution.
- The proof target depends on the type (`verificacao.prova_altura_por_tipo` in `dom-digital.json`):
  55 to 62% of the height in `fato` and `aplicacao`, 45 to 55% in `numero` and `tese`. For other
  types, and for a proof already at the width cap, the 40% floor applies. Below the floor a warning
  is printed, and the fix depends on the box:
  - **box below the floor**, "too much text on the slide": cut text (the box grows with the cut);
  - **box at or above the floor**, "the rest of the box stays empty": cutting text enlarges the box,
    not the proof. Use a taller image, cropped or in `cover`, add more chart items only if they are
    from the same series (another measure goes to another slide), or replace the proof. A wide image
    in `contain` (print, capture) comes out short: it gets the height its aspect ratio gives at the
    usable width. Redo the capture in the box's proportions ("Page capture"), never with an extra
    paragraph.
- This warning does not go into `qa.json`: fix it or justify it in `revisao.json`, under
  `render.avisos` (`references/revisao.md`). On slides the QA does not measure on plain background
  (charts and contain), it is the only measure of proof size.
- It warns when any visible element of `.conteudo` or `.rodape` goes past the top (64), the side
  margins (52 and 1028) or the bottom of the footer (1278), and when content touches the footer; the
  bar and, on the cover, the photo, the gradient and the top credit are left out of the count (the
  foot signature counts, because it is in the footer). It also warns when the cover title exceeds 4
  lines. In both cases, open the PNG and shorten the text.
- After each capture, it compares the bottom band of the PNG with the top band (a guard against a
  painting glitch in headless Chrome that paints the header where the footer should be) and captures
  again, up to 2 times; if it persists, it warns.
- **QA on every render:** for an editorial script, the render runs `scripts/qa_slides.mjs` at the
  end and writes `qa.json`. How to read it: `references/revisao.md`.
- If the number of slides, the order or any background changed: full render, no filter.

## Identity (`brand.json`)

- `fontes_editorial` (required; without it, `montar_slides.mjs` exits with code 2):

  ```json
  "fontes_editorial": {
    "titulo": {"familia": "Anton", "arquivo": "anton.ttf", "caixa_alta": true},
    "corpo": {"familia": "Archivo", "arquivo": "archivo.woff2", "pesos": "100 900"}
  }
  ```

- `cores`: `tinta`, `papel`, `sage`, `oliva`, `lime` and `respiro` (default sage).
- `nome`, `handle` (the @ on the cover), `simbolo` (the signature symbol, at the foot of the cover),
  `nicho` and `idioma` (the carousel language, e.g. `"pt-BR"` or `"en"`).
- `assets/brand.exemplo.json` documents the fields.

The default `brand.json` is the Dom Digital theme (tinta, papel, sage, oliva, lime and
`symbol.svg`). To use your own brand, change the colors, `simbolo`, `handle` and fonts here.
