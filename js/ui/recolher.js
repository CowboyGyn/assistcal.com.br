// Cartões do Minha Fazenda que se recolhem: tocar no título abre ou fecha.
// Cada aparelho lembra quais ficaram abertos (localStorage). Na 1ª vez, só a
// 🔄 Sincronização fica aberta (ela avisa o que espera subir e o que foi recusado).
import { $ } from "./comum.js";

const CHAVE = "minha-fazenda:abertos";
const PADRAO = ["fazendaSync"];
const CARTAO = "#fazendaPainel > .cartao[id]";
// avisos que ficam sempre abertos (decisão do Weder, 24/12/2026; ❓ Consultas em 26/12/2026): não se recolhem
const SEMPRE_ABERTOS = new Set(["fazendaSync", "fazendaVoz", "fazendaDocumento", "fazendaDespesas", "fazendaConsultas"]);
let abertos = new Set(PADRAO);

function lerAbertos() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(v) ? new Set(v) : new Set(PADRAO);
  } catch {
    return new Set(PADRAO);
  }
}

function guardar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify([...abertos]));
  } catch {
    // sem espaço ou bloqueado: só não lembra
  }
}

function cartoes() {
  return [...document.querySelectorAll(CARTAO)].filter((c) => !SEMPRE_ABERTOS.has(c.id));
}

// o título é o <strong> do alto do cartão (direto ou dentro da linha .rebanho-topo)
function tituloDe(cartao) {
  return cartao.querySelector(":scope > strong, :scope > .rebanho-topo > strong");
}

function aplicar(cartao, aberto) {
  cartao.classList.toggle("recolhido", !aberto);
  tituloDe(cartao)?.setAttribute("aria-expanded", String(aberto));
}

function marcar(cartao, aberto) {
  if (aberto) abertos.add(cartao.id);
  else abertos.delete(cartao.id);
  aplicar(cartao, aberto);
}

// abre o cartão onde o elemento está (se estiver fechado)
export function abrirCartaoDe(el) {
  const cartao = el?.closest(CARTAO);
  if (!cartao || !cartao.classList.contains("recolhido")) return;
  marcar(cartao, true);
  guardar();
}

// abre o cartão e leva a tela até o elemento (atalhos de um cartão para outro)
export function irPara(el, opcoes) {
  if (!el) return;
  // no computador (js/ui/computador.js) o cartão pode estar noutra seção do fichário
  el.closest(CARTAO)?.dispatchEvent(new CustomEvent("fazenda:mostrar", { bubbles: true }));
  abrirCartaoDe(el);
  el.scrollIntoView(opcoes);
}

export function ligarRecolher() {
  abertos = lerAbertos();
  for (const cartao of cartoes()) {
    const titulo = tituloDe(cartao);
    if (!titulo) continue;
    titulo.classList.add("cartao-abrir");
    titulo.setAttribute("role", "button");
    titulo.tabIndex = 0;
    aplicar(cartao, abertos.has(cartao.id));
    const trocar = () => {
      // desde 26/12/2026 também recolhe no computador (pedido do Weder: mais fácil de entender cada aba)
      marcar(cartao, cartao.classList.contains("recolhido"));
      guardar();
    };
    titulo.addEventListener("click", trocar);
    titulo.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        trocar();
      }
    });
  }
  $("btnAbrirTodos").addEventListener("click", () => {
    for (const c of cartoes()) if (tituloDe(c)) marcar(c, true);
    guardar();
  });
  $("btnFecharTodos").addEventListener("click", () => {
    for (const c of cartoes()) if (tituloDe(c)) marcar(c, false);
    guardar();
  });
}
