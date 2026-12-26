// Ponto de entrada: rotas por hash, indicador de conexão e service worker.
// Cada módulo cuida do seu formulário e resultado.
// antes de tudo: dados que vieram do endereço antigo (os módulos leem o armazenamento ao carregar)
import { trouxeDados } from "./migrar-receber.js";
import { montarPacote, CHAVE_LEVOU } from "./migrar.js";
import { $ } from "./ui/comum.js";
import { ligarTema } from "./tema.js";
import { ligarVerSenha } from "./ui/versenha.js";
import { TERMOS_VERSAO, APP_URL, ENDERECO_ANTIGO } from "./config.js";
import {
  iniciarLogin,
  precisaLogin,
  precisaAceite,
  aceitarTermos,
  enviarAceitePendente,
  sessaoAtual,
  sair,
} from "./ui/login.js";
import { registrarUso, enviarUso, versaoApp, versaoDoArquivo } from "./uso.js";
import { rankingGuardado, atualizarRanking } from "./ranking.js";
import "./ui/rebanho.js";
import "./ui/previsao.js";
import "./ui/corte.js";
import "./ui/volumoso.js";
import "./ui/agio.js";
import "./ui/capacidade.js";
import "./ui/silagem.js";
import "./ui/equilibrio.js";
import "./ui/exigencia.js";
import "./ui/formulacao.js";
import "./ui/convite.js";
import { sairDoMinhaFazenda, linkDeSenha } from "./ui/fazenda.js";

ligarTema();
ligarVerSenha();

const ROTAS = {
  "": { tela: "tela-inicio", titulo: "Assist Cal" },
  login: { tela: "tela-login", titulo: "Assist Cal" },
  "rebanho-leite": { tela: "tela-rebanho-leite", titulo: "Rebanho ideal — leite" },
  "previsao-leite": { tela: "tela-previsao-leite", titulo: "Previsão de leite" },
  "rebanho-corte": { tela: "tela-rebanho-corte", titulo: "Rebanho ideal — corte" },
  "volumoso-seca": { tela: "tela-volumoso-seca", titulo: "Volumoso para a seca" },
  agio: { tela: "tela-agio", titulo: "Ágio de animais" },
  "capacidade-suporte": { tela: "tela-capacidade-suporte", titulo: "Capacidade de suporte" },
  "estoque-silagem": { tela: "tela-estoque-silagem", titulo: "Estoque de silagem" },
  "ponto-equilibrio": { tela: "tela-ponto-equilibrio", titulo: "Ponto de equilíbrio" },
  "exigencia-nutricional": { tela: "tela-exigencia-nutricional", titulo: "Exigência nutricional" },
  // Formulação de dieta: escondida até o Weder aprovar (ativar junto com o card em index.html).
  // "formulacao-dieta": { tela: "tela-formulacao-dieta", titulo: "Formulação de dieta" },
  fazenda: { tela: "tela-fazenda", titulo: "Minha Fazenda" },
  termos: { tela: "tela-termos", titulo: "Termos e privacidade" },
};

// ---------- Rotas ----------

let appContado = false;

function contarAbertura(rota) {
  if (!appContado) {
    appContado = true;
    registrarUso("app", "abrir");
  }
  if (rota && rota !== "login" && ROTAS[rota]) registrarUso(rota, "abrir");
}

function navegar() {
  const rota = location.hash.replace(/^#\/?/, "");
  // Os termos abrem sempre (inclusive antes do login). Sem sessão, as outras rotas mostram o login;
  // com sessão sem aceite, mostram os termos para aceitar. Depois disso, volta para a rota pedida.
  const aceite = !precisaLogin() && precisaAceite();
  let destino;
  // Minha Fazenda: precisa do login da calculadora (a mesma pessoa nos dois, 24/12/2026). Exceção:
  // o link do e-mail de senha, que pode chegar num navegador onde a calculadora não está logada.
  if (rota === "fazenda" && (linkDeSenha() || (!precisaLogin() && !aceite))) destino = ROTAS.fazenda;
  else if (rota === "termos" || aceite) destino = ROTAS.termos;
  else if (precisaLogin()) destino = ROTAS.login;
  else destino = (rota !== "login" && ROTAS[rota]) || ROTAS[""];
  if (destino !== ROTAS.login && destino !== ROTAS.termos && !precisaLogin()) contarAbertura(rota);

  $("avisoAceite").hidden = !aceite;
  $("formAceite").hidden = !aceite;
  $("btnFecharTermos").hidden = aceite;
  for (const tela of document.querySelectorAll(".tela")) {
    tela.hidden = tela.id !== destino.tela;
  }
  $("tituloTela").textContent = destino.titulo;
  document.title = destino.titulo === "Assist Cal" ? "Assist Cal" : `${destino.titulo} · Assist Cal`;
  $("btnVoltar").hidden = ["tela-inicio", "tela-login", "tela-termos"].includes(destino.tela);
  mostrarMudanca(destino.tela);
  mostrarUsuario();
  window.scrollTo(0, 0);
}

$("btnVoltar").addEventListener("click", () => {
  location.hash = "#/";
});
window.addEventListener("hashchange", navegar);

// ---------- Termos de uso ----------

$("versaoTermos").textContent = TERMOS_VERSAO;

// Leitura: volta para a tela de onde veio (login, cadastro ou início).
$("btnFecharTermos").addEventListener("click", () => {
  if (history.length > 1) history.back();
  else location.hash = "#/";
});

$("formAceite").addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  if (!form.elements.aceite.checked) {
    $("erroAceite").textContent = "Marque a caixa para aceitar e continuar.";
    $("erroAceite").hidden = false;
    return;
  }
  $("erroAceite").hidden = true;
  form.reset();
  aceitarTermos();
  if (location.hash.replace(/^#\/?/, "") === "termos") location.hash = "#/";
  else navegar();
});

$("btnRecusar").addEventListener("click", async () => {
  if (!(await sairDoMinhaFazenda())) return;
  sair();
  location.hash = "#/";
  navegar();
});

// ---------- Mudança de endereço (cowboygyn.github.io → assistcal.com.br) ----------
// Cada endereço tem o próprio armazenamento: o botão do aviso abre o endereço novo levando os
// dados da calculadora no link (js/migrar.js) e deixa a marca de que já levou.

function levouDados() {
  try {
    return !!localStorage.getItem(CHAVE_LEVOU);
  } catch {
    return false;
  }
}

$("btnNovoEndereco").href = APP_URL;
$("btnNovoEndereco").addEventListener("click", () => {
  if (!ENDERECO_ANTIGO) return;
  try {
    // monta na hora do toque: leva os números mais recentes
    $("btnNovoEndereco").href = APP_URL + montarPacote(localStorage);
    localStorage.setItem(CHAVE_LEVOU, new Date().toISOString());
  } catch {
    // sem armazenamento: abre o endereço novo sem os dados (entra de novo com celular e senha)
  }
  setTimeout(() => mostrarMudanca("tela-inicio"), 500);
});

// Só no endereço antigo, na tela inicial e no login (quem chega pelo link antigo também vê).
function mostrarMudanca(tela) {
  $("avisoMudanca").hidden = !ENDERECO_ANTIGO || !["tela-inicio", "tela-login"].includes(tela);
  const feito = levouDados();
  $("mudancaPendente").hidden = feito;
  $("mudancaFeita").hidden = !feito;
  $("btnNovoEndereco").textContent = feito ? "Levar meus dados de novo" : "Levar meus dados para o endereço novo";
  // no endereço novo, uma vez: os dados do antigo chegaram
  $("avisoMigrou").hidden = !(trouxeDados > 0 && tela === "tela-inicio");
}

// ---------- Usuário ----------

function mostrarUsuario() {
  const sessao = sessaoAtual();
  $("capaUsuario").hidden = !sessao;
  if (sessao) $("nomeUsuario").textContent = sessao.nome.split(" ")[0] || sessao.celular;
  mostrarRanking(rankingGuardado());
  atualizarRanking(mostrarRanking);
}

// ---------- Ranking ----------

function mostrarRanking(r) {
  const selo = $("seloRanking");
  selo.hidden = !sessaoAtual() || !r || (!r.total && !r.semSessao);
  if (selo.hidden) return;
  if (r.semSessao) {
    $("rankingPosicao").textContent = "Veja sua posição no ranking";
    $("rankingTotal").textContent = "";
    $("rankingDetalhe").textContent = "Toque em Sair e entre de novo com seu celular e senha";
    return;
  }
  const periodo = `últimos ${r.dias || 30} dias`;
  if (r.posicao > 0) {
    $("rankingPosicao").textContent = `${r.posicao}º lugar`;
    $("rankingTotal").textContent = `de ${r.total} usuários`;
    $("rankingDetalhe").textContent = `${r.pontos} ${r.pontos === 1 ? "ponto" : "pontos"} nos ${periodo}`;
  } else {
    $("rankingPosicao").textContent = "Entre no ranking";
    $("rankingTotal").textContent = "";
    $("rankingDetalhe").textContent = `Faça um cálculo hoje e dispute com ${r.total} usuários`;
  }
}

iniciarLogin(navegar);
$("btnSair").addEventListener("click", async () => {
  if (!(await sairDoMinhaFazenda())) return; // a fila ainda não subiu e a pessoa desistiu de sair
  sair();
  location.hash = "#/";
  navegar();
});

// ---------- Offline ----------

function atualizarConexao() {
  $("seloOffline").hidden = navigator.onLine;
  if (navigator.onLine) {
    enviarAceitePendente();
    enviarUso();
  }
}
window.addEventListener("online", atualizarConexao);
window.addEventListener("offline", atualizarConexao);
atualizarConexao();

// ---------- Contagem de uso ----------

document.addEventListener("ateg-cal:uso", (e) => registrarUso(e.detail.modulo, e.detail.acao));
// Ao sair do app, tenta enviar o que ficou na fila.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") enviarUso();
});

// ---------- Início ----------

navegar();

async function mostrarVersao() {
  const versao = await versaoApp();
  const teste = !versao && ["localhost", "127.0.0.1"].includes(location.hostname);
  const numero = versao ? versao.replace(/^.*-v/, "") : teste ? await versaoDoArquivo() : "";
  if (!numero) return;
  $("versaoApp").textContent = `Versão ${numero}${teste ? " · teste" : ""}`;
  $("versaoApp").hidden = false;
}
mostrarVersao();

// No computador de desenvolvimento (localhost) o service worker fica DESLIGADO: senão ele entrega
// a cópia velha dos arquivos e as mudanças não aparecem com F5. Também apaga o que ficou de antes.
const DESENVOLVIMENTO = ["localhost", "127.0.0.1"].includes(location.hostname);
if (DESENVOLVIMENTO && "serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  if ("caches" in window) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
}

if (!DESENVOLVIMENTO && "serviceWorker" in navigator && location.protocol !== "file:") {
  // Quando uma versão nova do app assume, recarrega uma vez para mostrar as mudanças.
  // Na primeira instalação não há controle anterior, então não recarrega.
  if (navigator.serviceWorker.controller) {
    let recarregando = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (recarregando) return;
      recarregando = true;
      location.reload();
    });
  }
  navigator.serviceWorker
    .register("sw.js")
    .then((registro) => {
      // App instalado costuma ficar aberto em segundo plano: procura atualização ao voltar para ele.
      document.addEventListener("visibilitychange", () => {
        if (registro && document.visibilityState === "visible" && navigator.onLine) registro.update().catch(() => {});
      });
      return navigator.serviceWorker.ready;
    })
    .then(() => {
      $("capaOffline").hidden = false;
      mostrarVersao();
    })
    .catch(() => {
      // Sem service worker o app funciona normalmente, só não fica offline.
    });
}
