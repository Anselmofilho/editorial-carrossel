# Carousel copy

The carousel is written in the carousel language (`brand.json` `idioma`). The rules below hold
for any language; examples are in English. Portuguese-specific details are in "When writing in
Portuguese (pt-BR)".

## What the algorithm rewards, and what it changes in the text

- The three main signals are **watch time, likes and sends** (shares by DM). To reach
  non-followers, sends weigh the most. The whole carousel is written so that someone feels like
  **sending it to another person**.
- People who scrolled past see the carousel again starting from another slide (usually slide 2,
  sometimes 3). So **slides 1, 2 and 3 must each work on their own**, each one an entry point for
  someone arriving with no context. That is the triple hook.
- Instagram search reads the caption as text: the topic's keyword goes in the caption.
- A dense slide holds watch time: whoever stops, reads. A one-sentence slide is gone in a second
  and makes the carousel feel vague.

## The 5 formats

The format comes from the story. In step 3 each angle already carries its format; in step 4 you
write with that format's file in `references/formatos/` (how to read them:
`references/formatos/LEIA.md`). Each format's slide range is in `dom-digital.json`, under
`formatos.<formato>.slides`. Hard cap of 10.

| `formato` | When to use | Sequence of slide types | Format file |
|---|---|---|---|
| `noticia` (explained news) | Launch, news or case with checked facts for one slide each and an image to prove each. The skill's default. | `capa` → `fato` (slide 2 is the second cover) → `fato`… → `aplicacao` → `cta` | `noticia-explicada.json` |
| `dossie` (data dossier) | Study, report or story with several numbers or dates (growth, ranking, timeline). | `capa` → `numero` → `numero` and `fato` alternating (never 3 `numero` in a row), one milestone per slide → `aplicacao` → `cta` | `dossie-dado.json` |
| `tese` (thesis and method) | Argument with data: the common belief × what the facts show (myth × reality), mechanism, method. The thesis is the conclusion the facts support, stated in a neutral tone, and it appears written on a slide. It does not depend on the user's own proof. | `capa` → `tese` (common belief knocked down, definition in x and v, mechanism, method) → `aplicacao` → `cta` | `tese-metodo.json` |
| `lista` (curated list) | A selection of tools, skills, repositories, prompts or examples, each with an image of its own. | `capa` → `item` (one per slide, the strongest on slide 2) → `resumo` → `aplicacao` → `cta` | `lista-curada.json` |
| `zine` (themed zine) | A big story with a character and a timeline, with a photo to paste on almost every slide. Costs more (colors and elements from the story): once in a while, not as the default. | `capa` → `numero` or `fato`, one milestone per slide → `tese` (the lesson) → `aplicacao` → `cta` | `zine-tematico.json` |

The middle slides need one fact per slide. If `fatos.md` does not have enough facts for the
format's slide range, go back to step 1 and gather more, or change format. A fact that one slide
can sum up is not a carousel: tell the user and suggest a story or a short note.

## Density

The middle slides are dense: each text slide tells a whole fact, with an opening line and a body.
One-sentence slides are what make carousels feel vague.

- **Opening** (`abertura`) = the slide's claim, with the highlight. **Body** (`corpo`) =
  explains, qualifies, gives the number and says where it came from.
- The word range for each slide type is in `dom-digital.json`, under
  `verificacao.palavras_por_tipo`; the cover limits are under `verificacao.capa`. It is the same
  file the QA uses. Open it before writing and do not trust numbers from memory.
- Below the range, the fact, the number, the source or the consequence is missing. Above it, cut
  or split into two slides.

**Counting rule** (the same as the QA's, written in `verificacao.contagem_de_palavras`; if the two
disagree, the file wins). Only the text the slide type draws on the slide counts:

- `capa` = `texto`; `fato` and `aplicacao` = `abertura` + `corpo`; `numero` = `subtitulo` +
  `corpo`; `tese` = `manchete` + `corpo` + the items of `lista`; `item` = `titulo` + `licao`;
  `resumo` = `titulo` + `nome` and `licao` of the items; `cta` = `texto` + `apoio`.
- From the proof, only the charts: the `titulo`, each bar's `rotulo`, the `titulo` and `texto` of
  each column of the comparison and the `texto` of each funnel step. Image, screenshot, video and
  collage add no words.
- Text in any other field (`titulo` on a `fato`, `abertura` on a `numero`, `prova.texto`, `texto`
  on bar items) **does not appear on the slide and does not count**, not even as a highlight:
  do not write in it. The `palavras_miolo` warning lists those fields at the end.
- Strip `==` and `**`, split on spaces and count every token with at least one letter or digit.
  Not counted: `numero`, `valor`, `exibir`, `credito`, `fonte` and `selo`. On the cover,
  characters count without the markup.

## Slide 1 (cover)

- The topic is clear at once. There is one rule for every format: a **question** "Why…?" or
  "How…?" ("Why did Anthropic…?"), or an **anchor data point with a number or a date** ("Junior
  hires fell from 27% to 9%…"), within the limits of `verificacao.capa`. A claim with no number
  and no date does not work. The title is set in Anton, uppercase, in up to 4 lines: short words
  help.
- **Photo of the protagonist**: the face of whoever did it, the product in use or the place,
  sharp, with the bottom half plain or dark (that is where the title goes). Logos and abstract
  art do not work, unless the logo is the news. An app screen or a capture with text only works if
  the bottom half is plain or dark; if not, change the horizontal focus, crop or swap it. For a
  list of several items: the image of the strongest item, without repeating its proof, or the
  typographic cover with the anchor data point. Before falling back to the typographic cover, run
  the cascade from step 5 of `SKILL.md` (`buscar_imagens.mjs --capa`) and open the contact sheet.
  In the script, `capa.mostra` says what the photo shows (`pessoa`, `produto_em_uso`,
  `resultado_visual`, `lugar`; `logo` only with `"logo_e_noticia": true`; `arte` and `tela_texto`
  are a `capa_fraca` error in the QA; table in `references/design.md`, "Cover"). A tweet
  screenshot never becomes the cover.
- Highlight `==x==` of 1 to 3 words (on the cover it becomes lime text, with no band).
- The cover cannot sell a conclusion that the carousel itself qualifies later. If the model wins
  one benchmark and loses another, the cover talks about the contrast, not just the win. If the
  headline that went viral is a third party's projection, the cover does not state it as fact.
- No vague hooks ("you won't believe what just happened"): they delay the topic and the reader
  cannot decide whether the post is for them.

## The 4 hook mistakes (test every cover against them)

1. **Delay:** the topic takes too long to show up. Cut whatever comes before it.
2. **Confusion:** the sentence can be read two ways or its order is hard. Read it in isolation:
   if it can be understood another way, rewrite it.
3. **Irrelevance:** it is not clear why it matters to the reader. Talk about the effect on the
   reader.
4. **Disinterest:** it opens no curiosity. Create an A × B contrast, spelled out ("everyone uses
   X, but Y does it in 3 minutes") or implied.

## Slide 2 (the second cover)

Instagram shows slide 1 **and slide 2** to people who did not swipe (when the post comes back to
someone, it already opens on slide 2). That is why carousels reach so far, and that is why slide
2 cannot be a warm-up. It has to hold on its own, without depending on the cover:

- Put the carousel's strongest proof on slide 2, in this order of preference: the product's
  screen in use (or the frame of the official video that shows it) or the photo of the event, the
  chart of the anchor data point, the screenshot of the post that broke the news.
- Slide 2's text makes sense without slide 1 (whoever lands on it directly must understand what
  it is about).
- Context, "the problem" and explanations come after slide 2.
- If slide 2 shows the whole chart (the funnel end to end, every bar), each following slide
  brings what the chart does not have (an example, a quote, a case, a photo), never the same value
  in a bigger size. In the dossier, "one step per slide" means one step per slide with what that
  group goes through.

## Middle slides

- **One concrete fact per slide**: date, number, name or place. "AI is changing jobs" is not a
  fact. "On October 16, Anthropic showed that juniors fell from 27% to 9% of technical hires" is.
- **One highlight per slide** (`==…==`), 8 to 15 words, in the place the slide type asks for
  (section "Highlight by slide type", just below).
- **A proof on every middle slide** (photo, screen, chart, screenshot, video, collage in the
  zine). The text does not describe the proof; it says what the proof proves. On an image, video,
  screenshot or collage proof, `prova.mostra` says what the reader sees in it that confirms the
  slide; if the image, without the text, does not show that, it is decoration and goes
  (`references/design.md`, "Proof").
- **Proof order:** the product's screen in use (app capture, frame of the official video) or a
  photo of the protagonist; then a chart with the slide's number; then a screenshot of the quoted
  post or headline; last, a capture of a paragraph. The product's screen in use is worth more than
  promotional art.
- **At most 2 text proofs** (a tweet screenshot or a page capture where what proves the point is a
  paragraph), never on consecutive slides; in the list and the zine, the tool's capture is the
  piece itself and does not count. A text proof in a language other than the carousel's costs the
  reader effort (the QA flags when the proof language differs from the carousel language): prefer
  the page's version in the carousel language; without one, crop to at most 25 words and let the
  body state, in the carousel language, the sentence it proves. A capture is cropped to that
  sentence and highlighted (`capturar_pagina.mjs --frase`, `SKILL.md`, step 5), with 1 to 3 whole
  sentences, up to 40 words and nothing cut mid-sentence, never with an extra paragraph to fill
  the height (text-proof rules in `references/design.md`, "Proof").
- **Never the same proof on two slides** (the same image, the same post, the same chart with the
  same numbers), cover included. Someone who already appeared in a screenshot comes back on other
  slides as a quote in the body, in quotation marks and attributed ("For Karpathy, …").
- **Separate fact from hypothesis** explicitly: "the hypothesis is…", "there is no data on…",
  "according to Anthropic…" for what only the primary source says. A third party's projection
  belongs to the third party ("the math comes from a user on X, not from Anthropic").
- **A source for every data point**, in the slide's `fonte` field ("Source: Anthropic, Oct 16,
  2026"). It goes in the footer. Never inside the `prova`: `prova.fonte` makes
  `montar_slides.mjs` exit with code 2.
- No label, small title or kicker above the opening line. The information that would go there
  belongs in the sentence itself ("In July 2024, …").
- One idea per slide. If a slide needs two, it becomes two.
- Every middle slide, up to the one before `aplicacao`, ends with a micro-hook that pulls the
  reader to the next one, with something concrete ("And Anthropic itself admits a weak spot.").
  Closing a slide by deflating what it just showed, or on a loose caveat, pulls no one.
- Balanced comparison: say where the competitor still wins.

## Highlight by slide type

One `==highlight==` per slide, 8 to 15 words, always on the sentence that carries the fact:

| Type | Where the highlight goes |
|---|---|
| `fato`, `aplicacao` | in the opening line, on the central claim (in `aplicacao`, the action) |
| `numero` | in the body, on the sentence that explains the number |
| `tese` | in the body, on the sentence the proof supports. The headline stays unmarked: no keyword highlighted in the headline |
| `item` | on what sets it apart: what only that item has |
| `resumo` | none |
| `capa` | 1 to 3 words (becomes lime text, no band) |

The QA requires the highlight on the types listed in `verificacao.destaque_exigido` in
`dom-digital.json`.

## Numbers become charts

Whenever a slide has comparable numbers, the chart is the proof:
- a scale or stages (billions → millions → thousands) become a `funil`;
- quantities in the same unit (900 M × 50 M) become `barras`;
- two options side by side become a `comparativo`;
- a single strong number opens a `numero` slide (dossier), with `subtitulo` and `corpo`.

The slide's text says what the chart shows and why it matters. Any leftover detail goes in the
caption.

- More items in one chart only if they belong to the same series; another measure goes on another
  slide.
- A chart does not come back: the same funnel or the same bars on another slide, even as
  percentages, is a repeated proof.
- In the dossier, `numero` and `fato` alternate (never 3 `numero` in a row), the middle slides
  have at most 2 proofs of the same kind (two funnels, two bar charts) and at least one photo or
  capture.

## Lists

The `lista` field of the `tese` slide: **up to 5 items, each up to 15 words**. Mark `x` for what
it is not, `v` for what it is, `seta` for steps or a mechanism. The generator draws the marks (as
a highlighter stroke, with no box around them): do not write ✓ or ✕ in the text (the font does
not have those glyphs).

## Curated list: item and summary

- **Item order:** by relevance to the reader, not by date. The item with the strongest proof goes
  on slide 2, and it does not repeat the product on the cover. The date goes in the item's text.
- `item`: `titulo` in the form "name · author", **no dash** ("motion-prompt · Shohei Ohtaki");
  the piece goes in the `prova` (a capture you took carries `"credito": "Screenshot: <site>"`;
  `propria: true` only when the piece is the user's own); the `licao` opens with what only that
  item has, with the highlight on that difference, and says what the piece does and what it
  teaches, in whole sentences. A plan or country restriction that applies to all items goes on a
  single slide, not on each item.
- `resumo`: `titulo` ("What each one teaches") and `itens` with `nome` and `licao`, no highlight.
  Each lesson is a conclusion, not the name repeated. It takes an optional `prova` when that adds
  something (e.g. the screen of what the product does not do even with your approval); without
  it, the slide is text by design.

## The slide that adds (required)

Every carousel has at least one slide that **is not in the tweet or the article**: what to do
today with this (where to turn it on, how much it costs, who gets it, a prompt to try), a
comparison with the competitor using a checked number, or the implication for the reader. That
slide is what makes the post original and gives people a reason to send it to someone. If you
cannot write that slide, the news does not have an angle yet.

## Application (second to last, required)

- Type `aplicacao`, right before the `cta`. It is the "what this means for you" slide.
- **The concrete action is the slide's claim:** it goes in the opening line, inside the
  highlight, right after the audience. E.g.: "If you use AI at work, ==give a paid agent a
  multi-day task you can check, this week==". The body says why. An action at the end of the body
  ends up in the slide's smallest type, under the proof.
- **Tool post with "Comment WORD":** the action is what changes in the reader's work (what and
  when to use it), never the installation or the steps, which go in `dm.md` (CTA section, below).
  E.g.: "Animating a video with AI? ==Before describing the motion, look up its name in the
  gallery==".
- **Vary the template.** "If you [audience], it's worth…" is one way; use 2 or 3 ways of opening
  with the audience. E.g.: "Hooking an agent up to your email? Decide first what it does without
  asking you." The same goes for slide 2's lead ("On [date], [company]…"): it is one way, not the
  only one.
- The proof shows the action (the screen where it happens; the user's own proof, if they supplied
  one) and never repeats a number or sentence from the middle slides.
- It does not repeat the middle slides: it translates the fact into the reader's life. It is often
  the slide that adds.

## Last: CTA

One CTA only, in headline type, with an optional `apoio` in smaller type so the slide is not a
lone sentence. Asking only for a like wastes the slide. Choose by post type:
- **Tool, tutorial, step by step, prompt, downloadable resource → comment CTA.**
  "Comment ==MOTION== and get the step by step in your DMs." One word only, uppercase, tied to
  the topic. **The step by step does not go in the carousel or the caption**: the slides show
  what it is, what it does and the result; the how-to is saved for the DM. That drives curiosity,
  comments and reach. Write the DM text in `$TRABALHO/dm.md` (ready to paste) and tell the user
  that someone needs to answer the DMs (the skill does not reply automatically).
- **News, dossier, thesis → send CTA.** "Send this to someone still paying for X.", "Send this to
  the coworker who keeps complaining about this."

## Cut the filler

Before building, read slide by slide and ask: if I remove this one, does the carousel lose any
information? If not, remove it. A generic punchline ("there's no best model anymore") cannot hold
a slide on its own; pair it with the data that proves it or cut it. Density means more facts, not
more adjectives.

## Numbers and sources

- The status of each fact in `fatos.md` (`SKILL.md`, step 1) decides how it goes in: `confirmado`
  as a statement; `só na primária` with "according to <company>"; `só em secundária` with
  "according to <outlet>"; `inferido` and "Não confirmado" never as a statement, neither on a
  slide nor in the caption. Availability by country goes in only when confirmed.
- On the cover and in the big number of a `numero` slide, where "according to …" does not fit,
  only a `confirmado` fact goes in, or a count the product itself shows on screen and that an
  image in the carousel displays (the cover or a slide's proof; e.g. the "All 144" in the
  motion-prompt gallery). The attribution goes in the subtitle, the body or the slide's `fonte`;
  the cover's goes on the slide that picks the number up again.
- A number that appears only in a secondary source (blog, aggregator) cannot be presented as
  "from the official table". Find it in the primary source or say where it comes from ("according
  to DevX"), or cut it.
- If the slide itself depends on a number, that number must be the best checked in the carousel.
- When sources disagree on a detail (plan name, date, limit), use the official source's version
  and, if there is still doubt, leave the detail out.
- The prefix goes in the value and the generator prints it as is: `fonte` starts with `Source:`
  (pt-BR: `Fonte:`); `credito` starts with `Photo:`, `Image:`, `Screenshot:`, `Video:` or `Art:`
  (pt-BR: `Foto:`, `Imagem:`, `Print:`, `Vídeo:`, `Arte:`) (`verificacao.prefixos`). The QA
  accepts both sets; use the one that matches the carousel language.

## Voice

One voice rule for every format, the same as `regras.voz` in the format files:

- **Neutral and clear**, like someone explaining: says what happened, what changes and for whom,
  without judging. No opinion sentences ("I think", "we're betting", "this is genius", scolding
  the reader). Any judgment the carousel carries belongs to the facts or to whoever said it, by
  name ("for Karpathy, …", "according to Anthropic, …"). This holds for every format, thesis
  included: the thesis is the conclusion the facts support, not an opinion.
- **"You"** to address the reader when the fact changes something for them ("you can already use
  this for free", "decide first what it does without asking you").
- **First person only on the slide with the user's own proof**: when the user supplies their own
  proof (screenshot, capture, recording), it goes in with `propria: true` and that slide may say
  "I tested…". The skill never asks for or requires that proof. Without it, no slide uses the
  first person (not even the CTA), and the caption keeps the same neutral tone.
- Neither guru nor teacher: the sentences of someone telling it clearly, with no sold excitement.
- Zero jargon: if it needs explaining, either explain it on the slide or cut it.
- 6th-grade reading level, active voice, short sentences. Dense is not difficult: it means more
  facts in simple sentences.

## When writing in Portuguese (pt-BR)

- Companies take the article that is customary: "o Google", "a OpenAI", "a Anthropic", "a Meta".
- Units and numbers as they are spoken: "US$ 2 por milhão de tokens", "77,9%".
- Ranges spelled out: "1 a 2 bi", never "1–2 bi" (the en dash comes out long in Anton and looks
  like an em dash).
- "Mil" is a numeral and takes no "de": "5 mil pessoas". Only milhão and bilhão take it: "20 mi
  de pessoas", "6 bi de pessoas".
- Before building, read each number + subtitle pair out loud ("~5 mil" + "pessoas com
  acesso…"): agreement errors get past the QA and the humanizer.
- Anti-AI words to cut in pt-BR (besides the list in "Anti-AI check"): "vale notar", "no fim das
  contas", "incrível", "revolucionário", "ecossistema", "disruptivo", "neste carrossel vou te
  mostrar", "vamos mergulhar", "alavancar", "potencializar", "jornada", "sinergia", "robusto", and
  the cadence "Não é X. É Y.".

When writing in English: write ranges as "1 to 2 billion" rather than "1–2 billion" for the same
reason (the en dash looks like an em dash in Anton), and read each number + subtitle pair out
loud before building.

## Caption

- **Long**, with an extra angle that **does not repeat** the carousel: a detail, the primary
  source, an implication, a question for the comments.
- The **first 125 characters** show before "more": put the hook and the topic's keyword there,
  written the way people search ("free AI model from Google").
- Cite the primary source at the end ("Source: Anthropic's official blog, Oct 17").
- Up to 2,200 characters. **No hashtags.**

## Anti-AI check

Cut: dashes (none on the slides, not even in an item's title), the rule of three ("fast, cheap
and easy"), "it's worth noting", "at the end of the day", "incredible", "revolutionary",
"game-changer", "ecosystem", "disruptive", "in this carousel I'll show you", "let's dive in". From
the impeccable list: the cadence "It's not X. It's Y." repeated (two in the same carousel is
already a tic), buzzwords ("leverage", "empower", "journey", "synergy", "robust") and calling
something "theater" ("productivity theater"). If the draft is not good, tell the user and ask for
another angle instead of delivering weak text.
