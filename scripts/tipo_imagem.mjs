// tipo_estimado de uma imagem: "arte" quando a entropia do histograma < 4,5 ou o nome/alt
// diz logo, gráfico, ícone...; "tela" quando >= 35% dos pixels caem na cor dominante quantizada (8 níveis por
// canal) e a entropia >= 4,5; senão "foto". É estimativa: quem decide é o agente olhando a folha.
// Quadro de vídeo (soFotoOuTela) sai sempre "foto" ou "tela". Sem sharp ou arquivo ilegível: null.
export const NOME_DE_ARTE = /(?:^|[^a-z])(?:logo\w*|charts?|graphs?|gr[áa]ficos?|diagrams?|diagramas?|infogr\w*)(?:[^a-z]|$)/i;
export const LOGO = /(?:^|[^a-z])(?:logos?|avatars?|gravatar|favicon|icons?|sprites?|emoji|author|byline)(?:[^a-z]|$)/i;

let sharpP;
const carregar = () => (sharpP ||= import("sharp").then((m) => m.default).catch(() => null));

export async function tipoEstimado(entrada, { nome = "", alts = [], soFotoOuTela = false } = {}) {
  let n = nome;
  try {
    n = decodeURIComponent(new URL(nome).pathname);
  } catch {}
  const porNome = !soFotoOuTela && (NOME_DE_ARTE.test(`${n} ${alts.join(" ")}`) || LOGO.test(`${n} ${alts.join(" ")}`));
  if (porNome) return "arte";
  const sharp = await carregar();
  if (!sharp) return null;
  try {
    const entropia = (await sharp(entrada).stats()).entropy;
    const { data, info } = await sharp(entrada).resize(160, 160, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const conta = new Map();
    const px = info.width * info.height;
    for (let i = 0; i < data.length; i += info.channels) {
      const k = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
      conta.set(k, (conta.get(k) || 0) + 1);
    }
    const dominante = Math.max(...conta.values()) / px;
    if (!soFotoOuTela && entropia < 4.5) return "arte";
    return dominante >= 0.35 ? "tela" : "foto";
  } catch {
    return null;
  }
}
