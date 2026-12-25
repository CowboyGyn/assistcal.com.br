// Conciliação bancária (scripts 15, 95 e 96): cada linha do extrato do banco vira uma destas:
//   🔗 já está no sistema (movimento igual até 7 dias)       -> conciliar
//   💳 paga/recebe uma parcela em aberto do mesmo valor       -> conciliar_parcela
//   📝 só aparece no banco (tarifa, IOF, juros...)            -> lancar_pela_linha (conta + centro)
//   🔁 transferência para/de outra conta da fazenda           -> conciliar_transferencia
//   🚫 ignorar (com motivo)                                   -> ignorar_linha
// A IA já deixou a sugestão de conta/centro em cada linha quando o extrato chegou.
// Ver funciona sem internet (cópia); conciliar vai direto ao banco (precisa de internet).
// Só o financeiro (o banco confere em cada função).
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";

let h = null;
let copia = null;
let contasPlano = [];
let centros = [];
let extratoEscolhido = "";
let parcelasAbertas = []; // da cópia "financeiro" (script 98): para pagar com juros/desconto

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const opcoes = (lista, rotulo, valor, vazio) =>
  `<option value="">${escapar(vazio)}</option>` +
  lista.map((x) => `<option value="${escapar(String(x.valor))}"${String(x.valor) === String(valor ?? "") ? " selected" : ""}>${escapar(rotulo(x))}</option>`).join("");

export function esconderConciliacao() {
  $("fazendaConciliacao").hidden = true;
}

// copiaConc = cópia "conciliacao"; plano = cópia do plano (com os centros ativos da fazenda)
export function desenharConciliacao(copiaConc, plano, financeiro) {
  if (!h) return;
  copia = copiaConc;
  if (financeiro !== undefined) parcelasAbertas = financeiro?.valor?.parcelas || [];
  contasPlano = plano?.valor?.plano || [];
  centros = plano?.valor?.centros || [];
  const cartao = $("fazendaConciliacao");
  const v = copia?.valor;
  cartao.hidden = h.fazenda() == null || !v?.financeiro;
  if (cartao.hidden) return;

  const extratos = v.extratos || [];
  const linhas = v.linhas || [];
  const pendentes = linhas.filter((l) => l.situacao === "pendente");
  $("concSituacao").textContent = !extratos.length
    ? "Nenhum extrato ainda. Mande o extrato do banco (PDF) pelo 📎 Enviar documento ou pelo WhatsApp: a IA lê, confere o saldo e ele aparece aqui. A conta tem de estar cadastrada com o número em 🏦 Contas financeiras."
    : `${pendentes.length ? `${pendentes.length} linha(s) para conciliar.` : "🎉 Tudo conciliado."} Dados de ${h.quando(copia.em)}${navigator.onLine ? "" : " 📴 (conciliar precisa de internet)"}.`;

  const seletor = $("concExtrato");
  $("concExtratoCampo").hidden = extratos.length < 2;
  seletor.innerHTML = `<option value="">Todos os extratos</option>` + extratos.map((e) =>
    `<option value="${e.id}">${escapar(e.conta)}: ${dataBr(e.inicio)} a ${dataBr(e.fim)} (${e.pendentes} para conciliar)</option>`).join("");
  if (extratos.some((e) => String(e.id) === extratoEscolhido)) seletor.value = extratoEscolhido;
  else extratoEscolhido = "";

  const doExtrato = (l) => !extratoEscolhido || String(l.extrato_id) === extratoEscolhido;
  const abertas = pendentes.filter(doExtrato);
  const resolvidas = linhas.filter((l) => l.situacao !== "pendente" && doExtrato(l));
  $("concLista").innerHTML = abertas.map(linhaPendente).join("")
    + (resolvidas.length
      ? `<details class="manejo"><summary>Já resolvidas nos últimos 90 dias (${resolvidas.length})</summary>${resolvidas.map(linhaResolvida).join("")}</details>`
      : "");
}

function cabecalho(l) {
  const sinal = l.tipo === "entrada" ? "+" : "−";
  return `<div class="animal-linha"><strong>${dataBr(l.data)} · <span class="${l.tipo === "saida" ? "negativo" : ""}">${sinal} R$ ${brl(l.valor)}</span></strong>
      <span class="animal-cat">${l.tipo === "entrada" ? "entrada" : "saída"}</span></div>
    <span class="animal-cat">${escapar(l.descricao)}${l.documento ? ` · doc ${escapar(l.documento)}` : ""}</span>`;
}

function linhaPendente(l) {
  const botoes = [];
  for (const m of l.movimentos || []) {
    botoes.push(`<button type="button" class="secundario" data-conc="mov" data-linha="${l.id}" data-alvo="${m.id}">🔗 Já está no sistema: ${dataBr(m.data)} ${escapar(m.descricao || "")}</button>`);
  }
  for (const p of l.parcelas || []) {
    const doc = p.despesa_id ? `despesa nº ${p.despesa_id}` : `receita nº ${p.receita_id}`;
    botoes.push(`<button type="button" class="secundario" data-conc="parcela" data-linha="${l.id}" data-alvo="${p.id}">💳 ${l.tipo === "saida" ? "Paga" : "Recebe"} a parcela ${p.numero}${p.quem ? ` de ${escapar(p.quem)}` : ""} (${doc}, vence ${dataBr(p.vencimento)})</button>`);
  }
  const s = l.sugestao;
  let sugestao = "";
  if (s?.transferencia) {
    sugestao = `<p class="login-texto">💡 IA: <b>transferência</b> entre contas da fazenda${s.motivo ? ` (${escapar(s.motivo)})` : ""}</p>`;
  } else if (s?.conta_codigo) {
    sugestao = `<p class="login-texto">💡 IA: <b>${escapar(s.conta_codigo)} ${escapar(s.conta_nome || "")}</b>${s.centro_nome ? ` · ${escapar(s.centro_nome)}` : ""}${s.motivo ? ` (${escapar(s.motivo)})` : ""}</p>`;
    if (s.centro_id) {
      botoes.push(`<button type="button" class="primario" data-conc="sugestao" data-linha="${l.id}">✅ Lançar como a IA sugeriu</button>`);
    }
  }
  return `<div class="animal" data-linha-bloco="${l.id}">
      ${cabecalho(l)}
      ${sugestao}
      <div class="conc-botoes">${botoes.join("")}
        <button type="button" class="link" data-conc="outra" data-linha="${l.id}">Outra opção...</button></div>
      <div class="conc-form" data-form="${l.id}" hidden></div>
    </div>`;
}

function linhaResolvida(l) {
  const como = l.situacao === "conciliada"
    ? `✅ Conciliada${l.movimento ? `: ${escapar(l.movimento)}` : ""}`
    : `🚫 Ignorada: ${escapar(l.observacao || "")}`;
  return `<div class="animal">
      ${cabecalho(l)}
      <span class="animal-cat">${como}</span>
      <div class="san-botoes"><button type="button" class="link" data-conc="desfazer" data-linha="${l.id}">Desfazer</button></div>
    </div>`;
}

// formulário "Outra opção": lançar em outra conta, transferência ou ignorar
function abrirOutra(linha) {
  const caixa = document.querySelector(`[data-form="${linha.id}"]`);
  if (!caixa.hidden) {
    caixa.hidden = true;
    return;
  }
  const tipoPlano = linha.tipo === "saida" ? "despesa" : "receita";
  const contas = contasPlano.filter((c) => c.tipo === tipoPlano).map((c) => ({ valor: c.codigo, nome: `${c.codigo} ${c.nome}` }));
  const outras = (copia?.valor?.contas || []).filter((c) => !(copia.valor.extratos || []).some((e) => e.id === linha.extrato_id && e.conta_id === c.id))
    .map((c) => ({ valor: c.id, nome: c.nome }));
  const s = linha.sugestao || {};
  caixa.innerHTML = `
    <label class="campo"><span>O que é esta linha?</span>
      <select name="acao">
        <option value="lancar">📝 Lançar (tarifa, juros, débito automático...)</option>
        <option value="transferir"${s.transferencia ? " selected" : ""}>🔁 Transferência ${linha.tipo === "saida" ? "para" : "de"} outra conta da fazenda</option>
        <option value="diferenca">💳 Paga uma parcela com juros/multa ou desconto</option>
        <option value="ignorar">🚫 Ignorar (com motivo)</option>
      </select></label>
    <div data-acao="diferenca" hidden>
      <label class="campo"><span>A parcela (valor diferente do banco, até 50%)</span>
        <select name="parcela">${opcoes(parcelasDif(linha), (x) => x.nome, "", parcelasDif(linha).length ? "— escolha a parcela —" : "— nenhuma parcela em aberto parecida —")}</select></label>
      <p class="login-texto" data-dif-texto></p>
      <label class="campo"><span>Conta da diferença</span><select name="conta_dif"></select></label>
      <label class="campo"><span>Centro de custo</span>
        <select name="centro_dif">${opcoes(centros.map((c) => ({ valor: c.id, nome: c.nome })), (x) => x.nome, centros.find((c) => /pecu/i.test(c.nome))?.id, "— escolha o centro —")}</select></label>
    </div>
    <div data-acao="lancar">
      <label class="campo"><span>Conta (${tipoPlano})</span>
        <select name="conta">${opcoes(contas, (x) => x.nome, s.conta_codigo, "— escolha a conta —")}</select></label>
      <label class="campo"><span>Centro de custo</span>
        <select name="centro">${opcoes(centros.map((c) => ({ valor: c.id, nome: c.nome })), (x) => x.nome, s.centro_id, "— escolha o centro —")}</select></label>
      <label class="campo"><span>Descrição (opcional; vazio = a do banco)</span>
        <input name="descricao" type="text" maxlength="120" autocomplete="off"></label>
    </div>
    <div data-acao="transferir" hidden>
      <label class="campo"><span>A outra conta</span>
        <select name="outra">${opcoes(outras, (x) => x.nome, "", outras.length ? "— escolha a conta —" : "— nenhuma outra conta cadastrada —")}</select></label>
    </div>
    <div data-acao="ignorar" hidden>
      <label class="campo"><span>Motivo</span>
        <input name="motivo" type="text" maxlength="200" autocomplete="off" placeholder="ex.: lançamento de teste do banco"></label>
    </div>
    <button type="button" class="primario" data-conc="confirmar" data-linha="${linha.id}">Salvar</button>`;
  caixa.hidden = false;
  mostrarAcao(caixa);
  caixa.querySelector("[name=acao]").addEventListener("change", () => mostrarAcao(caixa));
  caixa.querySelector("[name=parcela]").addEventListener("change", () => ajustarDiferenca(caixa, linha));
}

// parcelas em aberto do mesmo tipo com valor diferente, até 50% da parcela (a regra do banco)
function parcelasDif(linha) {
  const tipo = linha.tipo === "saida" ? "pagar" : "receber";
  return parcelasAbertas
    .filter((p) => p.tipo === tipo && Number(p.valor) !== Number(linha.valor)
      && Math.abs(Number(linha.valor) - Number(p.valor)) <= Number(p.valor) * 0.5)
    .sort((a, b) => Math.abs(Number(linha.valor) - Number(a.valor)) - Math.abs(Number(linha.valor) - Number(b.valor)))
    .map((p) => ({ valor: p.id, nome: `R$ ${brl(p.valor)} · ${p.quem || ""} · parcela ${p.numero} (${p.despesa_id ? `despesa nº ${p.despesa_id}` : `receita nº ${p.receita_id}`}, vence ${dataBr(p.vencimento)})` }));
}

// escolheu a parcela: diz se a diferença é despesa ou receita e mostra só as contas desse tipo
function ajustarDiferenca(caixa, linha) {
  const p = parcelasAbertas.find((x) => x.id === Number(caixa.querySelector("[name=parcela]").value));
  const texto = caixa.querySelector("[data-dif-texto]");
  const conta = caixa.querySelector("[name=conta_dif]");
  if (!p) {
    texto.textContent = "";
    conta.innerHTML = "";
    return;
  }
  const dif = Number(linha.valor) - Number(p.valor);
  const ehDespesa = (linha.tipo === "saida") === (dif > 0);
  const sugerida = linha.tipo === "saida" ? (dif > 0 ? "2.07.03.03" : "1.03.02") : (dif > 0 ? "1.03.01" : "");
  texto.textContent = `Diferença de R$ ${brl(Math.abs(dif))}: ${dif > 0 ? "a mais" : "a menos"} que a parcela, vira ${ehDespesa ? "DESPESA (ex.: juros, multa)" : "RECEITA (ex.: desconto recebido)"}.`;
  const lista = contasPlano.filter((c) => c.tipo === (ehDespesa ? "despesa" : "receita")).map((c) => ({ valor: c.codigo, nome: `${c.codigo} ${c.nome}` }));
  conta.innerHTML = opcoes(lista, (x) => x.nome, sugerida, "— escolha a conta —");
}

function mostrarAcao(caixa) {
  const acao = caixa.querySelector("[name=acao]").value;
  caixa.querySelectorAll("[data-acao]").forEach((el) => {
    el.hidden = el.dataset.acao !== acao;
  });
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroConc") : $("okConc");
  el.textContent = texto;
  el.hidden = false;
  (erro ? $("okConc") : $("erroConc")).hidden = true;
}

async function executar(funcao, parametros) {
  if (!navigator.onLine) return mensagem("📴 Precisa de internet para conciliar.", true);
  let resposta;
  try {
    resposta = await chamar(funcao, parametros);
  } catch (erro) {
    return mensagem(`❌ ${erro.message}`, true);
  }
  mensagem(`✅ ${typeof resposta === "string" ? resposta : "Feito."}`);
  await h.depoisDeMudar();
}

export function ligarConciliacao(ajudantes) {
  h = ajudantes;
  $("concExtrato").addEventListener("change", (e) => {
    extratoEscolhido = e.target.value;
    desenharConciliacao(copia, { valor: { plano: contasPlano, centros } });
  });

  $("concLista").addEventListener("click", umDeCadaVez(async (e) => {
    const botao = e.target.closest("[data-conc]");
    if (!botao) return;
    const id = Number(botao.dataset.linha);
    const linha = (copia?.valor?.linhas || []).find((l) => l.id === id);
    if (!linha) return;
    const acao = botao.dataset.conc;
    const alvo = Number(botao.dataset.alvo);
    const valor = `R$ ${brl(linha.valor)} de ${dataBr(linha.data)}`;

    if (acao === "outra") return abrirOutra(linha);
    if (acao === "mov") {
      return executar("conciliar", { p_linha_id: id, p_movimento_id: alvo });
    }
    if (acao === "parcela") {
      if (!confirm(`${linha.tipo === "saida" ? "Pagar" : "Receber"} a parcela com esta linha do banco (${valor})?\nA parcela fica ${linha.tipo === "saida" ? "paga" : "recebida"} nesta data e a linha conciliada.`)) return;
      return executar("conciliar_parcela", { p_linha_id: id, p_parcela_id: alvo });
    }
    if (acao === "sugestao") {
      const s = linha.sugestao;
      if (!confirm(`Lançar ${valor} em ${s.conta_codigo} ${s.conta_nome} · ${s.centro_nome}?\nVira ${linha.tipo === "saida" ? "despesa" : "receita"} APROVADA, paga e conciliada.`)) return;
      return executar("lancar_pela_linha", { p_linha_id: id, p_conta_codigo: s.conta_codigo, p_centro_custo_id: s.centro_id, p_descricao: null });
    }
    if (acao === "desfazer") {
      if (!confirm(`Desfazer a conciliação desta linha (${valor})?\nA linha volta a ficar pendente. O lançamento que foi feito (despesa, parcela paga, transferência) CONTINUA: se ele estava errado, estorne pelo financeiro.`)) return;
      return executar("desfazer_conciliacao", { p_linha_id: id });
    }
    if (acao === "confirmar") {
      const caixa = document.querySelector(`[data-form="${id}"]`);
      const campo = (n) => caixa.querySelector(`[name=${n}]`).value.trim();
      const escolha = campo("acao");
      if (escolha === "lancar") {
        if (!campo("conta") || !campo("centro")) return mensagem("Escolha a conta e o centro de custo.", true);
        return executar("lancar_pela_linha", {
          p_linha_id: id, p_conta_codigo: campo("conta"), p_centro_custo_id: Number(campo("centro")), p_descricao: campo("descricao") || null,
        });
      }
      if (escolha === "transferir") {
        if (!campo("outra")) return mensagem("Escolha a outra conta (cadastre em 🏦 Contas financeiras se ela não está na lista).", true);
        return executar("conciliar_transferencia", { p_linha_id: id, p_outra_conta: Number(campo("outra")) });
      }
      if (escolha === "diferenca") {
        if (!campo("parcela")) return mensagem("Escolha a parcela.", true);
        if (!campo("conta_dif") || !campo("centro_dif")) return mensagem("Escolha a conta e o centro da diferença.", true);
        if (!confirm("Pagar a parcela com esta linha do banco e lançar a diferença na conta escolhida?")) return;
        return executar("conciliar_parcela_diferenca", {
          p_linha_id: id, p_parcela_id: Number(campo("parcela")), p_conta_codigo: campo("conta_dif"), p_centro_custo_id: Number(campo("centro_dif")),
        });
      }
      if (campo("motivo").length < 3) return mensagem("Escreva o motivo (pelo menos 3 letras).", true);
      return executar("ignorar_linha", { p_linha_id: id, p_motivo: campo("motivo") });
    }
  }));
}
