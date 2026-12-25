// Contas financeiras da fazenda (script 94): banco, poupança, caixa, cartão de crédito,
// cooperativa/laticínio. O financeiro (dono, gerente, técnico financeiro ou admin) cadastra,
// corrige e inativa (com motivo; nunca apaga). Conta com movimento: o banco não deixa trocar o
// saldo inicial, a data dele nem o tipo (aí inativa e cadastra outra).
// Vai direto ao banco, sem fila (precisa de internet): a conta tem que existir no banco antes
// de ser escolhida numa parcela.
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";

export const TIPOS_CONTA = {
  conta_corrente: "Conta corrente",
  poupanca: "Poupança",
  caixa: "Caixa (dinheiro em mãos)",
  cartao_credito: "Cartão de crédito",
  cooperativa: "Cooperativa / laticínio",
};

let h = null;
let lista = [];

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => new Date().toLocaleDateString("sv-SE"); // aaaa-mm-dd no fuso do aparelho

// "-1.234,56" também vale (conta que começou devendo, cartão)
function lerSaldo(texto) {
  const t = String(texto ?? "").trim();
  const negativo = /^-/.test(t);
  const v = lerDinheiro(t.replace(/^-/, ""));
  if (v == null || Number.isNaN(v)) return v;
  return negativo ? -v : v;
}

export function desenharContas(cadastros, gerencial) {
  if (!h) return;
  const c = cadastros?.valor;
  lista = c?.contas || [];
  const cartao = $("fazendaContas");
  cartao.hidden = !c?.podeConta || h.fazenda() == null;
  if (cartao.hidden) return;
  if (!c.contas) {
    $("contasLista").innerHTML = `<p class="login-texto">Sincronize para ver as contas.</p>`;
    return;
  }
  const saldos = new Map((gerencial?.valor.saldos || []).map((s) => [s.id, Number(s.saldo_atual)]));
  const banco = (x) => [x.instituicao, x.agencia && `ag. ${x.agencia}`, x.numero && `conta ${x.numero}`].filter(Boolean).join(" · ");
  const linha = (x) => `<div class="animal">
      <div class="animal-linha"><strong>${escapar(x.nome)}</strong>
        <span class="animal-cat">${escapar(TIPOS_CONTA[x.tipo] || x.tipo)}</span></div>
      <span class="animal-cat">${[
        banco(x) && escapar(banco(x)),
        x.tipo === "cartao_credito" && `fecha dia ${x.dia_fechamento}, vence dia ${x.dia_vencimento}`,
        `saldo inicial R$ ${brl(x.saldo_inicial)} em ${dataBr(x.data_saldo_inicial)}`,
        x.ativa && saldos.has(x.id) && `<b>saldo hoje R$ ${brl(saldos.get(x.id))}</b>`,
      ].filter(Boolean).join(" · ")}</span>
      ${x.ativa
        ? `<div class="san-botoes"><button type="button" class="link" data-conta-corrigir="${x.id}">Corrigir</button>
           <button type="button" class="link" data-conta-inativar="${x.id}">Inativar</button></div>`
        : `<span class="animal-cat">Inativa em ${dataBr(x.inativada_em)}: ${escapar(x.motivo_inativacao || "")}</span>`}
    </div>`;
  const ativas = lista.filter((x) => x.ativa);
  const inativas = lista.filter((x) => !x.ativa);
  $("contasLista").innerHTML = (ativas.length ? ativas.map(linha).join("") : `<p class="login-texto">Nenhuma conta cadastrada ainda.</p>`)
    + (inativas.length ? `<details class="manejo"><summary>Inativas (${inativas.length})</summary>${inativas.map(linha).join("")}</details>` : "");
}

// mostra só os campos do tipo escolhido
function ajustarTipo() {
  const f = $("formConta");
  const tipo = f.elements.tipo.value;
  f.querySelectorAll("[data-conta-para]").forEach((el) => {
    el.hidden = !el.dataset.contaPara.split(" ").includes(tipo);
  });
}

function abrirForm(conta) {
  const f = $("formConta");
  const e = f.elements;
  f.hidden = false;
  e.id.value = conta?.id ?? "";
  e.nome.value = conta?.nome ?? "";
  e.tipo.value = conta?.tipo ?? "conta_corrente";
  e.instituicao.value = conta?.instituicao ?? "";
  e.agencia.value = conta?.agencia ?? "";
  e.numero.value = conta?.numero ?? "";
  e.saldo_inicial.value = conta ? brl(conta.saldo_inicial) : "";
  e.data_saldo_inicial.value = conta?.data_saldo_inicial ?? hoje();
  e.data_saldo_inicial.max = hoje();
  e.dia_fechamento.value = conta?.dia_fechamento ?? "";
  e.dia_vencimento.value = conta?.dia_vencimento ?? "";
  $("tituloConta").textContent = conta ? `Corrigir: ${conta.nome}` : "Nova conta";
  $("avisoContaCorrigir").hidden = !conta;
  $("erroConta").hidden = true;
  ajustarTipo();
  e.nome.focus();
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroConta") : $("okConta");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroConta").hidden = true;
}

export function ligarContas(ajudantes) {
  h = ajudantes;
  $("btnNovaConta").addEventListener("click", () => {
    $("okConta").hidden = true;
    abrirForm(null);
  });
  $("btnContaCancelar").addEventListener("click", () => {
    $("formConta").hidden = true;
  });
  $("formConta").elements.tipo.addEventListener("change", ajustarTipo);

  $("formConta").addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = $("formConta").elements;
    const tipo = e.tipo.value;
    const nome = e.nome.value.trim().replace(/\s+/g, " ");
    if (nome.length < 2) return mensagem("Escreva o nome da conta (ex.: Sicoob conta corrente).", true);
    const saldo = e.saldo_inicial.value.trim() === "" ? 0 : lerSaldo(e.saldo_inicial.value);
    if (saldo == null || Number.isNaN(saldo)) return mensagem("Saldo inicial: escreva só o valor (ex.: 1.234,56; devendo: -1.234,56).", true);
    if (!e.data_saldo_inicial.value) return mensagem("Informe a data do saldo inicial.", true);
    if (e.data_saldo_inicial.value > hoje()) return mensagem("A data do saldo inicial não pode ser no futuro.", true);
    const dados = {
      nome, tipo,
      instituicao: e.instituicao.value.trim(),
      agencia: tipo === "caixa" ? "" : e.agencia.value.trim(),
      numero: tipo === "caixa" ? "" : e.numero.value.trim(),
      saldo_inicial: saldo,
      data_saldo_inicial: e.data_saldo_inicial.value,
    };
    if (tipo === "cartao_credito") {
      const fecha = Number(e.dia_fechamento.value);
      const vence = Number(e.dia_vencimento.value);
      const dia = (d) => Number.isInteger(d) && d >= 1 && d <= 31;
      if (!dia(fecha) || !dia(vence)) return mensagem("Cartão: informe o dia do fechamento e o do vencimento (1 a 31).", true);
      Object.assign(dados, { dia_fechamento: fecha, dia_vencimento: vence });
    }
    if (e.id.value) dados.id = Number(e.id.value);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para cadastrar ou mudar contas.", true);
    try {
      await chamar("salvar_conta_financeira", { p_fazenda_id: h.fazenda(), p_dados: dados });
    } catch (erro) {
      const msg = /duplicate|contas_financeiras_nome_ativa/i.test(erro.message) ? `Já existe uma conta ativa chamada "${nome}" nesta fazenda.` : erro.message;
      return mensagem(`❌ ${msg}`, true);
    }
    $("formConta").hidden = true;
    mensagem(`✅ Conta "${nome}" ${dados.id ? "corrigida" : "cadastrada"}.`);
    await h.depoisDeMudar();
  }));

  $("contasLista").addEventListener("click", umDeCadaVez(async (ev) => {
    const corrigir = Number(ev.target.dataset?.contaCorrigir);
    if (corrigir) return abrirForm(lista.find((x) => x.id === corrigir));
    const inativar = Number(ev.target.dataset?.contaInativar);
    if (!inativar) return;
    const conta = lista.find((x) => x.id === inativar);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para inativar.", true);
    const motivo = prompt(`Inativar a conta "${conta.nome}"?\nEla some das listas e do saldo total; os pagamentos já feitos nela continuam no histórico. Fica registrado quem inativou e quando.\n\nMotivo:`);
    if (motivo == null) return;
    if (motivo.trim().length < 3) return mensagem("Escreva o motivo (pelo menos 3 letras).", true);
    let resposta;
    try {
      resposta = await chamar("inativar_conta_financeira", { p_conta_id: inativar, p_motivo: motivo.trim() });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    const avisos = resposta?.avisos || [];
    mensagem(`✅ Conta "${conta.nome}" inativada.${avisos.length ? ` ⚠️ ${avisos.join(" ")}` : ""}`);
    await h.depoisDeMudar();
  }));
}
