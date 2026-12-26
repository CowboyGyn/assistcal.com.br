// 📊 Planejado × executado: o plano APROVADO do ano ao lado do que foi lançado.
// Só leitura, sem internet usa a última cópia do 📅 Planejamento (mesmo assunto "planejamento").
// As contas são do js/fazenda/planoexec.js (sem tela). Só o financeiro vê.
import { $, escapar } from "./comum.js";
import { versoesAprovadas, anosComPlano, compararPlano } from "../fazenda/planoexec.js";
import { graficoColunas } from "./graficos.js";

let h = null;
let base = null;    // copia.plano (planejamento_app)
let em = null;
let ano = null;
let versao = null;  // null = a aprovada mais nova
let escolhida = "resultado"; // linha aberta mês a mês: "resultado", "leite", "litros" ou "nivel:codigo"

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const CHAVE_MODO = "minha-fazenda:planoexec-modo";
const num = (v, casas = 0) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const brl = (v) => num(v, 2);
const sinal = (v) => `<span class="${v < 0 ? "negativo" : ""}">${v > 0 ? "+" : ""}${brl(v)}</span>`;
const eixo = (v) => (Math.abs(v) >= 1000 ? `${num(v / 1000, Math.abs(v) >= 10000 ? 0 : 1)} mil` : num(v));

function modo() {
  try { return localStorage.getItem(CHAVE_MODO) === "caixa" ? "caixa" : "competencia"; } catch { return "competencia"; }
}

export function desenharPlanoExec(planejamento) {
  if (!h) return;
  const cartao = $("fazendaPlanoExec");
  base = planejamento?.valor?.plano || null;
  em = planejamento?.em || null;
  cartao.hidden = !base?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  $("planoExecSituacao").textContent = `Números de ${h.quando(em)} (última sincronização).`;
  const anos = anosComPlano(base.planos);
  const corpo = $("planoExecCorpo");
  if (!anos.length) {
    corpo.innerHTML = `<p class="aviso">📊 Ainda não há plano <b>aprovado</b>. Monte e aprove o plano no 📅 Planejar o ano (botão ✅ Salvar e aprovar) para comparar com o que foi lançado.</p>`;
    return;
  }
  const anoHoje = Number(String(base.hoje).slice(0, 4));
  if (!anos.includes(ano)) ano = anos.includes(anoHoje) ? anoHoje : anos.at(-1);
  desenharCorpo();
}

function chaveLinha(l) { return `${l.nivel}:${l.codigo}`; }

function desenharCorpo() {
  const versoes = versoesAprovadas(base.planos, ano);
  if (!versoes.some((p) => p.versao === versao)) versao = versoes[0].versao;
  const plano = versoes.find((p) => p.versao === versao);
  const m = modo();
  const r = compararPlano(plano, base, m, base.hoje);
  const anos = anosComPlano(base.planos);
  const ateTxt = r.fechados === 12 ? "o ano inteiro" : r.fechados ? `até ${MESES[r.fechados - 1]} (mês passado)` : "";

  const t = r.totais;
  const caixa = (titulo, c, dinheiro = true) => {
    const f = dinheiro ? brl : (v) => `${num(v)} L`;
    return `<div><b>${f(c.execAc)}</b><span>${escapar(titulo)}: executado ${escapar(ateTxt)}</span>
      <span>planejado ${f(c.planAc)}${c.pct !== null ? ` · ${c.pct}%` : ""}</span>
      <span>${c.dif >= 0 ? "+" : ""}${f(c.dif)}${c.alerta ? ` ${c.alerta.nivel}` : ""}</span></div>`;
  };

  const linhaTabela = (id, nome, c, extra = "") => `<tr class="${escolhida === id ? "escolhida" : ""}">
      <td><button type="button" class="link" data-planoexec-linha="${escapar(id)}">${escapar(nome)}</button>${extra}</td>
      <td class="num">${brl(c.planAc)}</td><td class="num">${brl(c.execAc)}</td><td class="num">${sinal(c.dif)}</td>
      <td class="num">${c.pct === null ? "-" : `${c.pct}%`}</td>
      ${r.atual >= 0 ? `<td class="num">${brl(c.doMes.exec)} <span class="animal-cat">de ${brl(c.doMes.plan)}</span></td>` : ""}
      <td class="num">${brl(c.planAno)}</td>
      <td>${c.alerta ? `${c.alerta.nivel} ${escapar(c.alerta.texto)}` : ""}</td></tr>`;
  const pendTxt = (l) => (m === "competencia" && l.pend.some((v) => v > 0)
    ? ` <span class="animal-cat" title="ainda pendente de aprovação">⏳ ${brl(l.pend.reduce((s, v) => s + v, 0))}</span>` : "");
  const grupo = (tipo) => r.linhas.filter((l) => l.tipo === tipo);

  $("planoExecCorpo").innerHTML = `
    <div class="pastos-form">
      <label class="campo"><span>Ano</span>
        <select id="planoExecAno">${anos.map((a) => `<option value="${a}" ${a === ano ? "selected" : ""}>${a}</option>`).join("")}</select></label>
      <label class="campo"><span>Comparar com</span>
        <select id="planoExecVersao">${versoes.map((p) => `<option value="${p.versao}" ${p.versao === versao ? "selected" : ""}>${p.versao === 0 ? "o original (versão 0)" : `revisão ${p.versao}`}${p === versoes[0] ? " · a mais nova" : ""}</option>`).join("")}</select></label>
      <label class="campo"><span>Executado por</span>
        <select id="planoExecModo">
          <option value="competencia" ${m === "competencia" ? "selected" : ""}>competência (data da nota e mês do leite; aprovado + ⏳ pendente)</option>
          <option value="caixa" ${m === "caixa" ? "selected" : ""}>caixa (o que foi pago e recebido)</option>
        </select></label>
    </div>
    <p class="login-texto">Plano ${plano.versao === 0 ? "original" : `revisão ${plano.versao}`}, aprovado em ${escapar(h.quando(plano.aprovado_em))}${plano.aprovado_por ? ` por ${escapar(plano.aprovado_por)}` : ""}${plano.motivo ? ` · motivo: ${escapar(plano.motivo)}` : ""}.</p>
    ${r.fechados === 0
    ? `<p class="aviso">📅 O ano de ${ano} ainda não tem mês fechado: a comparação começa no fim de janeiro. Abaixo, o que foi planejado.</p>`
    : `<p class="animal-cat">Acumulado = os meses fechados (${escapar(ateTxt)}). ${r.atual >= 0 ? `${MESES[r.atual]} ainda está correndo: aparece à parte.` : ""} ${m === "caixa" ? "Por caixa, o leite entra no mês em que o laticínio pagou." : "O leite entra no mês de referência do demonstrativo; o demonstrativo do mês passado pode ainda não ter chegado."}</p>`}
    <div class="rebanho-numeros">
      ${caixa("Resultado", t.resultado.cmp)}
      ${caixa("Receitas", t.receitas.cmp)}
      ${caixa("Despesas", t.despesas.cmp)}
      ${caixa("Leite vendido", r.litros.cmp, false)}
    </div>
    ${r.alertas.length ? `<section><h4 class="analise-titulo">🔔 Alertas (${r.alertas.length})</h4><ul class="lista-alertas">${r.alertas.map((a) => `<li>${a.nivel} <b>${escapar(a.nome)}</b>: ${escapar(a.texto)}</li>`).join("")}</ul></section>` : r.fechados ? `<p class="aviso ok">✅ Nenhuma linha fora do planejado até agora.</p>` : ""}
    ${r.difAcumulada.length ? `<section><h4 class="analise-titulo">📈 Resultado acumulado: executado − planejado (R$)</h4><div id="graficoPlanoExec"></div>
      <p class="animal-cat">Acima de zero = a fazenda está melhor que o plano; abaixo = pior.</p></section>` : ""}
    <div class="tabela-rolagem"><table class="tabela-dre planoexec-tabela">
      <tr><td>Linha</td><td class="num">Planejado ${escapar(ateTxt || "")}</td><td class="num">Executado</td><td class="num">Diferença</td><td class="num">%</td>
        ${r.atual >= 0 ? `<td class="num">${MESES[r.atual]} (correndo)</td>` : ""}<td class="num">Planejado no ano</td><td>Alerta</td></tr>
      <tr class="titulo-grupo"><td colspan="8">Receitas</td></tr>
      ${linhaTabela("leite", "Venda de leite (R$)", r.leite.cmp, pendTxt(r.leite))}
      ${linhaTabela("litros", "Leite vendido (litros)", r.litros.cmp)}
      ${grupo("receita").map((l) => linhaTabela(chaveLinha(l), `${l.nome}${l.noPlano ? "" : " (fora do plano)"}`, l.cmp, pendTxt(l))).join("")}
      ${linhaTabela("receitas", "Total das receitas", t.receitas.cmp)}
      <tr class="titulo-grupo"><td colspan="8">Despesas</td></tr>
      ${grupo("despesa").map((l) => linhaTabela(chaveLinha(l), `${l.nome}${l.noPlano ? "" : " (fora do plano)"}`, l.cmp, pendTxt(l))).join("")}
      ${r.semConta ? linhaTabela("semconta", "⏳ Pendentes ainda sem conta", r.semConta.cmp) : ""}
      ${linhaTabela("despesas", "Total das despesas", t.despesas.cmp)}
      ${linhaTabela("resultado", "Resultado", t.resultado.cmp)}
    </table></div>
    <p class="animal-cat">Toque no nome de uma linha para ver mês a mês. O "litros" ainda não é dinheiro: está na tabela para comparar a produção.</p>
    <div id="planoExecMes"></div>`;

  if (r.difAcumulada.length) {
    graficoColunas($("graficoPlanoExec"), {
      rotulo: "Resultado acumulado: executado menos planejado", fmtY: eixo,
      pontos: r.difAcumulada.map((v, k) => ({ rotulo: MESES[k], y: v,
        dica: [`${v >= 0 ? "+" : ""}${brl(v)}`, `acumulado até ${MESES[k]}${k === r.atual ? " (mês correndo)" : ""}`,
          `executado ${brl(t.resultado.exec.slice(0, k + 1).reduce((s, x) => s + x, 0))} · planejado ${brl(t.resultado.plan.slice(0, k + 1).reduce((s, x) => s + x, 0))}`] })),
    });
  }
  desenharMes(r);
}

// a linha escolhida mês a mês
function desenharMes(r) {
  const alvo = $("planoExecMes");
  const t = r.totais;
  const achar = {
    resultado: ["Resultado", t.resultado, true], receitas: ["Total das receitas", t.receitas, true],
    despesas: ["Total das despesas", t.despesas, true], leite: ["Venda de leite (R$)", r.leite, true],
    litros: ["Leite vendido (litros)", r.litros, false], semconta: ["Pendentes ainda sem conta", r.semConta ? { ...r.semConta, plan: Array(12).fill(0) } : null, true],
  };
  let [nome, l, dinheiro] = achar[escolhida] || [];
  if (!l) {
    const linha = r.linhas.find((x) => chaveLinha(x) === escolhida);
    if (!linha) { escolhida = "resultado"; [nome, l, dinheiro] = achar.resultado; }
    else { nome = linha.nome; l = linha; dinheiro = true; }
  }
  const f = dinheiro ? brl : (v) => num(v);
  let pa = 0, ea = 0;
  alvo.innerHTML = `<h4 class="analise-titulo">📆 ${escapar(nome)} mês a mês</h4>
    <div class="tabela-rolagem"><table class="tabela-dre">
      <tr><td>Mês</td><td class="num">Planejado</td><td class="num">Executado</td>${l.pend ? `<td class="num">⏳ pendente</td>` : ""}<td class="num">Diferença</td>
        <td class="num">Planejado acumulado</td><td class="num">Executado acumulado</td></tr>
      ${MESES.map((mes, k) => {
    pa += Number(l.plan[k] || 0);
    ea += Number(l.exec[k] || 0);
    const futuro = r.atual >= 0 ? k > r.atual : r.fechados === 0;
    return `<tr class="${k === r.atual ? "escolhida" : ""}"><td>${mes}${k === r.atual ? " (correndo)" : ""}</td>
        <td class="num">${f(l.plan[k] || 0)}</td><td class="num">${futuro ? "" : f(l.exec[k] || 0)}</td>
        ${l.pend ? `<td class="num">${futuro || !l.pend[k] ? "" : brl(l.pend[k])}</td>` : ""}
        <td class="num">${futuro ? "" : dinheiro ? sinal((l.exec[k] || 0) - (l.plan[k] || 0)) : num((l.exec[k] || 0) - (l.plan[k] || 0))}</td>
        <td class="num">${f(pa)}</td><td class="num">${futuro ? "" : f(ea)}</td></tr>`;
  }).join("")}
    </table></div>`;
}

export function ligarPlanoExec(ajudantes) {
  h = ajudantes;
  const corpo = $("planoExecCorpo");
  corpo.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.id === "planoExecAno") { ano = Number(el.value); versao = null; escolhida = "resultado"; }
    else if (el.id === "planoExecVersao") versao = Number(el.value);
    else if (el.id === "planoExecModo") {
      try { localStorage.setItem(CHAVE_MODO, el.value); } catch { /* sem espaço: só nesta vez */ }
    } else return;
    desenharCorpo();
  });
  corpo.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-planoexec-linha]");
    if (!b) return;
    escolhida = b.dataset.planoexecLinha;
    desenharCorpo();
    $("planoExecMes")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}
