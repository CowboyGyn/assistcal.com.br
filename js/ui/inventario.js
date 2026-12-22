// Minha Fazenda: cartão 💰 Inventário do rebanho (script 80). Só o financeiro.
// - VER (sem internet, com a cópia do aparelho): por categoria, elite, sem valor, total, fotos e comparação.
// - DEFINIR VALORES, FECHAR FOTO e ANULAR FOTO: precisam de internet (vão direto ao banco, sem fila),
//   para nunca fechar uma foto com números velhos. Depois de cada um, baixa de novo e redesenha.
// Quem chama: fazenda.js (ligarInventario uma vez; desenharInventario a cada redesenho).
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";

// os mesmos nomes do Python (cadastrar_animal.CATEGORIAS), na mesma ordem
const CATEGORIAS = {
  bezerra_aleitamento: "bezerra aleitamento", bezerra_desmamada: "bezerra desmamada",
  novilha_recria: "novilha recria", novilha_apta: "novilha apta", novilha_prenhe: "novilha prenhe",
  vaca_lactacao: "vaca em lactação", vaca_seca: "vaca seca",
  bezerro_aleitamento: "bezerro aleitamento", bezerro_desmamado: "bezerro desmamado",
  macho_adulto: "macho adulto",
};
const ORDEM = Object.keys(CATEGORIAS);

let ctx = null; // { fazenda(), atualizar() }
let copia = null; // { valor, em }

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export function ligarInventario(opcoes) {
  ctx = opcoes;
  $("btnInvValores").addEventListener("click", abrirValores);
  $("btnInvValoresCancelar").addEventListener("click", () => { $("formInvValores").hidden = true; mostrarBotoes(); });
  $("formInvValores").addEventListener("submit", umDeCadaVez(gravarValores));
  $("btnInvFoto").addEventListener("click", umDeCadaVez(fecharFoto));
  $("invFotos").addEventListener("click", umDeCadaVez(anularFoto));
  for (const id of ["invComparaA", "invComparaB"]) $(id).addEventListener("change", desenharComparacao);
}

export function desenharInventario(c) {
  copia = c?.valor?.financeiro ? c : null;
  $("fazendaInventario").hidden = !copia;
  if (!copia) return;
  const inv = copia.valor;
  $("invSituacao").textContent = `Hoje no aparelho: cópia de ${quando(copia.em)}. Valor de cada animal = valor médio da categoria (ou o próprio, se for elite).`;
  const linhas = [...inv.categorias].sort((a, b) => ORDEM.indexOf(a.categoria) - ORDEM.indexOf(b.categoria)).map((c) => `
    <tr><td>${escapar(CATEGORIAS[c.categoria] ?? c.categoria)}</td><td class="num">${c.animais}</td>
      <td class="num">${c.valor == null ? "—" : brl(c.valor)}</td><td class="num">${c.total == null ? "—" : brl(c.total)}</td>
      <td>${c.vale_desde ? dataBr(c.vale_desde) : "⚠️ sem valor"}</td></tr>`).join("");
  const elite = inv.elite.map((e) => `
    <tr><td>⭐ ${escapar(e.nome || e.brinco || "")}</td><td class="num">1</td><td class="num">${brl(e.valor)}</td>
      <td class="num">${brl(e.valor)}</td><td>${dataBr(e.valor_elite_em)}${e.vencido ? " ⚠️ avaliação com mais de 1 ano" : ""}${e.motivo ? ` (${escapar(e.motivo)})` : ""}</td></tr>`).join("");
  $("invTabela").innerHTML = `<div class="relat-rolar"><table class="tabela-relat">
    <thead><tr><th>Categoria</th><th class="num">Animais</th><th class="num">Valor (R$)</th><th class="num">Total (R$)</th><th>Vale desde</th></tr></thead>
    <tbody>${linhas}${elite}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${inv.animais}</td><td></td><td class="num">${brl(inv.total)}</td><td></td></tr></tfoot>
    </table></div>`;
  $("invAviso").innerHTML = inv.sem_valor.length
    ? `⚠️ Sem valor definido (entram com R$ 0): <b>${inv.sem_valor.map((c) => escapar(CATEGORIAS[c] ?? c)).join(", ")}</b>. Use ✏️ Definir valores.`
    : "";
  desenharFotos();
  mostrarBotoes();
}

export function esconderInventario() {
  $("fazendaInventario").hidden = true;
}

function mostrarBotoes() {
  const editando = !$("formInvValores").hidden;
  $("btnInvValores").hidden = editando;
  $("btnInvFoto").hidden = editando;
}

// ---------- fotos e comparação ----------
function desenharFotos() {
  const fotos = copia.valor.fotos;
  $("invFotos").innerHTML = fotos.length
    ? `<ul class="inv-fotos">${fotos.map((f) => `<li><span class="ficha-data">${dataBr(f.data)}</span> nº ${f.id}: ${f.animais} animais, <b>R$ ${brl(f.total)}</b>${f.sem_valor ? ` (${f.sem_valor} sem valor)` : ""}${f.observacoes ? ` · ${escapar(f.observacoes)}` : ""} <button type="button" class="link" data-anular="${f.id}">Anular</button></li>`).join("")}</ul>`
    : `<p class="login-texto">Nenhuma foto guardada. 📸 Fechar a foto de hoje grava o inventário (ex.: fechamento do ano).</p>`;
  $("invComparar").hidden = fotos.length < 2;
  if (fotos.length < 2) return;
  const opcoes = (sel) => fotos.map((f) => `<option value="${f.id}" ${String(f.id) === sel ? "selected" : ""}>${dataBr(f.data)} (nº ${f.id})</option>`).join("");
  const a = $("invComparaA").value || String(fotos[fotos.length > 1 ? 1 : 0].id); // a mais antiga das duas últimas
  const b = $("invComparaB").value || String(fotos[0].id);
  $("invComparaA").innerHTML = opcoes(a);
  $("invComparaB").innerHTML = opcoes(b);
  desenharComparacao();
}

function desenharComparacao() {
  const fotos = copia?.valor.fotos ?? [];
  const a = fotos.find((f) => String(f.id) === $("invComparaA").value);
  const b = fotos.find((f) => String(f.id) === $("invComparaB").value);
  if (!a || !b) {
    $("invComparacao").innerHTML = "";
    return;
  }
  const vazio = { animais: 0, total: 0 };
  const dif = (x) => `${x > 0 ? "▲ " : x < 0 ? "▼ " : ""}${brl(x)}`;
  const linhas = ORDEM.map((cat) => {
    const x = a.por_categoria?.[cat] ?? vazio;
    const y = b.por_categoria?.[cat] ?? vazio;
    if (!x.animais && !y.animais) return "";
    return `<tr><td>${CATEGORIAS[cat]}</td><td class="num">${x.animais}</td><td class="num">${brl(x.total)}</td>
      <td class="num">${y.animais}</td><td class="num">${brl(y.total)}</td><td class="num">${dif(y.total - x.total)}</td></tr>`;
  }).join("");
  $("invComparacao").innerHTML = `<div class="relat-rolar"><table class="tabela-relat">
    <thead><tr><th>Categoria</th><th class="num" colspan="2">${dataBr(a.data)}</th><th class="num" colspan="2">${dataBr(b.data)}</th><th class="num">Diferença</th></tr></thead>
    <tbody>${linhas}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${a.animais}</td><td class="num">${brl(a.total)}</td><td class="num">${b.animais}</td><td class="num">${brl(b.total)}</td><td class="num">${dif(b.total - a.total)}</td></tr></tfoot>
    </table></div>`;
}

// ---------- ações que vão direto ao banco (precisam de internet) ----------
function semInternet() {
  if (navigator.onLine) return false;
  $("invMensagem").textContent = "📴 Sem internet: definir valores e fechar/anular foto vão direto ao banco. Tente com internet.";
  return true;
}

async function depois(texto) {
  $("invMensagem").textContent = texto;
  await ctx.atualizar(); // baixa o inventário de novo e redesenha
}

function abrirValores() {
  if (semInternet()) return;
  const inv = copia.valor;
  const atual = Object.fromEntries(inv.categorias.map((c) => [c.categoria, c.valor]));
  for (const v of inv.valores) if (!(v.categoria in atual)) atual[v.categoria] = v.valor; // último valor de quem hoje não tem animal
  const form = $("formInvValores");
  form.elements.vale_desde.value = hojeIso();
  form.elements.observacoes.value = "";
  $("invCampos").innerHTML = ORDEM.map((cat) => `
    <label class="campo"><span>${CATEGORIAS[cat]}${atual[cat] != null ? ` (hoje R$ ${brl(atual[cat])})` : " (sem valor)"}</span>
      <input name="v_${cat}" type="text" inputmode="decimal" autocomplete="off" placeholder="vazio = não muda"></label>`).join("");
  $("invMensagem").textContent = "";
  form.hidden = false;
  mostrarBotoes();
}

async function gravarValores(e) {
  e.preventDefault();
  if (semInternet()) return;
  const form = e.target;
  const valores = {};
  for (const cat of ORDEM) {
    const v = lerDinheiro(form.elements[`v_${cat}`].value);
    if (Number.isNaN(v)) {
      $("invMensagem").textContent = `❌ Não entendi o valor de ${CATEGORIAS[cat]}. Ex.: 9000 ou 9.000,00`;
      return;
    }
    if (v != null) valores[cat] = v;
  }
  if (!Object.keys(valores).length) {
    $("invMensagem").textContent = "Nenhum valor digitado: nada para gravar.";
    return;
  }
  try {
    const n = await chamar("definir_valores_categoria", { p_fazenda_id: ctx.fazenda(), p_vale_desde: form.elements.vale_desde.value,
      p_valores: valores, p_observacoes: form.elements.observacoes.value.trim() || null });
    form.hidden = true;
    await depois(`✅ ${n} valor(es) gravado(s), valendo desde ${dataBr(form.elements.vale_desde.value)}.`);
  } catch (erro) {
    $("invMensagem").textContent = `❌ ${erro.message}`;
  }
}

async function fecharFoto() {
  if (semInternet()) return;
  const inv = copia.valor;
  const aviso = inv.sem_valor.length ? `\n\n⚠️ Sem valor (entram com R$ 0): ${inv.sem_valor.map((c) => CATEGORIAS[c] ?? c).join(", ")}.` : "";
  if (!confirm(`Fechar a FOTO do inventário de hoje?\n${inv.animais} animais, R$ ${brl(inv.total)} (pelos valores de agora no banco).${aviso}`)) return;
  const obs = prompt("Observação (opcional, ex.: fechamento do ano):", "");
  if (obs === null) return;
  try {
    const r = await chamar("fechar_inventario", { p_fazenda_id: ctx.fazenda(), p_observacoes: obs.trim() || null });
    await depois(`✅ Foto nº ${r.inventario_id}: ${r.animais} animais, R$ ${brl(r.total)}${r.sem_valor ? ` (${r.sem_valor} sem valor)` : ""}.`);
  } catch (erro) {
    $("invMensagem").textContent = `❌ ${erro.message}`;
  }
}

async function anularFoto(e) {
  const id = e.target.dataset?.anular;
  if (!id || semInternet()) return;
  const motivo = prompt(`Anular a foto nº ${id}? Diga o motivo:`, "");
  if (!motivo?.trim()) return;
  try {
    await chamar("anular_inventario", { p_inventario_id: Number(id), p_motivo: motivo.trim() });
    $("invComparaA").value = "";
    $("invComparaB").value = "";
    await depois(`✅ Foto nº ${id} anulada.`);
  } catch (erro) {
    $("invMensagem").textContent = `❌ ${erro.message}`;
  }
}
