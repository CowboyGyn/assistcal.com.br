// Minha Fazenda no computador (etapa H): em tela larga, fichário à esquerda com as seções e,
// à direita, só os cartões da seção escolhida. São os MESMOS cartões do celular (mesma cópia no
// aparelho, mesma fila); no celular nada muda. Cartão novo: pôr o id dele numa seção abaixo.
import { $ } from "./comum.js";

const LARGO = matchMedia("(min-width: 1100px)");
const CHAVE = "minha-fazenda:aba-pc";
const CHAVE_CHEIA = "minha-fazenda:tela-cheia";

// a ordem dos cartões aqui é a ordem na tela do computador
export const SECOES = [
  { id: "inicio", nome: "🏠 Início", cartoes: ["fazendaCabeca", "fazendaSync", "fazendaVoz"] },
  { id: "leite", nome: "🥛 Leite", cartoes: ["fazendaLeiteLote", "formLeite", "fazendaLeite", "fazendaLeiteAnalise"] },
  { id: "rebanho", nome: "🐄 Rebanho", cartoes: ["fazendaRebanho", "fazendaManejo", "fazendaReproAnalise", "fazendaRecriaAnalise", "formEvento", "formSanidade"] },
  { id: "pastos", nome: "🌱 Pastos e lotes", cartoes: ["fazendaPastos", "fazendaPastosAnalise", "fazendaSolo", "fazendaLotes"] },
  { id: "dietas", nome: "🥗 Dietas", cartoes: ["fazendaDietasUso", "fazendaDieta", "fazendaAlimentos"] },
  { id: "financeiro", nome: "💰 Financeiro",
    cartoes: ["fazendaDespesas", "formDespesa", "fazendaGastos", "fazendaGerencial", "fazendaFinAnalise", "fazendaFluxo", "fazendaInventario", "fazendaCentros"] },
  { id: "relatorios", nome: "📑 Relatórios", cartoes: ["fazendaRelatorios"] },
  { id: "conta", nome: "⚙️ Minha conta", cartoes: ["fazendaConta"] },
];

const painel = $("fazendaPainel");
const secaoDoCartao = new Map(SECOES.flatMap((s) => s.cartoes.map((c, i) => [c, { secao: s.id, ordem: i }])));
let abaAtual = lerAba();
let fichario = null;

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

function aplicarModo() {
  const pc = LARGO.matches;
  painel.classList.toggle("pc", pc);
  if (pc) desenharFichario();
  else for (const filho of painel.children) filho.style.order = "";
}

export function ligarComputador() {
  fichario = document.createElement("nav");
  fichario.className = "fichario-pc";
  fichario.setAttribute("aria-label", "Seções do Minha Fazenda");
  fichario.innerHTML = SECOES.map((s) => `<button type="button" class="aba-fichario" data-aba="${s.id}">${s.nome}</button>`).join("") +
    `<button type="button" class="btn-tela-cheia" data-tela-cheia></button>`;
  painel.prepend(fichario);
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
    if (!painel.classList.contains("pc")) return;
    const lugar = secaoDoCartao.get(e.target.id);
    if (lugar && lugar.secao !== abaAtual) escolherAba(lugar.secao, false);
  });

  // os cartões aparecem e somem conforme o papel da pessoa e a fazenda: o fichário acompanha
  const vigia = new MutationObserver(() => {
    if (painel.classList.contains("pc")) desenharFichario();
  });
  for (const s of SECOES) for (const id of s.cartoes) if ($(id)) vigia.observe($(id), { attributes: true, attributeFilter: ["hidden"] });

  LARGO.addEventListener("change", aplicarModo);
  aplicarModo();
}
