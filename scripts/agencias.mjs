// Filtro de agência e banco pago e de banco genérico, e lista das licenças livres aceitas.
// Importado pelo buscar_imagem.mjs, pelo buscar_imagens.mjs e pelo qa_slides.mjs.
// pagaOuGenerica(texto) → nome da agência/banco ou null (crédito, pista, alt, JSON-LD, IPTC/XMP, nome de arquivo)
// hostRecusado(url) → nome ou null (host da página ou da imagem)
// licencaOk(nome) → true só para CC0, PDM/domínio público, CC BY e CC BY-SA (qualquer versão e porte)

// [nome canônico, regex]. Nomes curtos que viram palavra comum (AP, EFE, dpa, Rex...) só casam com a grafia da agência.
const NOMES = [
  // "Getty" sozinho também casa ("via Getty"), menos o museu e o instituto (J. Paul Getty, getty.edu: domínio público)
  ["Getty Images", /\bGetty\s*Images\b|gettyimages|(?<!Paul\s)\bGetty\b(?!\.edu|\s+(?:Museum|Research|Center|Centre|Trust|Foundation|Villa|Conservation|Open\s+Content))/i],
  ["iStock", /\biStock(?:photo)?\b/i],
  ["Reuters", /\bReuters\b/i],
  ["AP", /\bAP\s+Photo\b|\bAssociated\s+Press\b|\(AP\)|\/AP\b|\bAP\/|^AP$|\bvia\s+AP\b|\bFoto:\s*AP\b|\bPhoto:\s*AP\b/],
  ["AFP", /\bAFP\b|\bAgence\s+France[- ]Presse\b/i],
  ["Bloomberg", /\bBloomberg\b/i],
  ["EFE", /\bEFE\b|\bAgencia\s+EFE\b/],
  ["Shutterstock", /\bShutterstock\b/i],
  ["Alamy", /\bAlamy\b/i],
  ["Folhapress", /\bFolha\s*press\b/i],
  ["Estadão Conteúdo", /\bEstad[ãa]o\s+Conte[úu]do\b/i],
  ["Agência Estado", /\bAg[êe]ncia\s+Estado\b/i],
  ["Agência O Globo", /\bAg[êe]ncia\s+O\s+Globo\b/i],
  ["Adobe Stock", /\bAdobe\s*Stock\b/i],
  ["Corbis", /\bCorbis\b/i],
  ["Dreamstime", /\bDreamstime\b/i],
  ["Depositphotos", /\bDeposit\s*photos\b/i],
  ["123RF", /\b123RF\b/i],
  ["Fotoarena", /\bFotoarena\b/i],
  ["Xinhua", /\bXinhua\b/i],
  ["ANSA", /\bANSA\b/],
  ["dpa", /\bdpa\b|\bpicture[\s-]alliance\b/i],
  ["Sipa", /\bSipa(?:\s+(?:Press|USA|Images))?\b/],
  ["Anadolu", /\bAnadolu\b/i],
  ["ZUMA", /\bZUMA(?:\s*Press|\s*Wire)?\b/i],
  ["NurPhoto", /\bNurPhoto\b/i],
  ["SOPA Images", /\bSOPA\s+Images\b/i],
  ["Lusa", /\bLusa\b/],
  ["Pulsar Imagens", /\bPulsar\s+Imagens\b/i],
  ["Rex", /\bREX\b|\bRex(?:\s+Features|\/Shutterstock)\b/],
  // banco genérico
  ["Unsplash", /\bUnsplash\b/i],
  ["Pexels", /\bPexels\b/i],
];
// id de agência no nome do arquivo (a Fortune serve a foto da Getty como GettyImages-1321808924-….jpg)
const ARQUIVOS = [
  ["Getty Images", /GettyImages[-_]?\d+|gettyimages/i],
  ["iStock", /iStock[-_]\d+/i],
  ["Shutterstock", /shutterstock_\d+/i],
  ["AP", /(?:^|[^A-Za-z])AP\d{8,}/],
  ["AFP", /(?:^|[^A-Za-z])AFP_[A-Z0-9]+/],
  ["Reuters", /(?:^|[^A-Za-z])RC[0-9A-Z]{8,}(?:[^A-Za-z]|$)/],
];
export const BANCOS_GENERICOS = ["Unsplash", "Pexels"];

export function pagaOuGenerica(texto) {
  const t = String(texto || "");
  if (!t.trim()) return null;
  for (const [nome, re] of NOMES) if (re.test(t)) return nome;
  // nome de arquivo: o último trecho de caminho de cada URL ou o próprio texto, decodificado
  for (const pedaco of t.split(/\s+/)) {
    let p = pedaco;
    try {
      p = decodeURIComponent(new URL(pedaco).pathname.split("/").pop() || "");
    } catch {}
    for (const [nome, re] of ARQUIVOS) if (re.test(p)) return nome;
  }
  return null;
}

const HOSTS = [
  ["Getty Images", /(?:^|\.)gettyimages\.[a-z.]+$|(?:^|\.)media\.gettyimages\.com$/],
  ["iStock", /(?:^|\.)istockphoto\.com$/],
  ["Shutterstock", /(?:^|\.)shutterstock\.com$/],
  ["Alamy", /(?:^|\.)alamy\.com$/],
  ["Reuters", /(?:^|\.)reuters\.com$/],
  ["AP", /(?:^|\.)apnews\.com$|(?:^|\.)apimages\.com$/],
  ["AFP", /(?:^|\.)afp\.com$|(?:^|\.)afpforum\.com$/],
  ["Bloomberg", /(?:^|\.)bloomberg\.com$|(?:^|\.)bwbx\.io$/],
  ["EFE", /(?:^|\.)efe\.com$/],
  ["Folhapress", /(?:^|\.)folhapress\.folha\.com\.br$/],
  ["Unsplash", /(?:^|\.)unsplash\.com$/],
  ["Pexels", /(?:^|\.)pexels\.com$/],
];
export function hostRecusado(url) {
  let h;
  try {
    h = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const [nome, re] of HOSTS) if (re.test(h)) return nome;
  return null;
}

// licença aceita: CC0, PDM / domínio público, CC BY e CC BY-SA (com versão e porte, ex. "CC BY 3.0 BR").
// Dupla licença ("GFDL, CC BY-SA 3.0"; "CC BY-SA 4.0 or CC BY 2.0") vale se uma das partes vale.
const LIVRE = /^(?:cc0(?:\s*1\.0)?(?:\s+universal)?|pdm(?:\s*1\.0)?|public\s*domain(?:\s+mark(?:\s*1\.0)?)?|dom[íi]nio\s+p[úu]blico|pd(?:-[\w-]+)?|cc\s*by(?:-sa)?(?:\s*\d(?:\.\d)?)?(?:\s+[a-z]{2,3})?(?:\s+international)?)$/;
export function licencaOk(nome) {
  const t = String(nome || "").toLowerCase().replace(/[_]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return false;
  return t
    .split(/\s*(?:[,;|/]|\bor\b|\bou\b)\s*/)
    .map((p) => p.replace(/^creative commons\s+/, "cc ").replace(/^cc-by/, "cc by").replace(/^(by(?:-sa)?)(\s|$)/, "cc $1$2").trim())
    .some((p) => p && !/\b(nc|nd)\b|non-?commercial|no-?deriv/.test(p) && LIVRE.test(p));
}
