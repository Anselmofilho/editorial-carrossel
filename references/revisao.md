# Carousel review

Applies to the review step of `SKILL.md`, before the carousel goes to the user for approval. It has
three parts: what the machine measures (the `qa.json` and the render's proof warning), the scorecard
(what you see in the PNGs and in the phone sheet) and the impeccable checklist (how to look at each
slide). Last comes the `revisao.json`, where everything is recorded.

Order: full render → read the `qa.json` (and, in the render log, the proof warning) and fix the
errors → build the phone sheet and open the sheet and every PNG → write down the defects and score
→ fix the defects and fix or justify the warnings → write the `revisao.json` → only then show the
carousel to the user, who approves the review.

## 1. The `qa.json`

`render.mjs` runs `scripts/qa_slides.mjs` at the end of every render of an editorial script and
writes `$TRABALHO/qa.json`. QA runs on every render. To run it by hand:

```bash
node "$SKILL_DIR/scripts/qa_slides.mjs" "$TRABALHO"
```

It reads `roteiro.json`, the `slide-*.html` files and, if they exist, the `png/slide-*.png` files. A
filtered render also writes the `qa.json`: it is useful to check the slides you re-rendered, but the
PNGs of the other slides may be older. Before showing the carousel, run the full render and read
its `qa.json` (the `em` timestamp must match that render). Stdout prints a summary (error and
warning counts) and one line per item. Exit codes:

- **0**: QA ran, with or without errors. Errors are in the file, not in the exit code.
- **1**: QA did not run and deleted the old `qa.json`, so it cannot pass for this round's result.
  The reason goes to stderr (no `roteiro.json` in the folder, unreadable script, no `slides` list,
  unknown format, missing `dom-digital.json`). The render log says QA did not run (reason on the
  line above) and asks you to fix it and run `qa_slides.mjs` by hand. Fix what the reason says and
  run it again.
- **2**: wrong usage (no folder, or a folder that does not exist).

A `roteiro.json` without `"visual": "editorial"` is not checked: QA writes `{"pulado": true, …}` and
exits 0.

This is a real `qa.json` from an 8-slide `noticia` test (only the formatting was compacted and the
message translated). In the middle slides, slide 2 has a `print` proof, slide 6 has a `comparativo`
and the other four have a page capture (`imagem` with `"ajuste": "contain"`):

```json
{"formato": "noticia", "em": "2026-10-25T16:38:24Z",
 "resumo": {"erros": 0, "avisos": 1},
 "itens": [
   {"nivel": "aviso", "slide": 1, "regra": "resolucao", "valor": 1008, "limite": 1080,
    "msg": "cover photo is 2400×1260 px: min(width, height × 0.8) gives 1008, needs 1080 (ideal 2160)"}],
 "medidas": {"palavras_por_slide": {"1": 12, "2": 67, "3": 58, "4": 51, "5": 58, "6": 62, "7": 59, "8": 17},
             "fundo_liso_por_slide": {}, "mediana_fundo_liso": null,
             "fundo_liso_isentos": [2, 3, 4, 5, 6, 7], "prova_fracao": 1},
 "impeccable": {"rodou": true, "codigo": 0, "motivo": null, "achados": []}}
```

- In each item, `slide` is the slide number (starting at 1) or `null` when it applies to the whole
  carousel; `valor` is what QA measured and `limite` is what the rule asks for (`null` when there is
  no number).
- `palavras_por_slide` and `fundo_liso_por_slide` are objects keyed by slide number (`{"2": 67}`),
  not lists. `palavras_por_slide` counts every slide. The flat background check measures only the
  middle slides (not the cover and not the `cta`) and skips slides with a chart proof or a proof in
  contain, which go to `fundo_liso_isentos`, a list of slide numbers (row `fundo_liso` in the table
  below). In the example, all 6 middle slides are exempt: `fundo_liso_por_slide` is `{}` and the
  median is `null`. Without PNGs or without `sharp`, `fundo_liso_por_slide` and
  `mediana_fundo_liso` are `null`, and a `qa_pulado` warning says why; a PNG missing only on an
  exempt slide does not raise a warning. `prova_fracao` is the fraction of middle slides that have
  a proof. Current QA also writes, in `medidas`, `prova_altura_por_slide` (the proof height, from the
  render's `png/medidas.json`) and `letra_prova_por_slide` (the median letter height inside the
  proof, via OCR).
- `impeccable.codigo` is the detector's exit code (0 or 2; even with 0 there can be advisory-only
  findings), and `motivo` says why it did not run (`null` when it ran). Each finding becomes an
  `impeccable` warning, with the detector's rule in `valor` and `[advisory]` at the end of `msg` when
  it only suggests. This one came from another test, with a cover that was too long:

```json
{"itens": [{"nivel": "aviso", "slide": 1, "regra": "impeccable", "valor": "all-caps-body", "limite": null,
            "msg": "all-caps-body (All-caps body text) in slide-01.html: text-transform: uppercase on 94 chars of body text"}],
 "impeccable": {"rodou": true, "codigo": 2, "motivo": null,
                "achados": [{"slide": 1, "arquivo": "slide-01.html", "regra": "all-caps-body", "nome": "All-caps body text",
                             "trecho": "text-transform: uppercase on 94 chars of body text", "gravidade": "warning"}]}}
```

- **Every `erro` gets fixed** before the carousel is shown to the user. No exceptions.
- **Every `aviso` gets fixed or justified** in `revisao.json`, under `qa.justificativas`: one entry
  per remaining warning, with `slide`, `regra` and `porque` in one true sentence.
- To fix: edit `roteiro.json`, run `montar_slides.mjs` and `render.mjs` (a full render if the number
  of slides, the order or any background changed) and read the new `qa.json`.

| `regra` | What QA saw | What to do |
|---|---|---|
| `palavras_capa` (error) | cover with more words than `verificacao.capa.palavras_max` in `dom-digital.json` | cut the cover; never shrink the font |
| `caracteres_capa` (error) | cover with more characters than `verificacao.capa.caracteres_max` (counted without `==` and `**`) | swap in shorter words or cut; never shrink the font |
| `palavras_miolo` | slide outside the range for its type (`verificacao.palavras_por_tipo`) | below: the fact, the number, the source or the consequence is missing; above: cut or split in two. If `msg` ends with a list of fields the slide does not show, the text in those fields does not appear on the slide and does not count: move it to the fields that type draws (see `copy.md`) |
| `destaque` | slide of a type in `verificacao.destaque_exigido` (`fato`, `numero`, `tese`, `aplicacao`, `item`) with no `==…==`, with more than one, or with a highlight outside `verificacao.destaque_palavras`; cover with a highlight that is too long | one highlight, 8 to 15 words, where the type asks for it (`copy.md`, "Highlight by slide type") |
| `prova` (error) | fraction of middle slides with a proof below `formatos.<formato>.verificacao.prova_min` | add a proof (photo, screenshot, chart) to the slides without one |
| `provas_texto` | more text proofs in the middle slides (tweet screenshot or image in contain) than `formatos.<formato>.verificacao.provas_texto_max`, or two on consecutive slides. `lista` and `zine` are exempt | replace the others with the product screen in use, a photo or a chart (preference order in the proof-selection step of `SKILL.md`) and alternate. A product screen in contain also counts for QA: if it is not a paragraph, justify it |
| `prova_repetida` | the same image on two slides (same file or a copy at another size), cover included; a chart with the same labels as an earlier slide; a number in the `aplicacao` proof that already appeared on another slide | a new proof: what the first one does not show (example, quote, case, photo). In `aplicacao`, the screen where the action is done |
| `print_pequeno` | tweet screenshot narrower than `verificacao.prova_letra.print_largura_min_px` on the slide: the post's text ends up smaller than the body | make the screenshot wider: remove a narrow `largura_max`; `sem-midia` (4th argument of `print_tweet.mjs`) hides photo, video and link card when they are not the point. A tweet quoting another one is tall, because the embed does not hide the quoted tweet and the date cannot be cropped (`direitos.md`): if the proof is the quoted tweet, screenshot only that one (`citado.url` in `tweet.json`) and open the PNG, because it may quote another; if the proof is the post's sentence, move it to the body, in quotes and attributed, and use another proof. If nothing works, justify |
| `hierarquia_prova` | the proof's lettering reaches `prova_letra.hierarquia_max` of the opening line (for a tweet screenshot, by width; for a capture, by OCR) and competes with it | screenshot: `"largura_max"` on the proof (e.g. 700); capture: recapture with a wider viewport or use `largura_max`; video: pick a clip with smaller lettering; if the motion is the point and the app only has large lettering, keep cover and justify in `revisao.json` (contain on a `fato` slide comes out at ~41%) |
| `prova_ilegivel` | a non-text proof (photo, frame, screen) whose lettering, read by OCR, is smaller than the 22 px footer | if the text is the point, set `"de_texto": true` or capture the page with `--frase`; otherwise use the image for what it shows and put the text in the body, or replace the proof |
| `prova_texto_letra` | a text proof (tweet screenshot, capture with a `.json`, or `"de_texto": true`) with displayed lettering below `verificacao.prova_texto.letra_min_px` (30; warning) or `letra_erro_px` (26; **error**). The measure comes from `png/medidas.json` (`slides.N.texto.letra_px`, exact calculation); a `de_texto` proof without a capture `.json` is read by OCR, with the floors on the OCR scale (`ocr_letra_min`, `ocr_letra_erro`) | recapture only the sentence with `capturar_pagina.mjs --frase` (the window comes out at ~32 px); tweet screenshot: `sem-midia`, remove a narrow `largura_max`, or move the sentence to the body |
| `prova_texto_palavras` | a text proof with more than `palavras_aviso` (40; warning) or `palavras_erro` (80; **error**) visible words | prove with the excerpt, not the page: `--frase` (1 to 3 sentences, up to 40 words); a whole page, README, spec sheet or long terminal output does not go in |
| `prova_idioma` | proof language differs from carousel language: a text proof whose detected language (pt or en) differs from the carousel's (`brand.json` `idioma`) with more than `verificacao.prova_texto.idioma_palavras_max` (25) visible words | find the page's version in the carousel's language (help center, localized blog, a local article that cites it); without one, crop to 25 words and say in the body, in the carousel's language, what the sentence proves |
| `prova_cortada` (error) | the crop cuts through a line or ends outside a sentence end (`cortada: true` in the `.json`) | recapture with `--frase`, which runs from the start of one sentence to the end of another; if it does not fit the box, use less text, never the edge |
| `prova_mostra` | image, video, screenshot or collage proof without `mostra` | write what the reader sees in the image that confirms the slide's sentence and run the "cover the text" test (section 2) |
| `prova_decorativa` | an `imagem` proof whose `.json` estimates `tipo_estimado: "arte"` (logo, mascot, illustration) | replace it with a screen in use, a photo of the fact or a chart; if the art really is what the slide proves (the new artwork is the news), justify |
| `capa_fraca` (error) | `capa.mostra` set to `arte` or `tela_texto`, or `logo` without `"logo_e_noticia": true` | go back to the contact sheet from `buscar_imagens.mjs` and pick a person, a product in use, a visual result or a place; if none exists, a typographic cover |
| `capa_mostra` | cover with an image and no `mostra` (or a value that does not exist), or `mostra` set to `pessoa`, `produto_em_uso` or `lugar` while the image's `.json` estimates `tipo_estimado: "arte"` | add `mostra`; in the second case, open the image: if it is art, replace it; if the estimate is wrong, justify |
| `credito_agencia_paga` (error) | `credito` naming a news agency or paid stock library (Getty, Reuters, AP, AFP, Bloomberg, EFE, Shutterstock, Alamy, Folhapress, Estadão Conteúdo, Agência O Globo and others, including "via Getty Images"; list in `scripts/agencias.mjs`) | replace the photo, not the credit: agency and paid-library photos are never used (`direitos.md`, "Press photos") |
| `banco_generico` (error) | `credito` from Unsplash or Pexels | replace the photo (Unsplash and Pexels are never used): Commons or Openverse with a commercial-use license, or another candidate from the cascade |
| `licenca_livre` (error) | a license in `credito` (or in the image `.json`'s `licenca`) outside the allowed list (CC0, PDM, CC BY, CC BY-SA): NC, ND, GFDL alone, MIT, GPL | replace the photo; the license is not negotiable |
| `credito` (error) | a third-party image (proof, cover or collage item) with no `credito` and no `propria: true` | find the credit (`direitos.md`) or replace the image. `propria: true` is only for the user's own screenshot, photo or recording; a capture of a third-party page takes `"Print: <site or author>"` / `"Screenshot: <site or author>"`, even when you captured it |
| `credito_prefixo` | `credito` that does not start with a credit prefix: Portuguese "Foto:", "Imagem:", "Print:", "Vídeo:", "Arte:" or English "Photo:", "Image:", "Screenshot:", "Video:", "Art:" | add the prefix, in the carousel's language |
| `propria` | `propria: true` on an image that came from a page (the `.json` next to it, from `buscar_imagem.mjs`, `capturar_pagina.mjs` or `quadros_video.mjs`, says where from) | remove `propria` and add the checked credit (e.g. "Screenshot: <site>", "Image: <company>"): `propria` is only for the user's own screenshot, photo or recording |
| `credito_baixa_confianca` | `credito` is the `credito_sugerido` with `confianca: "baixa"` from `buscar_imagem.mjs` | open the page and look for the photographer (if it is an agency or paid library, replace the photo); if there is none, justify by saying what you checked on the page (photo caption, footer, press page). Changing only the prefix or rewording the same guess does not resolve it |
| `fonte` | a chart or number without `fonte`, or a `fonte` that does not start with "Fonte:" / "Source:" | add the checked source, with the prefix |
| `fundos` | fewer than 2 distinct backgrounds in the middle slides | remove the fixed `fundo` values from the script and let the generator alternate |
| `respiro` | number of breathing slides different from `formatos.<formato>.verificacao.respiro` | a single `respiro` or `lime` slide (none in `zine`) |
| `sequencia_fundos` | 3 consecutive slides with the same background, or 3 light (paper, respiro, lime) or 3 dark in a row | change the explicit `fundo` that caused it (an explicit respiro or lime on an ink slide flips the alternation from that slide on) |
| `aplicacao` (error) | the `aplicacao` slide is missing right before the `cta` | write the slide (`copy.md`) |
| `cta_ultimo` (error) | the `cta` is not the last slide | move it |
| `max_slides` (error) | more than 10 slides | cut |
| `slides_formato` | number of slides outside `formatos.<formato>.slides` | adjust, or change format |
| `slide2_prova` | slide 2 without a proof | put the strongest proof on slide 2 |
| `rotulo` (error) | a `rotulo` field on a slide (no labels above the text) | delete it; the information goes into the opening line |
| `capa_sem_foto` | typographic cover | run `buscar_imagens.mjs --capa` again with `--pessoa` or `--termos` (proof-selection step) and open the sheet; if no candidate works, justify by saying what the sheet had |
| `resolucao` | cover or proof with fewer pixels than the slide needs (`verificacao.resolucao`): full-bleed cover by `min(width, height × 0.8)`, with no slack; `imagem` proof, video, collage piece and the zine's pasted cover by the width at which they appear (in `cover`, only the part of the file the box shows counts), only when enlarged more than 1.2× (`verificacao.resolucao_px.prova_ampliacao_max`) | look for a larger version of the same photo; for the cover, the other candidates on the `buscar_imagens.mjs` sheet (run it again with `--pessoa` or `--termos` if it came up short), and for a proof, another proof (proof-selection step of `SKILL.md`). Nothing better and the PNG is sharp: use it and justify, saying where else you looked. Blurry PNG: replace the image |
| `contraste_zine` (error) | contrast between `zine.tinta` and `zine.fundo` below `verificacao.contraste_zine_min` | darken the ink or lighten the background |
| `fundo_liso` | the background color covers more than `formatos.<formato>.verificacao.fundo_liso_max` of the PNG of a middle slide with no proof, with a photo (`cover`) or with a collage. Not measured, and listed in `medidas.fundo_liso_isentos`: slides with a chart proof (`barras`, `funil`, `comparativo`), with a proof in contain (`print`, `video`, `imagem` with `"ajuste": "contain"`) and a `resumo` without a proof, which is text by design | open the PNG and add a proof to the slide or enlarge the one it has. In `resumo`, the proof is optional (only when it adds something, `copy.md`); with a proof, it is measured |
| `impeccable` | a detector finding (its rule in `valor`) or a note that the impeccable detector did not run, with the reason | a slide defect: fix it. `all-caps-body` on the cover is the all-caps title: if the cover is over the limit, cut; within it, justify. False positive or detector unavailable: justify |
| `qa_pulado` | a check did not run (no PNG, no `png/medidas.json`, no `sharp`, no `tesseract` OCR, or a measurement that failed, with the reason) | fix the cause (full render; `npm install` in `scripts/`) or justify. Without `tesseract`, the proof's lettering is checked only on the phone sheet: check it there and say so in the justification |

**Why charts and contain are excluded from the flat background check.** `measure-colors.mjs` groups
the PNG's colors and counts as background everything close to its color: the white of a screenshot
on paper, the track of the bars and the funnel steps (the text color at 9% over the background) and
the inside of the `comparativo` columns, which only have a border (the column with `vence` just
gets a thicker outline). In tests, slides full of bars and funnels measured 0.78 to 0.85, and a
help-center screenshot on paper 0.90: the measure flagged a flat background where there was a
proof. That is why QA does not measure those slides: their proof size is covered by the render's
warning, below. A `resumo` without a proof is also excluded: it is text by design, like the `cta`.

### The render's proof warning

This warning does not go into `qa.json`: it goes to the render log. Each editorial `ok:` line
reports the proof size as a percentage of the slide's height and, when different, the size of the
box. The **proof** runs from the top of the first to the bottom of the last visible piece (the image
or video, the zine's pasted photos, the chart's title and items); the **box** is the space between
the text blocks, which the proof can fill. When both give the same number, only the proof is shown.
The target is per type (`verificacao.prova_altura_por_tipo` in `dom-digital.json`: 55 to 62% for
`fato` and `aplicacao`, 45 to 55% for `numero` and `tese`; for the other types and for a proof that
hit the width cap, a 40% floor). Below the floor, the log prints a warning for that slide with the
proof's percentage and the type's target, ending in one of two ways:

| The warning ends with | When | What to do |
|---|---|---|
| too much text on the slide | box below the floor | cut text from the slide: the box grows with the cut. If the warning comes back with the other ending, follow the row below |
| the rest of the box is empty: enlarge the proof … | box at or above the floor | do not cut text: the box grows, the proof does not, and the slide may fall out of the word range. Use a taller image, cropped or in `cover`, add more items to the chart only if they belong to the same series (another measure goes to another slide) or replace the proof. A wide image in `contain` (screenshot, capture) stays short: its height is what its aspect ratio gives at the usable width. Never stretch a capture with more paragraphs just to reach the height: recapture at the box's proportions (`SKILL.md`, proof-selection step) |

Fix or justify each remaining warning in `revisao.json`, under `render.avisos` (section 4). On
slides QA does not measure for flat background, this warning is the only measure of proof size.

## 2. The scorecard (open the phone sheet and every PNG)

**First, the phone sheet.** In the feed, a slide shows at about 390 px wide. The 2160 px PNG opened
at full size hides small lettering and proofs that shout louder than the text. Before giving any
score, build the sheet and open it with Read:

```bash
node "$SKILL_DIR/scripts/folha.mjs" "$TRABALHO"
```

It writes to `$TRABALHO/folha/` the sheets `folha-390-1.png` (six slides at 390×488, in 3 columns
and 2 rows; `folha-390-2.png` with the rest), the same sheets blurred (`-borrao3` and `-borrao6`,
radius 3 and 6) and each slide alone at 390 px (`slide-NN-390.png`). Judge legibility and hierarchy
on the sheet, not on the large PNG:
- **Sharp sheet:** can you read the body, the credit and the text that carries the fact inside the
  proof? In a text proof, lettering sits between 30 and 37.5 px on the 1080 canvas (the body is 32,
  the opening line 42); in other proofs, between the credit (22 px) and the opening line. Smaller
  disappears on a phone; as large as the opening line, it competes with it and becomes the primary.
  QA measures the same (`prova_texto_letra`, `print_pequeno`, `prova_ilegivel`, `hierarquia_prova`,
  with limits in `verificacao.prova_texto` and `verificacao.prova_letra`), but a proof without a
  capture `.json` is only read with `tesseract`: without it, the sheet is the only check.
- **Each text proof, on the 390 sheet** (`slide-NN-390.png`): read the proving sentence without
  zooming. Is it whole (starts and ends on a sentence, nothing cut at the edge), up to 40 words and,
  if in a language other than the carousel's, up to 25, with the body saying in the carousel's
  language what it proves? If you can't read it or it is a wall of text: open defect under
  `legibilidade_celular`, even if QA did not measure it (a `de_texto` proof without `tesseract`).
- **The "cover the text" test**, on every middle-slide proof: cover the slide's text and look only at
  the image. Does it show, on its own, what `prova.mostra` says? A logo or site artwork, a mascot, a
  portrait when the text is not about what the person said or did, a stock photo or generic render,
  the cover image repeated, or a screen where the thing mentioned does not appear do not pass: open
  defect under `prova`.
- **Blurred sheet:** does each slide still show one primary (the opening line, the number or the
  headline)? If what survives the blur is the wall of text from a screenshot or capture, the
  hierarchy failed.

**A recorded defect caps the score.** Before scoring, list in `defeitos` (section 4) everything that
answers "no" to a scorecard question: lettering that disappears on the sheet, a repeated proof, a
wall of foreign-language text, a slide without a micro-hook, a number without a source. While the
defect is open, its criterion scores **5 at most**, and it must be fixed (with a new render and
sheet) before the carousel is shown. This also applies to what you wrote in `observacoes` or in a
justification: anything written as a problem is a defect. The only exception is a QA or render
warning that the section 1 table says to justify, such as cover resolution after going through the
whole cascade, a credit with no photographer on the page, or a detector false positive. That warning
goes in `qa.justificativas` or `render.avisos`, not in `defeitos`.

Then score each criterion from 1 to 10. The name in backticks is the key in `revisao.json`.

| Criterion | Question |
|---|---|
| `gancho_capa` (weight 1.5) | Is the topic clear at a glance? A question or anchor data point, a photo that works (`capa.mostra` set to person, product in use, visual result or place; never logo, art or text screen), none of the 4 hook mistakes, not selling what the carousel later qualifies? |
| `slides_2_3_sozinhos` | Do slides 2 and 3 hold someone arriving with no context? Does slide 2 have the strongest proof? |
| `densidade` | Does each text slide tell one concrete fact (date, number, name, place), with a source, within range? No vague slide? |
| `prova` | Does every middle slide have a proof that shows the fact rather than decorating it (passed the "cover the text" test)? Is the capture cropped to the proving sentence, with no extra paragraph to reach the height? Does the proof fill the space? |
| `variedade_prova` | Do the proofs follow the preference order (product screen in use or photo of the protagonist, chart, post screenshot, paragraph capture)? At most 2 text proofs, never consecutive, no repeated proof (cover included) and at least one photo or screen? |
| `hierarquia` | On the blurred sheet: one primary per slide, 2 or 3 secondaries and the rest muted? Does the proof stay quieter than the opening line? |
| `ritmo` | Do backgrounds alternate, with one breathing slide? One dominant move per slide? Do the spacings vary? |
| `um_destaque` | One highlight per slide, where the type asks for it (`copy.md`, "Highlight by slide type"), 8 to 15 words in the middle slides? |
| `micro_gancho` | Does each middle slide before `aplicacao` end by pulling toward the next with something concrete, and none end by deflating what it just showed? |
| `clareza` | Short sentences, active voice, no jargon? Fact separated from hypothesis? Neutral tone, no opinion sentences, and first person only on a slide whose proof is the user's own (`propria: true`) (`copy.md`, "Voice")? |
| `valor_acrescentado` | Is there the slide that adds something, not found in the tweet or the article? |
| `aplicacao` | Does the second-to-last slide start with the audience and put the concrete action in the opening line, inside the highlight? Does the proof show the action, without repeating a number or sentence from the middle slides? |
| `sem_enchimento` | Would removing any slide be a loss? |
| `legibilidade_celular` | On the 390×488 sheet, can you read the slide's text and what carries the fact inside the proof? Lines of 45 to 75 characters, nothing cut off or inside the progress-bar zone? |
| `imagem_direitos` | A credit on every third-party image (page captures too: "Print: <site>" / "Screenshot: <site>"), `propria: true` only on the user's own material, a photo of a person only in news about them, no AI imitating a person, video only the company's official one (`direitos.md`)? |
| `cta` | A single CTA, of the right type (share for news, "Comment WORD" for a tool)? |
| `reader_would_stop` | Would a sharp, skeptical reader in the niche stop here? Someone who finds the topic good but sees vague slides, weak hierarchy and little to hold attention scrolls past. Would that reader stop in the feed, swipe to the end and send it to someone? |
| `tese_explicita` (only in the `tese` format) | Is the thesis sentence written on a slide, as the conclusion the carousel's facts support or as a marked hypothesis, in a neutral tone? Without that sentence on any slide, score 3. |

`media_ponderada` = (1.5 × `gancho_capa` + the sum of the other scores) ÷ (number of scores + 0.5).
That is 17 scores (÷ 17.5); in `tese`, with `tese_explicita`, 18 (÷ 18.5).

**Passes** with: 0 errors in `qa.json`, every warning (from `qa.json` and from the render's proof
warning) fixed or justified, no open defect, an average of 7 or more and no score below 4. Hook
scored 3 or less: rewrite the cover before anything else. `tese` without the thesis sentence: write
the sentence.

## 3. The impeccable checklist (how to look at each slide)

Taken from the impeccable references, adapted to slides:

1. **One primary element, 2 to 3 secondaries and the rest muted.**
2. **One dominant move per slide** ("Busy is louder, not bolder"): the proof or the number leads,
   the rest follows.
3. **Blur test:** on the blurred sheet (`folha-390-N-borrao3.png` and `-borrao6.png`), can you still
   see the primary, the secondary and the groups?
4. **Spacing rhythm:** comes from the contrast between tight and wide spaces, never from one value
   repeated everywhere.
5. **Lines of 45 to 75 characters.**
6. **"Prove, don't claim":** specificity a competitor can't copy (the number, the name, the
   screenshot). An adjective proves nothing.
7. **Don't simplify into a mystery**, and don't remove information the reader needs.
8. **No label above the title.**

The impeccable detector (`npx impeccable detect`, run by QA on the HTML files) looks for website
habits: gradient text, card inside card, colored side border, low contrast, too many em dashes.
Findings arrive as `impeccable` warnings, with the rule name (`gradient-text`, `side-tab`,
`low-contrast`, `em-dash-overuse`…). Zero findings does not mean a good slide: the typical failure
is editorial (little information, little proof, everything looks the same), and only the scorecard
catches that.

## 4. The `revisao.json`

Write `$TRABALHO/revisao.json` at the end of each round (a new round overwrites it):

```json
{"rodada": 2,
 "notas": {"gancho_capa": 8, "slides_2_3_sozinhos": 8, "densidade": 7, "prova": 7, "variedade_prova": 7,
           "hierarquia": 7, "ritmo": 8, "um_destaque": 8, "micro_gancho": 7, "clareza": 8,
           "valor_acrescentado": 8, "aplicacao": 7, "sem_enchimento": 8, "legibilidade_celular": 7,
           "imagem_direitos": 9, "cta": 7, "reader_would_stop": 7},
 "media_ponderada": 7.54,
 "defeitos": [{"slide": 3, "criterio": "legibilidade_celular", "defeito": "eleven-line capture: on the 390 sheet the lettering is as small as the credit",
               "estado": "corrigido", "como": "recaptured only the proving sentence, with a narrow viewport"}],
 "humanizer": [{"slide": 4, "antes": "It's not a chatbot. It's an agent.", "depois": "It acts on its own and asks for your OK before paying.",
                "padrao": "9. Negative parallelisms"}],
 "qa": {"erros": 0, "avisos": 1,
        "justificativas": [{"slide": 6, "regra": "credito_baixa_confianca", "porque": "the article does not say who took the photo; the credit is the outlet's"}]},
 "render": {"avisos": [{"slide": 5, "aviso": "proof at 31.0% of the height (minimum 40%) in a 55.0% box",
                        "porque": "the proof is the screenshot of the tweet that broke the news, two lines and no media: the screenshot is wide and, cropped or in cover, cuts the tweet's text"}]},
 "observacoes": "what changed since the previous round and which slide adds something new"}
```

`defeitos` holds every defect you recorded in this round or the previous one, with `estado`
`"aberto"` or `"corrigido"` (and `como`, when fixed); with any still open, the review does not pass
(section 2). `humanizer` holds the changes from the `humanizer` pass (`SKILL.md`): `slide` (0 for
the caption), `antes`, `depois` and `padrao` with the number and name it has in the humanizer.
Adapted angle (no `formato`, hook over the cover limit, slides outside the format's range): say in
`angulo` what changed and why.

`qa.erros` and `qa.avisos` copy the `resumo` of the final `qa.json`. `render.avisos` holds one entry
per remaining render proof warning: `slide` (the number), `aviso` (the log text for that slide,
after `slide-NN:` and up to the semicolon) and `porque` in one true sentence saying why none of the
table's remedies works. With no warning, `"render": {"avisos": []}`.
