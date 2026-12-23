// Mudança de endereço (cowboygyn.github.io → assistcal.com.br): o navegador guarda os dados
// separados por endereço, então o endereço antigo manda os dados da calculadora dentro do
// link, depois do "#" (essa parte não vai a servidor nenhum), e o endereço novo grava.
// As funções recebem o "armazenamento" (localStorage ou um de mentira, nos testes).

export const PREFIXO_LINK = "#migrar=";
// marca no endereço antigo: a pessoa já levou os dados (o aviso muda)
export const CHAVE_LEVOU = "ateg-cal:instalou-endereco-novo";
const PREFIXOS = ["ateg-cal:", "assist-cal:"];
const SESSAO = "ateg-cal:sessao";
const MAXIMO = 60000; // letras do link: cabe com folga em qualquer navegador

function chavesQueVao(armazenamento) {
  const chaves = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const k = armazenamento.key(i);
    if (k && k !== CHAVE_LEVOU && PREFIXOS.some((p) => k.startsWith(p))) chaves.push(k);
  }
  return chaves;
}

export function codificar(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodificar(codigo) {
  const b64 = codigo.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// endereço antigo: monta o pedaço do link com os dados ("#migrar=...")
export function montarPacote(armazenamento) {
  const dados = {};
  let tamanho = 0;
  const chaves = chavesQueVao(armazenamento)
    .map((k) => [k, armazenamento.getItem(k) ?? ""])
    // o login vai primeiro, depois os menores; se faltar espaço, ficam de fora os maiores
    .sort(([a, va], [b, vb]) => (a === SESSAO ? -1 : b === SESSAO ? 1 : va.length - vb.length));
  for (const [k, v] of chaves) {
    if (tamanho + k.length + v.length > MAXIMO * 0.7) continue;
    dados[k] = v;
    tamanho += k.length + v.length;
  }
  return PREFIXO_LINK + codificar(JSON.stringify({ v: 1, dados }));
}

// endereço novo: lê o pacote do link; estragado ou de fora = null (nunca dá erro)
export function lerPacote(hash) {
  if (typeof hash !== "string" || !hash.startsWith(PREFIXO_LINK)) return null;
  const codigo = hash.slice(PREFIXO_LINK.length);
  if (!codigo || codigo.length > MAXIMO * 2) return null;
  try {
    const p = JSON.parse(decodificar(codigo));
    if (!p || p.v !== 1 || typeof p.dados !== "object" || Array.isArray(p.dados)) return null;
    const limpo = {};
    for (const [k, v] of Object.entries(p.dados)) {
      if (typeof v === "string" && k !== CHAVE_LEVOU && PREFIXOS.some((pre) => k.startsWith(pre))) limpo[k] = v;
    }
    return limpo;
  } catch {
    return null;
  }
}

// grava só o que o endereço novo ainda não tem (o que já foi usado aqui vale mais)
export function gravarPacote(armazenamento, dados) {
  let gravados = 0;
  for (const [k, v] of Object.entries(dados)) {
    if (armazenamento.getItem(k) !== null) continue;
    try {
      armazenamento.setItem(k, v);
      gravados++;
    } catch {
      // sem espaço: segue com o que deu
    }
  }
  return gravados;
}

// chamado no começo do app (antes de ler o login): se o link trouxe dados, grava e limpa o link
export function receberDados() {
  const dados = lerPacote(globalThis.location?.hash);
  if (!dados) return 0;
  let gravados = 0;
  try {
    gravados = gravarPacote(localStorage, dados);
  } catch {
    // sem armazenamento (aba privada etc.)
  }
  // tira os dados do endereço e do histórico do navegador
  history.replaceState(null, "", location.pathname + location.search + "#/");
  return gravados;
}
