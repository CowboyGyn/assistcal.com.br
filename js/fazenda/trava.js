// Minha Fazenda: trava contra lançamento em dobro (sem tela: dá para testar no Node).

// Um de cada vez: enquanto a função anterior não terminou, um novo toque é ignorado.
// Evita lançar em dobro quando o "Salvar" demora (ex.: o app espera o GPS antes de pôr na fila).
// No submit de formulário: impede o envio e desliga o botão de salvar até terminar.
export function umDeCadaVez(fn) {
  let ocupado = false;
  return async (...args) => {
    const e = args[0];
    if (ocupado) {
      if (e instanceof Event) e.preventDefault();
      return;
    }
    ocupado = true;
    const botao = e instanceof Event && e.type === "submit" ? e.target.querySelector('[type="submit"]') : null;
    if (botao) botao.disabled = true;
    try {
      return await fn(...args);
    } finally {
      ocupado = false;
      if (botao) botao.disabled = false;
    }
  };
}
