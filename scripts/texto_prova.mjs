// Texto da prova: contagem de palavras pela régua de palavras e idioma (pt|en|outro) pela proporção de
// palavras funcionais. Usado pelo capturar_pagina.mjs, pelo print_tweet.mjs e pelo qa_slides.mjs.

// régua: tira == e **, separa por espaço e conta token com pelo menos uma letra ou dígito
export function contarPalavras(texto) {
  return String(texto || "")
    .replace(/==|\*\*/g, "")
    .split(/\s+/)
    .filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}

// palavras funcionais que só existem numa das duas línguas (as ambíguas, como "a", "as", "do", "no", ficam de fora)
const PT = new Set("o os da das dos de que e em um uma umas uns para com não nao na nas nos ao aos à às pelo pela pelos pelas se por mais mas foi como é são sao está estão esta este essa esse isso isto ela ele elas eles você voce também tambem já ja só muito quando onde sem sobre até ate seu sua seus suas nosso nossa ou porque entre depois antes ainda mesmo cada outro outra tem têm há foram ser ter vai pode".split(" "));
const EN = new Set("the of and to in is it you that he was for on are with his they be at one have this from or had by not but what all were we when your can said there an each which she how their if will up about out many then them these so some her would make like him into has more its our it's don't i'm you're we're isn't doesn't can't won't been than who also just any only over such being does did should could".split(" "));

export function idioma(texto) {
  const palavras = String(texto || "")
    .toLowerCase()
    .replace(/[’]/g, "'")
    .split(/[^\p{L}']+/u)
    .filter(Boolean);
  let pt = 0;
  let en = 0;
  for (const p of palavras) {
    if (PT.has(p)) pt++;
    else if (EN.has(p)) en++;
  }
  if (pt + en < 2) return "outro";
  if (en >= 2 * pt) return "en";
  if (pt >= 2 * en) return "pt";
  return "outro";
}
