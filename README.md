# editorial-carrossel

An agent skill that turns a news item into a fact-checked editorial Instagram carousel. Give it an
X/Twitter post URL, an article or blog URL, or pasted text; it researches, writes, finds credited
images, renders the slides and checks them. It works in Claude Code and OpenAI Codex CLI (Agent
Skills format: a `SKILL.md` plus scripts). It never publishes anything: the result is a folder of
files you post yourself.

Pipeline:

1. Read the source (X posts through the official embed, articles through web fetch) and confirm
   every fact in independent sources.
2. Score the story and propose 5 angles, each with a format. **You pick one.**
3. Write the slide script with dense copy, one proof per slide, an application slide and a CTA.
4. Find images through a cascade: tweet media, official pages, official video frames, articles,
   Wikimedia Commons/Openverse, Google Images (only to find the page of origin), typographic cover.
   Paid agencies and stock are refused; every third-party image is credited.
5. Capture proof: tweet screenshots, highlighted page excerpts, video stills and clips.
6. Render 4:5 slides with headless Chrome and run automated QA (word ranges, proof legibility via
   OCR, image rights, resolution, layout).
7. Self-review on a phone-size contact sheet, then **you approve or ask for changes**.

## Output

Everything goes to `./carousels/<YYYY-MM-DD>-<slug>/` under the directory you run the agent from:

- `jpg/slide-NN.jpg` to post, `png/` 2160×2700 masters
- `mp4/slide-NN.mp4` for video slides and `mp4/sequencia.mp4`, the whole carousel as a 9:16 video
  (TikTok, Reels), when the carousel has video
- `legenda.txt` (caption), `credits.md` (image credits and sources), `dm.md` for "comment WORD" CTAs
- `qa.json` (automated checks), `revisao.json` (review scores), `folha/` (phone review sheet)
- working files: `fatos.md` (checked facts with sources), `roteiro.json` (slide script), `imagens/`,
  `videos/`

Working file names and JSON fields are in Portuguese because the scripts read them; the skill
instructions and docs are in English.

## Requirements

- Node.js 18 or newer
- Google Chrome (or set `CHROME_PATH` to a Chromium binary)
- ffmpeg and ffprobe (video frames and video slides), yt-dlp (downloading official videos),
  tesseract (OCR legibility check)
- Network access: web search and fetch for fact-checking, image and video downloads, `npm install`,
  and `npx impeccable` used by the QA

## Install

Copy the folder into your agent's skills directory.

Codex CLI (loads user skills from `~/.agents/skills`):

```bash
git clone https://github.com/Anselmofilho/editorial-carrossel ~/.agents/skills/editorial-carrossel
```

Claude Code:

```bash
git clone https://github.com/Anselmofilho/editorial-carrossel ~/.claude/skills/editorial-carrossel
```

Then, in the folder you cloned to:

```bash
cd <skill-dir>/scripts && npm install
brew install ffmpeg yt-dlp tesseract     # macOS; use your package manager elsewhere
node <skill-dir>/scripts/check_deps.mjs  # lists anything missing, with install hints
```

`npm install` does not download a browser; the scripts use the installed Google Chrome.

### Codex notes

- The default `workspace-write` sandbox has network off, which breaks `npm install`, image search
  and downloads. Turn it on in `~/.codex/config.toml`:

  ```toml
  [sandbox_workspace_write]
  network_access = true
  ```

  or per run with `codex -c sandbox_workspace_write.network_access=true`.
- Run Codex from a folder where `carousels/` can be created; Codex does not write outside the
  workspace.
- Live web search (`codex --search`) helps the fact-check step.

Claude Code needs no extra configuration.

## Usage

Ask in plain language; the skill triggers on carousel requests:

```text
Turn this news link into an editorial carousel: https://x.com/<user>/status/<id>
Make an Instagram carousel about this article: https://example.com/some-launch
Carousel from this text: <paste>
Change slides 3 and 5 of the carousel we just made: shorter opening, another photo on 5
```

The agent stops twice: to let you choose the angle and format, and to approve the finished slides.

## Formats

- `noticia` (explained news): a launch or story told one checked fact per slide. The default.
- `dossie` (data dossier): a study, report or timeline with many numbers or dates.
- `tese` (thesis and method): common belief versus what the data shows, a mechanism or a method.
- `lista` (curated list): tools, repos, prompts or examples, one per slide with its own image.
- `zine` (themed zine): a big story with a character and a timeline, collage-style photos.

Limits for each live in `references/formatos/dom-digital.json`; the structure of each in the other
files of `references/formatos/`.

## Your own brand

The repo ships with the Dom Digital brand as the default (`brand.json`, `avatar.jpg`, `symbol.svg`,
colors). To use yours, edit `brand.json` in the skill folder (`assets/brand.exemplo.json` is the
template; if `brand.json` is missing, the skill copies the template and asks you for the values):

- `nome`, `handle`: display name and the @ shown on the cover
- `avatar`, `simbolo`: profile photo and the symbol (SVG) signed at the foot of the cover; replace
  `avatar.jpg` and `symbol.svg` or point to your files
- `cores`: the editorial palette (`tinta`, `papel`, `sage`, `oliva`, `lime`, `respiro`)
- `fontes_editorial`: title and body fonts (font files live in the skill folder)
- `idioma`: carousel language (`pt-BR` and `en` are tested)
- `nicho`, `publico`: topic area and audience, used when scoring a story

Field details: `references/design.md`.

## Layout

- `SKILL.md`: the workflow the agent follows
- `scripts/`: Node scripts (source reading, image search, capture, render, QA, review sheet)
- `references/`: copy rules, design system, image rights, review rubric, format definitions
- `assets/`: slide CSS and the brand template
- `agents/openai.yaml`: Codex display metadata

## Fonts and third-party code

- Titles use Anton and body text uses Archivo, both under the SIL Open Font License 1.1
  (`OFL-anton.txt`, `OFL-archivo.txt`).
- `scripts/vendor/design-dna` is third-party code under the MIT License (see its `LICENSE`).
