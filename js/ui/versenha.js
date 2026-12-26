// Botão de olho em TODO campo de senha do app (calculadora e Minha Fazenda).
// Campo de senha sem o botão ganha um (também os que aparecerem depois na tela);
// um clique só, para todos os botões, mostra ou esconde a senha.
// Formulário que se limpa (reset) volta a esconder as senhas.

const OLHO = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="risco" d="M4 4l16 16"/></svg>`;

function porOlho(campo) {
  if (campo.closest(".senha")) return; // já tem (os da calculadora vêm prontos no HTML)
  const caixa = document.createElement("span");
  caixa.className = "senha";
  campo.replaceWith(caixa);
  caixa.append(campo);
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "ver-senha";
  botao.setAttribute("aria-label", "Mostrar senha");
  botao.setAttribute("aria-pressed", "false");
  botao.innerHTML = OLHO;
  caixa.append(botao);
}

function esconder(onde) {
  for (const campo of onde.querySelectorAll(".senha input")) campo.type = "password";
  for (const botao of onde.querySelectorAll(".ver-senha")) {
    botao.setAttribute("aria-pressed", "false");
    botao.setAttribute("aria-label", "Mostrar senha");
  }
}

export function ligarVerSenha() {
  for (const campo of document.querySelectorAll('input[type="password"]')) porOlho(campo);
  new MutationObserver(() => {
    for (const campo of document.querySelectorAll('input[type="password"]')) porOlho(campo);
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("click", (e) => {
    const botao = e.target.closest(".ver-senha");
    if (!botao) return;
    e.preventDefault(); // o botão fica dentro do <label>: sem isto o clique vai para o campo
    const campo = botao.parentElement.querySelector("input");
    const mostrar = campo.type === "password";
    campo.type = mostrar ? "text" : "password";
    botao.setAttribute("aria-pressed", String(mostrar));
    botao.setAttribute("aria-label", mostrar ? "Esconder senha" : "Mostrar senha");
    campo.focus();
  });
  document.addEventListener("reset", (e) => esconder(e.target), true);
}
