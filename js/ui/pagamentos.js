// Pagar, receber e transferir SEM extrato (script 98; funções do script 13):
//   parcelas em aberto (a pagar e a receber) -> pagar_parcela (conta + data)
//   transferir entre contas da fazenda        -> transferir
//   movimentos dos últimos 120 dias           -> estornar_movimento (com motivo)
// Ver funciona sem internet (cópia); mexer vai direto ao banco (precisa de internet).
// Só o financeiro (o banco confere em cada função).
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";

let h = null;
let copia = null;
let filtro = "pagar";

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");
const opcoesContas = (contas, escolhida) =>
  `<option value="">— escolha a conta —</option>` + contas.map((c) =>
    `<option value="${c.id}"${c.id === escolhida ? " selected" : ""}>${escapar(c.nome)} (saldo R$ ${brl(c.saldo)})</option>`).join("");

export function esconderPagamentos() {
  $("fazendaPagamentos").hidden = true;
}

export function desenharPagamentos(copiaFin) {
  if (!h) return;
  copia = copiaFin;
  const v = copia?.valor;
  const cartao = $("fazendaPagamentos");
  cartao.hidden = h.fazenda() == null || !v?.financeiro;
  if (cartao.hidden) return;

  const contas = v.contas || [];
  $("pagSituacao").textContent = !contas.length
    ? "Cadastre uma conta em 🏦 Contas financeiras para pagar, receber e transferir."
    : `Dados de ${h.quando(copia.em)}${navigator.onLine ? "" : " 📴 (pagar, receber e transferir precisam de internet)"}.`;
  $("btnTransferir").hidden = contas.length < 2;

  const parcelas = (v.parcelas || []).filter((p) => filtro === "todas" || p.tipo === filtro);
  const dia = v.hoje || hoje();
  const doc = (p) => (p.despesa_id ? `despesa nº ${p.despesa_id}` : `receita nº ${p.receita_id}`);
  $("pagParcelas").innerHTML = parcelas.length
    ? parcelas.map((p) => `<div class="animal">
        <div class="animal-linha"><strong>${p.vencimento < dia ? "⚠️ " : ""}${dataBr(p.vencimento)} · <span class="${p.tipo === "pagar" ? "negativo" : ""}">R$ ${brl(p.valor)}</span></strong>
          <span class="animal-cat">${p.tipo === "pagar" ? "a pagar" : "a receber"}${p.vencimento < dia ? " · vencida" : ""}</span></div>
        <span class="animal-cat">${escapar(p.quem || "")} · parcela ${p.numero} de ${p.total} · ${doc(p)}${p.forma ? ` · ${escapar(p.forma)}` : ""}</span>
        ${contas.length ? `<div class="san-botoes"><button type="button" class="link" data-pag="abrir" data-id="${p.id}">${p.tipo === "pagar" ? "💸 Pagar" : "💰 Receber"}</button></div>` : ""}
        <div class="conc-form" data-pag-form="${p.id}" hidden></div>
      </div>`).join("")
    : `<p class="login-texto">Nenhuma parcela ${filtro === "pagar" ? "a pagar" : filtro === "receber" ? "a receber" : ""} em aberto.</p>`;

  const movs = v.movimentos || [];
  const ativos = movs.filter((m) => m.status === "ativo");
  const estornados = movs.filter((m) => m.status !== "ativo");
  const linhaMov = (m) => `<div class="animal">
      <div class="animal-linha"><strong>${dataBr(m.data)} · <span class="${m.tipo === "saida" ? "negativo" : ""}">${m.tipo === "saida" ? "−" : "+"} R$ ${brl(m.valor)}</span></strong>
        <span class="animal-cat">${escapar(m.conta)}</span></div>
      <span class="animal-cat">${m.transferencia ? "🔁 " : ""}${escapar(m.descricao || "")}${m.quem ? ` · por ${escapar(m.quem)}` : ""}</span>
      ${m.status !== "ativo"
        ? `<span class="animal-cat">↩️ Estornado: ${escapar(m.motivo_estorno || "")}</span>`
        : m.conciliado
          ? `<span class="animal-cat">✅ Conciliado com o extrato (para estornar, desfaça antes na 🏦 Conciliação)</span>`
          : `<div class="san-botoes"><button type="button" class="link" data-pag="estornar" data-id="${m.id}">↩️ Estornar</button></div>`}
    </div>`;
  $("pagMovimentos").innerHTML = (ativos.length ? ativos.map(linhaMov).join("") : `<p class="login-texto">Nenhum movimento nos últimos 120 dias.</p>`)
    + (estornados.length ? `<details class="manejo"><summary>Estornados (${estornados.length})</summary>${estornados.map(linhaMov).join("")}</details>` : "");
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroPag") : $("okPag");
  el.textContent = texto;
  el.hidden = false;
  (erro ? $("okPag") : $("erroPag")).hidden = true;
}

async function executar(funcao, parametros) {
  if (!navigator.onLine) return mensagem("📴 Precisa de internet.", true);
  let resposta;
  try {
    resposta = await chamar(funcao, parametros);
  } catch (erro) {
    return mensagem(`❌ ${erro.message}`, true);
  }
  mensagem(`✅ ${typeof resposta === "string" ? resposta : "Feito."}`);
  await h.depoisDeMudar();
}

function abrirPagar(p) {
  const caixa = document.querySelector(`[data-pag-form="${p.id}"]`);
  if (!caixa.hidden) {
    caixa.hidden = true;
    return;
  }
  caixa.innerHTML = `
    <label class="campo"><span>${p.tipo === "pagar" ? "Pago pela conta" : "Recebido na conta"}</span>
      <select name="conta">${opcoesContas(copia.valor.contas, p.conta_prevista_id)}</select></label>
    <label class="campo"><span>Data</span><input name="data" type="date" value="${hoje()}" max="${hoje()}"></label>
    <button type="button" class="primario" data-pag="pagar" data-id="${p.id}">Confirmar</button>`;
  caixa.hidden = false;
}

export function ligarPagamentos(ajudantes) {
  h = ajudantes;
  $("pagFiltro").addEventListener("change", (e) => {
    filtro = e.target.value;
    desenharPagamentos(copia);
  });

  $("btnTransferir").addEventListener("click", () => {
    const f = $("formTransferir");
    f.hidden = !f.hidden;
    if (f.hidden) return;
    const contas = copia?.valor?.contas || [];
    f.elements.origem.innerHTML = opcoesContas(contas, null);
    f.elements.destino.innerHTML = opcoesContas(contas, null);
    f.elements.data.value = hoje();
    f.elements.data.max = hoje();
    f.elements.valor.value = "";
    f.elements.descricao.value = "";
  });
  $("btnTransferirCancelar").addEventListener("click", () => {
    $("formTransferir").hidden = true;
  });
  $("formTransferir").addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const f = $("formTransferir").elements;
    const origem = Number(f.origem.value);
    const destino = Number(f.destino.value);
    const valor = lerDinheiro(f.valor.value);
    if (!origem || !destino) return mensagem("Escolha a conta de origem e a de destino.", true);
    if (origem === destino) return mensagem("A origem e o destino são a mesma conta.", true);
    if (!valor || Number.isNaN(valor) || valor <= 0) return mensagem("Valor: escreva só o número (ex.: 1.500,00).", true);
    if (!f.data.value || f.data.value > hoje()) return mensagem("Data: hoje ou antes.", true);
    const nome = (id) => copia.valor.contas.find((c) => c.id === id)?.nome;
    if (!confirm(`Transferir R$ ${brl(valor)} de "${nome(origem)}" para "${nome(destino)}" em ${dataBr(f.data.value)}?`)) return;
    $("formTransferir").hidden = true;
    await executar("transferir", { p_origem: origem, p_destino: destino, p_data: f.data.value, p_valor: valor, p_descricao: f.descricao.value.trim() || null });
  }));

  $("fazendaPagamentos").addEventListener("click", umDeCadaVez(async (e) => {
    const botao = e.target.closest("[data-pag]");
    if (!botao) return;
    const id = Number(botao.dataset.id);
    const acao = botao.dataset.pag;
    if (acao === "abrir") return abrirPagar(copia.valor.parcelas.find((p) => p.id === id));
    if (acao === "pagar") {
      const p = copia.valor.parcelas.find((x) => x.id === id);
      const caixa = document.querySelector(`[data-pag-form="${id}"]`);
      const conta = Number(caixa.querySelector("[name=conta]").value);
      const data = caixa.querySelector("[name=data]").value;
      if (!conta) return mensagem("Escolha a conta.", true);
      if (!data || data > hoje()) return mensagem("Data: hoje ou antes.", true);
      const verbo = p.tipo === "pagar" ? "Pagar" : "Receber";
      if (!confirm(`${verbo} R$ ${brl(p.valor)} (${p.quem || "parcela " + p.numero}) em ${dataBr(data)}?`)) return;
      return executar("pagar_parcela", { p_parcela_id: id, p_conta_id: conta, p_data: data });
    }
    if (acao === "estornar") {
      const m = copia.valor.movimentos.find((x) => x.id === id);
      const extra = m.transferencia ? "\nÉ uma transferência: as DUAS contas são estornadas." : m.parcela_id ? "\nA parcela volta a ficar em aberto." : "";
      const motivo = prompt(`Estornar ${m.tipo === "saida" ? "−" : "+"} R$ ${brl(m.valor)} de ${dataBr(m.data)} (${m.descricao || ""})?${extra}\nNada é apagado: fica registrado quem estornou, quando e o motivo.\n\nMotivo:`);
      if (motivo == null) return;
      if (motivo.trim().length < 3) return mensagem("Escreva o motivo (pelo menos 3 letras).", true);
      return executar("estornar_movimento", { p_movimento_id: id, p_motivo: motivo.trim() });
    }
  }));
}
