// Tema do app: 🖥️ automático (segue o aparelho), ☀️ claro ou 🌙 escuro. Guardado neste aparelho.
// O CSS já tem os dois temas: sem data-theme segue o aparelho; data-theme="light"/"dark" força.
// O <head> do index.html aplica o tema guardado ANTES de desenhar (sem piscar); aqui fica o botão.
export const CHAVE_TEMA = "assist-cal:tema";
export const TEMAS = {
  auto: { icone: "🖥️", nome: "automático (igual ao aparelho)" },
  claro: { icone: "☀️", nome: "claro" },
  escuro: { icone: "🌙", nome: "escuro" },
};
const ORDEM = ["auto", "claro", "escuro"];

// Próximo tema ao tocar no botão: automático → claro → escuro → automático.
export function proximoTema(atual) {
  const i = ORDEM.indexOf(atual);
  return ORDEM[(i + 1) % ORDEM.length] ?? "auto";
}

export function temaGuardado() {
  try {
    const t = localStorage.getItem(CHAVE_TEMA);
    return t in TEMAS ? t : "auto";
  } catch {
    return "auto";
  }
}

export function aplicarTema(tema) {
  const raiz = document.documentElement;
  if (tema === "claro") raiz.dataset.theme = "light";
  else if (tema === "escuro") raiz.dataset.theme = "dark";
  else delete raiz.dataset.theme;
  const botao = document.getElementById("btnTema");
  if (botao) {
    const { icone, nome } = TEMAS[tema] ?? TEMAS.auto;
    botao.textContent = icone;
    botao.title = `Tema: ${nome}. Toque para trocar.`;
    botao.setAttribute("aria-label", botao.title);
  }
}

export function ligarTema() {
  aplicarTema(temaGuardado());
  document.getElementById("btnTema")?.addEventListener("click", () => {
    const novo = proximoTema(temaGuardado());
    try {
      if (novo === "auto") localStorage.removeItem(CHAVE_TEMA);
      else localStorage.setItem(CHAVE_TEMA, novo);
    } catch {
      // aparelho sem armazenamento: troca só nesta visita
    }
    aplicarTema(novo);
  });
}
