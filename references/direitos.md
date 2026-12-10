# Originality, X terms and image rights

This is not legal advice. It is what the sources in `references/fontes.md` say, the rules this
skill follows, and what it does by default. Adjust them to your own risk tolerance and country.

## Originality on Instagram (since Apr 30, 2026)

- Accounts that post **mostly** non-original photos and carousels stop being recommended to
  non-followers. Existing followers still see them.
- The account becomes eligible again when most posts in a rolling 30-day window are original.
  Status and appeals live in Account Status.
- **Does not count as editing:** border, watermark, caption, credit in the caption.
- **Counts:** your own text on the slide that adds more context than describing what is visible,
  a chart with new information, a point of view. The platform's own test: if you add information,
  context or a point of view that is not obvious in the original, you are on the right track.

## Screenshot of someone else's tweet

- Use it only when the tweet is the proof of the news, on one slide, with your own commentary on
  the same slide.
- Use `print_tweet.mjs`: the official embed shows the post the way X displays it, unaltered, with
  avatar, name, @, date and X logo, which is what X's display terms require. A long post gets
  truncated at "Show more": open the PNG and check that the sentence that proves the point is in
  it. In the script it is `prova.tipo: "print"` and needs no credit.
- Do not edit the tweet's text, do not crop the @ or the date, do not put other networks' icons
  over it. A tweet screenshot never becomes the cover.
- **Sponsored post**, or one that promotes a product: only with the tweet author's explicit
  permission.
- In the US, reproducing a whole tweet in a news story was held to be fair use when the tweet is
  the subject and comes with commentary (Shaykhoun v. Daily Mail, 2026). In Brazil there is no
  clear precedent for tweet screenshots on a profile: the commentary around it is what supports
  the quotation.

## Photos and images

Credit prefixes follow the carousel language (`brand.json` `idioma`): in English `Photo:`,
`Image:`, `Screenshot:`, `Video:`, `Art:`, `Source:`; in Portuguese `Foto:`, `Imagem:`, `Print:`,
`Vídeo:`, `Arte:`, `Fonte:`. The QA accepts both sets. The examples below use English.

- **Allowed by default:** a capture of the product's page or app, credited
  `"Screenshot: <site or author>"` (even when you took it yourself); official images from the
  announcement (blog, press kit, the photo posted in the announcer's own tweet) with credit;
  official logos (simpleicons, Wikimedia); a freely licensed photo with author and license
  (section below).
- **Never:** photos from news agencies or paid stock libraries (Getty Images, Reuters, AP, AFP,
  Bloomberg, EFE, Shutterstock, Alamy, Folhapress, Estadão Conteúdo, Agência O Globo and similar,
  including "via Getty Images") and photos from generic free stock sites (Unsplash, Pexels). See
  the sections below.
- **The user's own proof:** a screenshot, capture, photo or recording the user supplied goes in
  with `propria: true` and no credit. The skill never asks for or requires one. `propria: true`
  never goes on third-party material.
- **Press photos:** allowed with credit to the photographer or the outlet, never from an agency
  or paid library, per the section below.
- **The company's official launch video:** allowed as a still frame or a clip, per the section
  below.
- AI image generation: only for a background or an illustration, never with text inside, never
  imitating a real person.
- Video from a third party that is not the announcing company (review channel, podcast clip, user
  video): use no clip, excerpt or frame (DMCA risk). Recording the product's page or app yourself
  is still fine, credited `"Video: <site>"` on the clip and `"Screenshot: <site>"` on the still
  frame (`quadros_video.mjs --gravacao <site>` suggests both).

## Press photos

- **Allowed, with a mandatory credit on the slide**, to the photographer or the outlet:
  `"credito": "Photo: Name/Outlet"`; `"Photo: <outlet>"` only when the page does not name the
  photographer. The credit goes in the slide footer (on the cover, in the top corner). A
  third-party image without `credito` is a QA error.
- **Agency or paid library, never:** Getty Images (and iStock), Reuters, AP (AP Photo, Associated
  Press), AFP, Bloomberg, EFE, Shutterstock, Alamy, Folhapress, Estadão Conteúdo (Agência
  Estado), Agência O Globo and similar (Adobe Stock, Corbis, Dreamstime, Depositphotos, 123RF,
  Fotoarena, Xinhua, ANSA, dpa/picture alliance, Sipa, Anadolu, ZUMA, NurPhoto, SOPA Images, Lusa,
  Pulsar Imagens, Rex), including "via Getty Images" and a photo served by the outlet under the
  agency's file name (Fortune served `GettyImages-1321808924-….jpg` with a suggested credit
  "Photo: Fortune"). A credit, caption, file name or metadata with any of these names = image
  refused: change the photo, not the credit. The list the code uses is in `scripts/agencias.mjs`;
  `buscar_imagem.mjs` refuses on its own (exit code 4) and the QA raises the
  `credito_agencia_paga` error on a matching credit.
- **Not paid agencies:** Agência Brasil (EBC, CC BY 3.0 BR, with the photographer), "Handout" /
  "Divulgação", "Reproduction" / "Reprodução", the outlet's name ("Photo: Fortune"),
  "Image: <company>".
- **Order of preference:** official image from the announcer (blog, press kit) > frame from the
  official video > photo from the news article > freely licensed photo > screenshot. The search
  runs as a single cascade, `buscar_imagens.mjs` (section "How to find and download", below);
  what makes a photo usable is in step 5 of `SKILL.md` and in `references/design.md` ("Cover").
- **Official artwork republished** by an outlet that gives no credit:
  `"Image: <company>/<outlet>"`, with the justification in `revisao.json`.

## Official launch video

- **Allowed:** the announcing company's official launch video: the one in the announcer's own
  tweet, on its official page or on its official channel. Video from a third party that is not
  the company is still forbidden.
- **A still frame** counts as an official image of the announcement: it goes in as `imagem` (on
  the cover or in the middle slides), with `"credito": "Image: <company>"`. It is the way to show
  the product's screen in use when the product is not available in your country. It is step 3 of
  the cascade (`buscar_imagens.mjs`), right after the official page.
- **The video or a clip** goes in as a `video` proof when the motion is the point (the product
  doing the thing), with `"credito": "Video: <company>"`. Short clip (4 to 10 s), no sound.
- How to download and cut: step 5 of `SKILL.md` ("Official company video"). It needs `ffmpeg` and
  `yt-dlp`. Without them, only the video's poster, as an image.

## Free licenses: Wikimedia Commons and Openverse

- **Libraries in use:** Wikimedia Commons (through its API) and Openverse (`api.openverse.org`,
  no key; brings Flickr and other Creative Commons collections). **Unsplash and Pexels are out**:
  their photos are too generic (the QA raises the `banco_generico` error).
- **Accepted licenses, only these:** CC0, PDM / public domain, CC BY (any version and port,
  including 3.0 BR) and CC BY-SA. **Refused:** any NC (non-commercial) or ND (no derivatives),
  GFDL alone, MIT, GPL, "fair use" and files with no license. This also applies to a Commons
  `File:` page opened directly with `buscar_imagem.mjs`. A license outside the list in the credit:
  `licenca_livre` error in the QA.
- **Credit always with author, library and license**, also for CC0 and PDM:
  `"Photo: Author/Wikimedia Commons (CC BY 3.0)"`, `"Photo: jurvetson/Flickr (CC BY 2.0)"`,
  `"Photo: Sk_a/Wikimedia Commons (CC0)"`. `buscar_imagens.mjs` builds this credit already (the
  Commons one from the API; the Openverse one from `creator`, `source` and `license`).
- **Check the provenance:** a recent upload marked "own work" with an old event photo (the
  "author" may not be who took it) does not count as a free license; treat it as a photo with no
  clear license and pick another.
- Check the resolution too (the same bar as for the cover and the `imagem` proof).
- **Photo of a person** only in the context of news about that person. Never on the CTA or offer
  slide, nor in a composition that suggests the person endorses the post or the account (image
  rights; in Brazil, STJ Precedent 403: commercial use of someone's image without authorization
  leads to damages even without proof of harm).
- **Risk:** Brazil's STJ holds that a credit does not replace a license (REsp 1.831.080-SP). The
  skill's default (press photos with credit) accepts this risk; tighten it if that does not suit
  you.

## Google Images only to find the source page

- **Allowed only to discover the photo's source page.** Step 6 of `buscar_imagens.mjs` opens the
  search headless, reads only the source links of the results and downloads the photo **from the
  source page**, with `buscar_imagem.mjs`, using the credit that page gives.
- **Never use Google's thumbnail** (`encrypted-tbn*.gstatic.com`, `data:`), neither as the image
  nor as the credit. Pages from agencies, paid libraries or social networks (Pinterest,
  Instagram, Facebook, X, TikTok, YouTube) are not opened.
- **CAPTCHA or consent screen = step skipped**, without an error (it often hits a CAPTCHA on the
  first call). No technique to get around the check: no user-agent switching, proxy, CAPTCHA
  solver or retry. One search per run.

## How to find and download

The search is a single cascade, `buscar_imagens.mjs` (step 5 of `SKILL.md`):

```bash
node "$SKILL_DIR/scripts/buscar_imagens.mjs" "$TRABALHO" --capa --empresa "Block" --pessoa "Jack Dorsey"
node "$SKILL_DIR/scripts/buscar_imagens.mjs" "$TRABALHO" --prova "the app open on a phone" --empresa "Block"
```

It follows the steps in the order of preference above (tweet media, official page, frames from
the official video, articles from `fatos.md`, Commons and Openverse, Google discovery,
typographic cover), refuses agencies, generic stock and out-of-list licenses on its own, and
writes `imagens/candidatos.json` and the contact sheet `imagens/folha-candidatos-N.jpg`. You make
the choice, looking at the sheet and at the full file of the chosen image.

For a URL you already have (page or image), `buscar_imagem.mjs` still works:

```bash
node "$SKILL_DIR/scripts/buscar_imagem.mjs" "<article or image url>" "$TRABALHO" [name] [--empresa "Name"]
```

It downloads the page's highest-resolution image to `imagens/<name>.<ext>` and writes
`imagens/<name>.json` with `arquivo` (the path that goes in the script), `credito_sugerido`,
`confianca` (`alta`, `media` or `baixa`), the `pistas` (clues) it found, the `avisos` (warnings:
small image, share card), the `motivo` (reason) for the choice, `tipo_estimado` (`foto`, `tela` or
`arte`) and, when the URL is a page, the `candidatos` (the other images it offers). **Check the
credit on the page** before using it: a `credito_sugerido` with `confianca: "baixa"` is just the
site's name, and the QA warns (`credito_baixa_confianca`).

- **Official page** (anthropic.com, claude.com): the image is the company's artwork, not a photo.
  The right credit is "Image: Anthropic". Pass `--empresa "Anthropic"`: on the company's page or
  CDN, the script suggests that credit with medium confidence; without the option it suggests the
  site's name ("Image: Claude") with low confidence.
- **Another image from the same article** (chart, screenshot): run it again with that image's
  direct URL (from `candidatos` or, if it only appears through JavaScript and is not listed,
  copied from the browser) and take the credit from the caption the page shows next to it. With a
  direct URL the script only knows the address and suggests "Photo: <host>".
- **Exit code 3** = no image found or the site blocked the download (many sites block datacenter
  IPs): use another candidate from the cascade.
- **Exit code 4** = the image is from an agency or paid library (or the Commons license is
  outside the list): the download was deleted and the `.json` carries `recusada: true` and
  `motivo_recusa`. Do not try another credit for the same photo: pick another one.
