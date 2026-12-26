// Minha Fazenda no computador (etapa H): em tela larga, fichário à esquerda com as seções e,
// à direita, só os cartões da seção escolhida. São os MESMOS cartões do celular (mesma cópia no
// aparelho, mesma fila). Cartão novo: pôr o id dele numa seção abaixo.
// No celular (24/12/2026): abre num MENU com os avisos (🔄 Sincronização primeiro, a fazenda,
// 🎤 Recado de voz, 💰 Despesas pendentes) + botões grandes das seções; tocar num botão mostra
// só os cartões dela, com "← Menu" no alto (o botão voltar do celular também volta).
import { $ } from "./comum.js";

const LARGO = matchMedia("(min-width: 1100px)");
const CHAVE = "minha-fazenda:aba-pc";
const CHAVE_CHEIA = "minha-fazenda:tela-cheia";

// a ordem dos cartões aqui é a ordem na tela do computador
export const SECOES = [
  { id: "inicio", nome: "🏠 Início", cartoes: ["fazendaCabeca", "fazendaSync", "fazendaVoz", "fazendaDocumento"] },
  { id: "consultas", nome: "❓ Consultas", cartoes: ["fazendaConsultas"] },
  { id: "leite", nome: "🥛 Leite", cartoes: ["fazendaLeiteDia", "fazendaLeiteLote", "formLeite", "fazendaLeite", "fazendaLeiteAnalise"] },
  { id: "rebanho", nome: "🐄 Rebanho", cartoes: ["fazendaRebanho", "fazendaColar", "fazendaManejo", "fazendaReproAnalise", "fazendaRecriaAnalise", "formEvento", "formAnimalNovo", "formSanidade"] },
  { id: "pastos", nome: "🌱 Pastos e lotes", cartoes: ["fazendaPastos", "fazendaPastosAnalise", "fazendaSolo", "fazendaLotes"] },
  { id: "dietas", nome: "🥗 Dietas", cartoes: ["fazendaDietasUso", "fazendaDieta", "fazendaAlimentos"] },
  { id: "financeiro", nome: "💰 Financeiro",
    cartoes: ["fazendaDespesas", "formDespesa", "fazendaGastos", "fazendaConciliacao", "fazendaPagamentos", "fazendaGerencial", "fazendaFinAnalise", "fazendaFluxo", "fazendaInventario", "fazendaCentros", "fazendaContas", "fazendaBens", "fazendaFamilia"] },
  { id: "planejamento", nome: "📅 Planejamento", cartoes: ["fazendaPlanejar", "fazendaPlanoExec"] },
  { id: "relatorios", nome: "📑 Relatórios", cartoes: ["fazendaRelatorios"] },
  { id: "conta", nome: "⚙️ Minha conta", cartoes: ["fazendaConta"] },
];

const painel = $("fazendaPainel");
const secaoDoCartao = new Map(SECOES.flatMap((s) => s.cartoes.map((c, i) => [c, { secao: s.id, ordem: i }])));
let abaAtual = lerAba();
let fichario = null;
let menuCel = null;   // botões do celular
let barraCel = null;  // "← Menu" + nome da seção
let secaoCel = null;  // null = menu

function lerAba() {
  try {
    return localStorage.getItem(CHAVE) || "inicio";
  } catch {
    return "inicio";
  }
}

function guardarAba() {
  try {
    localStorage.setItem(CHAVE, abaAtual);
  } catch {
    // só não lembra
  }
}

// seção sem nenhum cartão à mostra (ex.: Financeiro para quem não é do financeiro) some do fichário
function secaoTemCartao(secao) {
  return secao.cartoes.some((id) => {
    const c = $(id);
    return c && !c.hidden;
  });
}

// Tela cheia: esconde o fichário e a seção usa a largura toda (bom para relatórios e DRE)
function lerCheia() {
  try {
    return localStorage.getItem(CHAVE_CHEIA) === "1";
  } catch {
    return false;
  }
}
function telaCheia(ligar) {
  painel.classList.toggle("tela-cheia", ligar);
  const botao = fichario?.querySelector("[data-tela-cheia]");
  if (botao) {
    botao.textContent = ligar ? "↙ Sair da tela cheia (Esc)" : "⛶ Tela cheia";
    botao.title = ligar ? "Volta o menu das seções" : "Esconde o menu das seções e usa a tela toda";
  }
  try {
    if (ligar) localStorage.setItem(CHAVE_CHEIA, "1");
    else localStorage.removeItem(CHAVE_CHEIA);
  } catch {
    // só não lembra
  }
}

function desenharFichario() {
  if (!fichario) return;
  const visiveis = SECOES.filter(secaoTemCartao);
  if (!visiveis.some((s) => s.id === abaAtual) && visiveis.length) abaAtual = visiveis[0].id;
  for (const botao of fichario.querySelectorAll("[data-aba]")) {
    const s = SECOES.find((x) => x.id === botao.dataset.aba);
    botao.hidden = !visiveis.includes(s);
    botao.classList.toggle("ativa", s.id === abaAtual);
    botao.setAttribute("aria-current", s.id === abaAtual ? "page" : "false");
  }
  for (const filho of painel.children) {
    if (filho === fichario) continue;
    const lugar = secaoDoCartao.get(filho.id);
    filho.classList.toggle("fora-da-aba", !lugar || lugar.secao !== abaAtual);
    filho.style.order = lugar ? String(lugar.ordem) : "";
  }
}

function escolherAba(id, rolar = true) {
  abaAtual = id;
  guardarAba();
  desenharFichario();
  if (rolar) window.scrollTo({ top: 0 });
}

// ---------- celular: menu de botões ----------
// o que fica na tela do menu, nesta ordem ("menu" = os botões); a seção Início não tem botão
const TELA_MENU = ["fazendaSync", "fazendaCabeca", "fazendaVoz", "fazendaDocumento", "fazendaDespesas", "menu"];
const naSecaoCel = (secao) => secao.cartoes.filter((id) => id !== "fazendaCabeca");

function desenharCelular() {
  if (!menuCel || painel.classList.contains("pc")) return;
  const visiveis = SECOES.filter((s) => s.id !== "inicio" && naSecaoCel(s).some((id) => $(id) && !$(id).hidden));
  if (secaoCel && !visiveis.some((s) => s.id === secaoCel)) secaoCel = null;
  for (const botao of menuCel.querySelectorAll("[data-secao]")) {
    botao.hidden = !visiveis.some((s) => s.id === botao.dataset.secao);
  }
  const secao = SECOES.find((s) => s.id === secaoCel);
  barraCel.querySelector("strong").textContent = secao ? secao.nome : "";
  for (const filho of painel.children) {
    if (filho === fichario) continue;
    const noMenu = TELA_MENU.indexOf(filho === menuCel ? "menu" : filho.id);
    let mostra;
    if (filho === barraCel || filho.classList.contains("recolher-todos")) mostra = !!secao;
    else if (!secao) mostra = noMenu >= 0;
    else mostra = naSecaoCel(secao).includes(filho.id);
    filho.classList.toggle("fora-cel", !mostra);
    const ordem = secao ? naSecaoCel(secao).indexOf(filho.id) : noMenu;
    filho.style.order = filho === barraCel ? "-2" : filho.classList.contains("recolher-todos") ? "-1" : ordem >= 0 ? String(ordem) : "";
  }
}

function abrirSecaoCel(id, lembrar = true) {
  if (id && lembrar) history.pushState({ secaoCel: id }, ""); // o voltar do celular volta ao menu
  secaoCel = id;
  desenharCelular();
  window.scrollTo({ top: 0 });
}

function voltarAoMenu() {
  if (history.state?.secaoCel) history.back(); // o popstate abaixo mostra o menu
  else abrirSecaoCel(null);
}

function aplicarModo() {
  const pc = LARGO.matches;
  painel.classList.toggle("pc", pc);
  painel.classList.toggle("celular", !pc);
  if (pc) {
    for (const filho of painel.children) filho.classList.remove("fora-cel");
    desenharFichario();
  } else {
    for (const filho of painel.children) filho.style.order = "";
    desenharCelular();
  }
}

export function ligarComputador() {
  fichario = document.createElement("nav");
  fichario.className = "fichario-pc";
  fichario.setAttribute("aria-label", "Seções do Minha Fazenda");
  fichario.innerHTML = SECOES.map((s) => `<button type="button" class="aba-fichario" data-aba="${s.id}">${s.nome}</button>`).join("") +
    `<button type="button" class="btn-tela-cheia" data-tela-cheia></button>`;
  painel.prepend(fichario);

  // celular: menu de botões logo depois da cabeça + barra "← Menu" da seção aberta
  menuCel = document.createElement("nav");
  menuCel.className = "menu-cel";
  menuCel.setAttribute("aria-label", "Seções do Minha Fazenda");
  menuCel.innerHTML = SECOES.filter((s) => s.id !== "inicio")
    .map((s) => `<button type="button" class="botao-menu" data-secao="${s.id}">${s.nome}</button>`).join("");
  $("fazendaCabeca").after(menuCel);
  barraCel = document.createElement("div");
  barraCel.className = "barra-secao-cel";
  barraCel.innerHTML = `<button type="button" class="secundario" data-voltar>← Menu</button><strong></strong>`;
  menuCel.after(barraCel);
  menuCel.addEventListener("click", (e) => {
    const id = e.target.closest("[data-secao]")?.dataset.secao;
    if (id) abrirSecaoCel(id);
  });
  barraCel.querySelector("[data-voltar]").addEventListener("click", voltarAoMenu);
  window.addEventListener("popstate", (e) => {
    if (painel.classList.contains("pc")) return;
    secaoCel = e.state?.secaoCel || null;
    desenharCelular();
  });
  fichario.addEventListener("click", (e) => {
    if (e.target.closest("[data-tela-cheia]")) return telaCheia(!painel.classList.contains("tela-cheia"));
    const aba = e.target.closest("[data-aba]")?.dataset.aba;
    if (aba) escolherAba(aba);
  });
  // Esc sai da tela cheia (a não ser que esteja digitando num campo)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && painel.classList.contains("tela-cheia") && !e.target.closest("input, select, textarea")) telaCheia(false);
  });
  telaCheia(lerCheia());

  // atalho de um cartão para outro (ex.: Manejo → ficha no Rebanho): abre a seção do destino
  painel.addEventListener("fazenda:mostrar", (e) => {
    const lugar = secaoDoCartao.get(e.target.id);
    if (!lugar) return;
    if (painel.classList.contains("pc")) {
      if (lugar.secao !== abaAtual) escolherAba(lugar.secao, false);
    } else if (TELA_MENU.includes(e.target.id) && !secaoCel) {
      // já está à mostra no menu
    } else if (lugar.secao === "inicio") {
      if (secaoCel) voltarAoMenu();
    } else if (lugar.secao !== secaoCel) {
      if (history.state?.secaoCel) history.replaceState({ secaoCel: lugar.secao }, "");
      else history.pushState({ secaoCel: lugar.secao }, "");
      secaoCel = lugar.secao;
      desenharCelular();
    }
  });

  // os cartões aparecem e somem conforme o papel da pessoa e a fazenda: o fichário acompanha
  const vigia = new MutationObserver(() => {
    if (painel.classList.contains("pc")) desenharFichario();
    else desenharCelular();
  });
  for (const s of SECOES) for (const id of s.cartoes) if ($(id)) vigia.observe($(id), { attributes: true, attributeFilter: ["hidden"] });

  LARGO.addEventListener("change", aplicarModo);
  aplicarModo();
}
