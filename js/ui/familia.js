// Mão de obra da família (script 106): o trabalho de quem é da família e não recebe salário
// lançado. Não sai do caixa, mas entra no COT pelo que a fazenda pagaria a um empregado igual.
// Só o financeiro vê (nome e valor são dados pessoais). Ver funciona sem internet (cópia);
// cadastrar, reajustar e encerrar vão direto ao banco, sem fila.
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";
import { somaRateio } from "../fazenda/bens.js";

let h = null;
let copia = null;
let centros = [];

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");
const lerNum = (t) => {
  const s = String(t ?? "").trim();
  if (!s) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
};

// o valor que vale hoje (os valores vêm do mais novo para o mais antigo); senão o 1º futuro
const valorDeHoje = (p) => p.valores.find((v) => v.vale_desde <= hoje()) || p.valores[p.valores.length - 1];
const textoRateio = (r) => (r || []).map((x) => `${escapar(x.centro)} ${num(x.pct)}%`).join(", ");

export function desenharFamilia(familia, plano) {
  if (!h) return;
  const cartao = $("fazendaFamilia");
  copia = familia?.valor || null;
  centros = plano?.valor.centros || [];
  cartao.hidden = !copia?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  $("btnNovaPessoaFamilia").hidden = !copia.pode;
  $("familiaSituacao").textContent = `Valores de ${h.quando(familia.em)}. Precisa de internet para cadastrar ou mudar.`;

  const mes = copia.mes || [];
  const total = mes.reduce((s, m) => s + Number(m.valor), 0);
  $("familiaMes").innerHTML = mes.length
    ? `<p class="login-texto"><b>Este mês: R$ ${brl(total)}</b> (${mes.map((m) => `${escapar(m.centro)} R$ ${brl(m.valor)}`).join(" · ")}). Mês com entrada ou saída no meio conta só os dias trabalhados.</p>`
    : "";

  const pessoas = copia.pessoas || [];
  const linha = (p) => {
    const v = valorDeHoje(p);
    const futuro = v && v.vale_desde > hoje();
    const historico = p.valores.length > 1
      ? `<details class="manejo"><summary>Valores anteriores (${p.valores.length - 1})</summary>${p.valores.filter((x) => x !== v).map((x) =>
          `<span class="animal-cat">desde ${dataBr(x.vale_desde)}: R$ ${brl(x.valor_mes)} · ${textoRateio(x.rateio)}${x.observacao ? ` · ${escapar(x.observacao)}` : ""}</span>`).join("<br>")}</details>`
      : "";
    return `<div class="animal">
        <div class="animal-linha"><strong>${escapar(p.nome)}</strong>${p.funcao ? `<span class="animal-cat">${escapar(p.funcao)}</span>` : ""}</div>
        <div class="animal-cat">${p.fim ? `trabalhou de ${dataBr(p.inicio)} a ${dataBr(p.fim)}: ${escapar(p.motivo_fim || "")}` : `trabalha desde ${dataBr(p.inicio)}`}</div>
        ${v ? `<div class="animal-cat"><b>R$ ${brl(v.valor_mes)} por mês</b> ${futuro ? "a partir de" : "desde"} ${dataBr(v.vale_desde)} · ${textoRateio(v.rateio)}</div>` : ""}
        ${historico}
        ${!p.fim && copia.pode
          ? `<div class="san-botoes"><button type="button" class="link" data-familia-valor="${p.id}">Reajuste / nova divisão</button>
             <button type="button" class="link" data-familia-corrigir="${p.id}">Corrigir</button>
             <button type="button" class="link" data-familia-fim="${p.id}">Saiu</button></div>` : ""}
      </div>`;
  };
  const ativas = pessoas.filter((p) => !p.fim);
  const sairam = pessoas.filter((p) => p.fim);
  $("familiaLista").innerHTML = (ativas.length ? ativas.map(linha).join("")
    : `<p class="login-texto">Ninguém da família cadastrado. Se o pai, a mãe ou um filho trabalha na fazenda sem salário lançado, cadastre aqui.</p>`)
    + (sairam.length ? `<details class="manejo"><summary>Já saíram (${sairam.length})</summary>${sairam.map(linha).join("")}</details>` : "");
}

// ---------- divisão por centro (mesma tela do inventário de recursos) ----------
function linhaRateio(centroId, pct) {
  const opcoes = centros.map((c) => `<option value="${c.id}"${c.id === centroId ? " selected" : ""}>${escapar(c.nome)}</option>`).join("");
  return `<div class="revisar-linha fam-rateio">
      <label class="campo"><span>Centro de custo</span><select name="rateio_centro">${opcoes}</select></label>
      <label class="campo"><span>%</span><input name="rateio_pct" type="text" inputmode="decimal" value="${pct ?? ""}" autocomplete="off"></label>
      <button type="button" class="link" data-rateio-tirar>Tirar</button>
    </div>`;
}
const lerRateio = () => [...$("familiaRateio").querySelectorAll(".fam-rateio")].map((l) => ({
  centro_custo_id: Number(l.querySelector("[name=rateio_centro]").value),
  pct: lerNum(l.querySelector("[name=rateio_pct]").value),
}));
function mostrarSoma() {
  const soma = somaRateio(lerRateio());
  $("familiaSomaRateio").textContent = `Soma: ${num(soma)}%${soma === 100 ? " ✓" : " (tem de dar 100%)"}`;
}

// modo: "nova" (pessoa + 1º valor), "corrigir" (só a pessoa), "valor" (reajuste/divisão nova)
function abrirForm(modo, pessoa) {
  const f = $("formFamilia");
  const e = f.elements;
  f.hidden = false;
  $("formFamiliaFim").hidden = true;
  f.dataset.modo = modo;
  e.id.value = pessoa?.id ?? "";
  e.nome.value = pessoa?.nome ?? "";
  e.funcao.value = pessoa?.funcao ?? "";
  e.inicio.value = pessoa?.inicio ?? "";
  e.inicio.max = hoje();
  e.motivo.value = "";
  const v = pessoa ? valorDeHoje(pessoa) : null;
  e.valor_mes.value = modo === "valor" && v ? brl(v.valor_mes) : "";
  e.vale_desde.value = modo === "valor" ? hoje() : "";
  e.observacao.value = "";
  f.querySelectorAll("[data-fam-para]").forEach((el) => {
    el.hidden = !el.dataset.famPara.split(" ").includes(modo);
  });
  const leite = centros.find((c) => /pecu[aá]ria de leite/i.test(c.nome)) || centros[0];
  const rateio = v?.rateio?.length ? v.rateio : [{ centro_custo_id: leite?.id, pct: 100 }];
  $("familiaRateio").innerHTML = rateio.map((r) => linhaRateio(r.centro_custo_id, num(r.pct))).join("");
  mostrarSoma();
  $("tituloFamilia").textContent = modo === "nova" ? "Nova pessoa da família"
    : modo === "corrigir" ? `Corrigir: ${pessoa.nome}` : `Reajuste ou nova divisão: ${pessoa.nome}`;
  $("erroFamilia").hidden = true;
  (modo === "valor" ? e.valor_mes : e.nome).focus();
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroFamilia") : $("okFamilia");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroFamilia").hidden = true;
}

// confere valor e divisão (cadastro e reajuste); devolve o pedaço dos dados ou a frase do erro
function valorEDivisao(e) {
  const valor = lerDinheiro(e.valor_mes.value);
  if (valor == null || Number.isNaN(valor) || valor <= 0) return "Valor por mês: escreva só o valor (ex.: 2.500,00).";
  const rateio = lerRateio();
  if (rateio.some((r) => r.pct == null || Number.isNaN(r.pct) || r.pct <= 0)) return "Preencha a % de cada centro de custo.";
  if (new Set(rateio.map((r) => r.centro_custo_id)).size !== rateio.length) return "Um centro de custo está repetido na divisão.";
  if (somaRateio(rateio) !== 100) return `A divisão entre os centros soma ${num(somaRateio(rateio))}%: tem de dar 100%.`;
  return { valor_mes: valor, rateio };
}

export function ligarFamilia(ajudantes) {
  h = ajudantes;
  const f = $("formFamilia");
  $("btnNovaPessoaFamilia").addEventListener("click", () => {
    $("okFamilia").hidden = true;
    abrirForm("nova", null);
  });
  $("btnFamiliaCancelar").addEventListener("click", () => { f.hidden = true; });
  $("btnFamiliaMaisCentro").addEventListener("click", () => {
    const usados = new Set(lerRateio().map((r) => r.centro_custo_id));
    const livre = centros.find((c) => !usados.has(c.id));
    $("familiaRateio").insertAdjacentHTML("beforeend", linhaRateio(livre?.id, ""));
    mostrarSoma();
  });
  $("familiaRateio").addEventListener("click", (ev) => {
    if (!ev.target.hasAttribute("data-rateio-tirar")) return;
    if ($("familiaRateio").querySelectorAll(".fam-rateio").length > 1) ev.target.closest(".fam-rateio").remove();
    mostrarSoma();
  });
  $("familiaRateio").addEventListener("input", mostrarSoma);
  $("familiaRateio").addEventListener("change", mostrarSoma);

  f.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = f.elements;
    const modo = f.dataset.modo;
    const id = Number(e.id.value) || null;
    let funcao;
    let parametros;
    let feito;
    if (modo === "valor") {
      const vd = valorEDivisao(e);
      if (typeof vd === "string") return mensagem(vd, true);
      if (!e.vale_desde.value) return mensagem("Informe a partir de quando o valor vale.", true);
      funcao = "definir_valor_familia";
      parametros = { p_pessoa_id: id, p_dados: { ...vd, vale_desde: e.vale_desde.value, observacao: e.observacao.value.trim() } };
      feito = "Valor gravado";
    } else {
      const nome = e.nome.value.trim().replace(/\s+/g, " ");
      if (nome.length < 2) return mensagem("Escreva o nome.", true);
      if (!e.inicio.value) return mensagem("Informe desde quando a pessoa trabalha na fazenda.", true);
      if (e.inicio.value > hoje()) return mensagem("O início não pode ser no futuro.", true);
      const dados = { nome, funcao: e.funcao.value.trim(), inicio: e.inicio.value };
      if (modo === "nova") {
        const vd = valorEDivisao(e);
        if (typeof vd === "string") return mensagem(vd, true);
        Object.assign(dados, vd);
      } else {
        dados.id = id;
        dados.motivo = e.motivo.value.trim();
        if (dados.motivo.length < 3) return mensagem("Escreva o motivo da correção.", true);
      }
      funcao = "salvar_pessoa_familia";
      parametros = { p_fazenda_id: h.fazenda(), p_dados: dados };
      feito = modo === "nova" ? `"${nome}" cadastrado(a)` : `"${nome}" corrigido(a)`;
    }
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para cadastrar ou mudar.", true);
    let resposta;
    try {
      resposta = await chamar(funcao, parametros);
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    f.hidden = true;
    mensagem(`✅ ${feito}${resposta?.corrigido ? " (corrigiu o valor que já existia nesta data)" : ""}.`);
    await h.depoisDeMudar();
  }));

  // saiu da fazenda
  const ff = $("formFamiliaFim");
  $("btnFamiliaFimCancelar").addEventListener("click", () => { ff.hidden = true; });
  $("familiaLista").addEventListener("click", (ev) => {
    const pessoa = (id) => (copia?.pessoas || []).find((p) => p.id === Number(id));
    const d = ev.target.dataset || {};
    if (d.familiaValor) return abrirForm("valor", pessoa(d.familiaValor));
    if (d.familiaCorrigir) return abrirForm("corrigir", pessoa(d.familiaCorrigir));
    if (!d.familiaFim) return;
    const p = pessoa(d.familiaFim);
    f.hidden = true;
    ff.hidden = false;
    ff.elements.id.value = p.id;
    ff.elements.fim.value = hoje();
    ff.elements.fim.min = p.inicio;
    ff.elements.fim.max = hoje();
    ff.elements.motivo.value = "";
    $("tituloFamiliaFim").textContent = `${p.nome} saiu da fazenda`;
    $("erroFamilia").hidden = true;
    ff.scrollIntoView({ block: "nearest" });
  });
  ff.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = ff.elements;
    const motivo = e.motivo.value.trim();
    if (!e.fim.value || e.fim.value > hoje()) return mensagem("Informe o último dia de trabalho (não pode ser no futuro).", true);
    if (motivo.length < 3) return mensagem("Escreva o motivo (ex.: mudou para a cidade, passou a ter salário).", true);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para registrar.", true);
    try {
      await chamar("encerrar_pessoa_familia", { p_pessoa_id: Number(e.id.value), p_fim: e.fim.value, p_motivo: motivo });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    ff.hidden = true;
    mensagem("✅ Saída registrada. Os meses em que a pessoa trabalhou continuam na conta.");
    await h.depoisDeMudar();
  }));
}
