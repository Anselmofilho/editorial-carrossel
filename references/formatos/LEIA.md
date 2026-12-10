# Carousel formats

This folder holds the skill's format specifications: the brand system with the limits the QA
checks, and one file per format.

| File | What it is |
|---|---|
| `dom-digital.json` | The brand system and the **single source of the limits** that `scripts/qa_slides.mjs` checks: words per slide type (`verificacao.palavras_por_tipo`), cover rules (`verificacao.capa`), how words are counted (`verificacao.contagem_de_palavras`), credit and source prefixes, resolution, zine contrast and, per format, the format file, the slide range and the QA thresholds (`formatos.<formato>`). `tokens`, `tamanhos_px` and `margens_px` are for reference: the truth is `brand.json` and `assets/slide.css`. |
| `noticia-explicada.json` | Format `noticia` (explained news). One fact with its proof per slide. |
| `dossie-dado.json` | Format `dossie` (data dossier). An anchor number or date on every slide. |
| `tese-metodo.json` | Format `tese` (thesis and method). Headline, lists with x, v and arrow, and the thesis sentence written on one slide. |
| `lista-curada.json` | Format `lista` (curated list). One item per slide, as a gallery. |
| `zine-tematico.json` | Format `zine` (themed zine). A single background and art made for the story. |

## Precedence

When a format file and `dom-digital.json` give different numbers (words, sizes, margins, slide
range), `dom-digital.json` wins. Each format file repeats this in its `precedencia` field, at the
top. The `verificacao` block of each format file holds guidance targets for review: the QA does
not use them.

**Voice:** there is one voice for every format. `regras.voz` in each file is the same rule as the
"Voice" section of `references/copy.md`.

## How to use it at the script step

1. Open `dom-digital.json` and take `formatos.<formato>.dna` (the format file name) and
   `formatos.<formato>.slides` (the slide range).
2. Open the format file. Read `estrutura.quando_usar` and `estrutura.sequencia`: each item has an
   `arquetipo` (the layout, described in `estrutura.arquetipos`) and a `tipo_roteiro`, the slide
   `tipo` in `roteiro.json` that plays that role (`capa`, `fato`, `numero`, `tese`, `item`,
   `resumo`, `aplicacao`, `cta`).
3. Read `regras` (voice, proofs, principles, format-specific rules, limits), `marca` (how the
   brand system draws the format) and `nao_usar` (what never goes in).
4. The `aplicacao` slide is mandatory, right before the `cta`, and the ceiling is 10 slides: when
   the sequence already has 10, drop one slide from the middle.

## Schema

Every format file has the same top-level keys:

- `precedencia`: the precedence rule above.
- `meta`: `name`, `description`, `version`, `base_canvas` (1080×1350 px, 4:5).
- `formato_roteiro`: the code value used in `roteiro.json` (`noticia`, `dossie`, `tese`, `lista`,
  `zine`).
- `estrutura`: `quando_usar`, `slides`, `sequencia`, `arquetipos`, `densidade`, `ritmo`,
  `hierarquia`, `elementos_fixos`.
- `regras`: `voz`, principles (`principios`), limits (`limites`) and the format-specific rules.
- `marca`: backgrounds, highlight, fonts (Anton for titles, Archivo for text), sizes and margins
  (from `references/design.md` and `assets/slide.css`).
- `nao_usar`: what the format never uses.
- `verificacao`: guidance targets for review (not read by the QA).

## Measuring colors

To measure the colors of a slide or a photo (for example, to choose the zine colors), run the
bundled k-means color measurement on the image pixels:

```bash
node "$SKILL_DIR/scripts/vendor/design-dna/measure-colors.mjs" <image>
```
