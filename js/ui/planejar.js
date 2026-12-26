// 📅 Planejar o ano (scripts 108 a 110) — pedaço 1: premissas do rebanho e o LEITE mês a mês.
// Cada número mostra de onde veio (da fazenda, padrão ou informado). Faltando um número da
// fazenda, a pessoa informa. As contas são do js/fazenda/planejamento.js (sem tela).
// O que a pessoa muda fica guardado NO APARELHO (rascunho) até salvar o plano (pedaço 3).
// Só o financeiro vê. Funciona sem internet com a última cópia.
import { $, escapar, avisoPerto as avisoComum, tirarAviso } from "./comum.js";
import {
  premissasDaFazenda, projetarRebanho, planoDoLeite, precoLeiteSugerido, pctVendido, naoVendidoMensal, SECO_PADRAO,
  necessidadeVolumoso, areaDePasto, mesesNoPasto, volumosoInicial, ehAguas, PERDAS_PADRAO,
  linhaDaConta, linhasSugeridas, volumosoEmReais, resultadoPrevisto, LEITE,
} from "../fazenda/planejamento.js";
import { graficoColunas } from "./graficos.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";

let h = null;
let copia = null;      // {plano: planejamento_app, rebanho: planejamento_rebanho_app}
let em = null;         // data da cópia
let diario = [];       // leite do dia anotado (script 111)
let ano = null;
let resultado = null;  // última projeção calculada (para os próximos pedaços)

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const num = (v, casas = 0) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const brl = (v) => num(v, 2);
const lerNum = (t) => {
  const s = String(t ?? "").trim();
  if (!s) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
};
const campoNum = (v) => (v === null || v === undefined || Number.isNaN(v) ? "" : String(v).replace(".", ","));

// as premissas que aparecem na tela: [chave, nome, unidade, mínimo, máximo]
const CAMPOS = [
  ["iep", "Intervalo entre partos", "dias", 280, 900],
  ["seco", "Período seco", "dias", 20, 200],
  ["idade1", "Idade ao 1º parto", "meses", 15, 60],
  ["descarte", "Descarte de vacas", "% ao ano", 0, 80],
  ["litrosMulti", "Leite da multípara", "L/vaca/dia", 1, 80],
  ["litrosPrim", "Leite da primípara", "L/vaca/dia", 1, 80],
  ["femeaSexado", "Fêmeas nas crias de sêmen sexado", "%", 0, 100],
  ["femeaConv", "Fêmeas nas crias de sêmen convencional", "%", 0, 100],
  ["usoSexado", "Inseminações com sêmen sexado", "%", 0, 100],
  ["vendido", "Leite vendido do que é produzido", "%", 50, 100],
];

// ---------- rascunho no aparelho ----------
const chave = () => `minha-fazenda:planejar:${h.fazenda()}:${ano}`;
function lerRascunho() {
  try { return JSON.parse(localStorage.getItem(chave()) || "null") || {}; } catch { return {}; }
}
function gravarRascunho(r) {
  try { localStorage.setItem(chave(), JSON.stringify(r)); } catch { /* sem espaço: segue sem guardar */ }
}

// o plano já salvo no banco para o ano (o mais novo), para começar dele
const planoDoAno = () => (copia?.plano?.planos || []).filter((p) => p.ano === ano).sort((a, b) => b.versao - a.versao)[0];

function inflacaoPadrao() {
  return (copia.plano.inflacao || []).find((i) => i.ano === ano) || null;
}

// premissas: as da fazenda + o que a pessoa informou (rascunho, senão o plano salvo)
function premissasAtuais() {
  const base = premissasDaFazenda(copia.rebanho.indicadores);
  const vend = pctVendido(copia.rebanho.controles, copia.plano.leite, diario);
  const mesesVend = naoVendidoMensal(diario, copia.rebanho.controles, copia.plano.leite).filter((x) => x.confiavel).length;
  base.vendido = vend !== null ? { valor: vend, n: mesesVend, origem: "fazenda", un: "mês" } : { valor: null, n: 0, origem: "falta" };
  const informadas = lerRascunho().premissas || planoDoAno()?.rebanho?.premissas || {};
  for (const [k, v] of Object.entries(informadas)) {
    if (base[k] && v !== null && v !== undefined && v !== "") base[k] = { ...base[k], valor: Number(v), origem: "informado" };
  }
  return base;
}

function textoOrigem(p, k) {
  if (p.origem === "fazenda") return `da fazenda (${p.n} ${p.un || "dado"}${p.n === 1 ? "" : "s"})`;
  if (p.origem === "informado") return "informado por você";
  if (p.origem === "padrao") return k === "seco" ? `padrão ${SECO_PADRAO} dias (a fazenda ainda não tem)` : "padrão (a fazenda ainda não tem)";
  if (p.origem === "estimado") return "sem dado da fazenda: 85% da multípara";
  if (k === "vendido") return "⚠️ informe: falta um mês com o 🥛 leite do dia anotado (15+ dias) ou com controle leiteiro E demonstrativo";
  return "⚠️ informe: a fazenda ainda não tem este número";
}

// ---------- desenho ----------
export function desenharPlanejar(planejamento, leiteDiario) {
  if (!h) return;
  diario = Array.isArray(leiteDiario?.valor) ? leiteDiario.valor : [];
  const cartao = $("fazendaPlanejar");
  copia = planejamento?.valor || null;
  em = planejamento?.em || null;
  cartao.hidden = !copia?.plano?.financeiro || !copia?.rebanho?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  const hojeIso = copia.plano.hoje;
  const anoAtual = Number(hojeIso.slice(0, 4));
  if (!ano || ano < anoAtual || ano > anoAtual + 1) ano = anoAtual + 1;
  $("planejarSituacao").textContent = `Números de ${h.quando(em)} (última sincronização).`;

  const meses = Number(copia.plano.meses_dados || 0);
  if (meses < 6) {
    $("planejarCorpo").innerHTML = `<p class="aviso">📅 O planejamento abre com pelo menos <b>6 meses de lançamentos aprovados</b>. Esta fazenda tem ${meses}. Continue lançando as notas e o leite: quanto mais meses, melhor a sugestão.</p>`;
    return;
  }
  desenharCorpo();
}

function desenharCorpo() {
  const r = lerRascunho();
  const padrao = inflacaoPadrao();
  const inflacao = r.inflacao ?? planoDoAno()?.inflacao_pct ?? padrao?.ipca_pct ?? null;
  const p = premissasAtuais();
  const ind = copia.rebanho.indicadores || {};
  const anoAtual = Number(copia.plano.hoje.slice(0, 4));
  const salvo = planoDoAno();

  $("planejarCorpo").innerHTML = `
    <div class="pastos-form">
      <label class="campo"><span>Ano do plano</span>
        <select id="planejarAno">${[anoAtual, anoAtual + 1].map((a) => `<option value="${a}" ${a === ano ? "selected" : ""}>${a}</option>`).join("")}</select></label>
      <label class="campo"><span>Inflação deste plano (% no ano)</span>
        <input id="planejarInflacao" type="text" inputmode="decimal" value="${campoNum(inflacao)}" placeholder="ex.: 5,38"></label>
      <p class="login-texto">${padrao ? `Padrão de ${ano}: <b>${num(padrao.ipca_pct, 2)}%</b> (${escapar(padrao.fonte)}).` : `⚠️ Ainda não há inflação padrão para ${ano}: informe a sua.`}
        ${salvo ? ` · Plano salvo: versão ${salvo.versao} (${salvo.situacao}).` : ""}</p>
    </div>
    <p class="login-texto"><b>🐄 Rebanho hoje:</b> ${num(ind.vacas_hoje || 0)} vacas · reposição ${ind.reposicao_pct ?? 0}% (${ind.primeiros_partos_12m || 0} primeiros partos em 12 meses) · ${ind.saidas_vacas_12m || 0} saídas de vacas em 12 meses.</p>
    <p class="login-texto">Premissas do rebanho: os números da fazenda são a <b>mediana</b>; mude o que quiser. Campo vazio volta ao número da fazenda.</p>
    <div class="tabela-rolagem"><table class="tabela-dre planejar-premissas">
      <tr><td></td><td class="num">Valor</td><td>De onde veio</td></tr>
      ${CAMPOS.map(([k, nome, un, min, max]) => `<tr>
        <td>${escapar(nome)} <span class="animal-cat">(${escapar(un)})</span></td>
        <td class="num"><input data-premissa="${k}" data-min="${min}" data-max="${max}" type="text" inputmode="decimal"
             value="${campoNum(p[k]?.valor)}" class="${p[k]?.valor === null && p[k]?.origem !== "estimado" ? "falta" : ""}"
             ${p[k]?.origem === "estimado" && p.litrosMulti.valor !== null ? `placeholder="≈ ${campoNum(Math.round(p.litrosMulti.valor * 0.85 * 10) / 10)}"` : ""}
             aria-label="${escapar(nome)}"></td>
        <td class="animal-cat">${escapar(textoOrigem(p[k], k))}</td></tr>`).join("")}
    </table></div>
    <section><h4 class="analise-titulo">📉 Leite não vendido por mês</h4><div id="graficoNaoVendido"></div><div id="tabelaNaoVendido"></div></section>
    <button type="button" id="btnPlanejarCalcular" class="primario">🧮 Calcular o leite do ano</button>
    <div id="planejarLeite"></div>
    <div id="planejarVolumoso"></div>
    <div id="planejarLinhas"></div>`;
  desenharNaoVendido();
  calcular();
}

function calcular() {
  const alvo = $("planejarLeite");
  const p = premissasAtuais();
  const erros = CAMPOS.filter(([k]) => p[k]?.origem !== "estimado" && (p[k]?.valor === null || Number.isNaN(p[k]?.valor)))
    .map(([, nome]) => nome);
  const r = lerRascunho();
  const inflacao = lerNum($("planejarInflacao").value);
  if (inflacao === null || Number.isNaN(inflacao)) erros.push("Inflação deste plano");
  if (erros.length) {
    resultado = null;
    alvo.innerHTML = `<p class="aviso">⚠️ Para calcular, informe: <b>${erros.map(escapar).join(", ")}</b>.</p>`;
    desenharVolumoso();
    return;
  }
  let meses;
  try {
    meses = projetarRebanho(copia.rebanho.animais, p, ano, copia.plano.hoje, copia.rebanho.curva);
  } catch (e) {
    alvo.innerHTML = `<p class="erro">${escapar(e.message)}</p>`;
    resultado = null;
    desenharVolumoso();
    return;
  }
  const sugeridos = precoLeiteSugerido(copia.plano.leite, inflacao);
  const precos = Array.from({ length: 12 }, (_, i) => r.precos?.[i] ?? planoDoAno()?.leite?.[i]?.preco ?? sugeridos?.[i] ?? null);
  const leite = planoDoLeite(meses, p.vendido.valor, precos.map((x) => x ?? 0));
  resultado = { ano, inflacao, premissas: p, meses, leite, precos, sugeridos };

  const tot = leite.reduce((s, x) => ({ litros: s.litros + x.litros, vendidos: s.vendidos + x.vendidos, receita: s.receita + x.receita }),
    { litros: 0, vendidos: 0, receita: 0 });
  const semPreco = precos.some((x) => x === null);
  alvo.innerHTML = `
    ${semPreco ? `<p class="aviso">⚠️ ${sugeridos ? "" : "Sem demonstrativo do leite: "}informe o preço do litro dos meses vazios.</p>` : ""}
    <div class="tabela-rolagem"><table class="tabela-dre planejar-leite">
      <tr><td>Mês</td><td class="num">Vacas em lactação</td><td class="num">Secas</td><td class="num">Novilhas</td><td class="num">Partos</td>
          <td class="num">L/vaca/dia</td><td class="num">Litros no mês</td><td class="num">Vendidos</td><td class="num">Preço R$/L</td><td class="num">Receita R$</td></tr>
      ${meses.map((m, i) => `<tr>
        <td>${MESES[i]}</td><td class="num">${num(m.lactacao, 1)}</td><td class="num">${num(m.secas, 1)}</td><td class="num">${num(m.novilhas, 1)}</td>
        <td class="num">${m.partos}</td><td class="num">${m.lactacao ? num(m.litrosDia / m.lactacao, 1) : "-"}</td>
        <td class="num">${num(m.litrosMes)}</td><td class="num">${num(leite[i].vendidos)}</td>
        <td class="num"><input data-preco="${i}" type="text" inputmode="decimal" value="${campoNum(precos[i])}"
            class="${precos[i] === null ? "falta" : ""}" title="${sugeridos ? `sugerido: ${num(sugeridos[i], 3)}` : "sem sugestão"}" aria-label="Preço de ${MESES[i]}"></td>
        <td class="num">${brl(leite[i].receita)}</td></tr>`).join("")}
      <tr class="total"><td>Ano</td><td class="num">${num(mediaDe(meses, "lactacao"), 1)}</td><td class="num">${num(mediaDe(meses, "secas"), 1)}</td>
        <td class="num">${num(mediaDe(meses, "novilhas"), 1)}</td><td class="num">${meses.reduce((s, m) => s + m.partos, 0)}</td><td></td>
        <td class="num">${num(tot.litros)}</td><td class="num">${num(tot.vendidos)}</td>
        <td class="num">${tot.vendidos ? num(tot.receita / tot.vendidos, 3) : "-"}</td><td class="num">${brl(tot.receita)}</td></tr>
    </table></div>
    <p class="login-texto">Vacas e novilhas são a média do mês (descarte tira um pouco a cada dia, por isso há vírgulas). Preço sugerido = mediana do mesmo mês nos demonstrativos × (1 + inflação); passe o mouse para ver.</p>`;
  desenharVolumoso();
}

// monitoramento: % do leite produzido que não foi vendido (bezerras, descarte, consumo, perdas)
function desenharNaoVendido() {
  const meses = naoVendidoMensal(diario, copia.rebanho.controles, copia.plano.leite);
  const mesCurto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
  if (!meses.length) {
    $("graficoNaoVendido").innerHTML = "";
    $("tabelaNaoVendido").innerHTML = `<p class="login-texto">Ainda sem dados. Anote o <b>🥛 leite do dia</b> (vendido, bezerras, consumo, descarte) na aba Leite; sem ele, a conta usa os meses com <b>controle leiteiro</b> e <b>demonstrativo do laticínio</b> ao mesmo tempo.</p>`;
    return;
  }
  graficoColunas($("graficoNaoVendido"), {
    rotulo: "% do leite produzido que não foi vendido", fmtY: (v) => `${num(v, 0)}%`, topoMinimo: 10,
    pontos: meses.map((x) => ({ rotulo: mesCurto(x.m), y: x.pctNaoVendido,
      dica: [`${num(x.pctNaoVendido, 1)}% não vendido`, mesCurto(x.m), `produzido ${x.fonte === "diario" ? "" : "≈ "}${num(x.produzido)} L · vendido ${num(x.vendido)} L`,
        x.fonte === "diario" ? `leite do dia anotado (${x.dias} dias): bezerras ${num(x.bezerras)} · consumo ${num(x.consumo)} · descarte ${num(x.descarte)}`
          : (x.confiavel ? `pela pesagem: ${x.dias} controle(s), ${x.vacas} vacas` : "⚠️ fora da conta: controle com poucas vacas?")] })),
  });
  $("tabelaNaoVendido").innerHTML = `<p class="login-texto">🥛 = mês com o leite do dia anotado (15+ dias): vale esse. ⚖️ = sem ele, pela pesagem: litros do rebanho no dia de controle × dias do mês, contra o demonstrativo. A mediana dos meses que fazem sentido vira o "leite vendido" da premissa. Meses com ⚠️ ficam fora (controle de poucas vacas).</p>
    <div class="tabela-rolagem"><table class="tabela-dre"><tr><td>Mês</td><td class="num">Produzido (L)</td><td class="num">Vendido (L)</td><td class="num">Não vendido</td></tr>
    ${meses.map((x) => `<tr><td>${x.fonte === "diario" ? "🥛" : "⚖️"} ${mesCurto(x.m)}${x.confiavel ? "" : " ⚠️"}</td><td class="num">${num(x.produzido)}</td><td class="num">${num(x.vendido)}</td><td class="num">${num(x.pctNaoVendido, 1)}%</td></tr>`).join("")}
    </table></div>`;
}

// ---------- volumoso e pasto (pedaço 2) ----------
const GRUPOS = [["lactacao", "Vacas em lactação", "lactacao"], ["seca", "Vacas secas", "secas"],
  ["novilha", "Novilhas", "novilhas"], ["bezerra", "Bezerras", "bezerras"]];
const SISTEMAS = [["pasto", "No pasto o ano todo"], ["aguas", "Pasto nas águas (out–mar), cocho na seca"], ["cocho", "Não vai ao pasto (cocho o ano todo)"]];
// [campo, nome, mínimo, máximo]
const LIMITES = {
  perdas_pct: ["Perdas", 0, 60], estoque_t: ["Estoque", 0, 100000], produtividade_t_ha: ["Produtividade", 1, 200],
  custo_ha: ["Custo da lavoura", 0, 100000], preco_t: ["Preço", 0, 10000], kg: ["Kg por animal", 0, 80],
  aguas: ["Capacidade nas águas", 0.1, 15], seca: ["Capacidade na seca", 0.1, 15],
};

// o volumoso do ano: rascunho, senão o plano salvo, senão as dietas em uso
function volumosoAtual() {
  const r = lerRascunho();
  if (r.volumoso) return r.volumoso;
  const salvo = planoDoAno()?.volumoso;
  if (salvo?.itens) return salvo;
  return volumosoInicial(copia.rebanho.volumoso);
}
function gravarVolumoso(v) {
  const r = lerRascunho();
  r.volumoso = v;
  gravarRascunho(r);
}

function desenharVolumoso() {
  const alvo = $("planejarVolumoso");
  if (!alvo) return;
  if (!resultado) {
    alvo.innerHTML = `<h4 class="analise-titulo">🌾 Volumoso e pasto do ano</h4><p class="login-texto">Calcule o leite do ano primeiro: o volumoso usa os animais projetados mês a mês.</p>`;
    desenharLinhas();
    return;
  }
  const v = volumosoAtual();
  const meses = resultado.meses;
  const vol = copia.rebanho.volumoso || {};
  const media = (campo) => meses.reduce((s, m) => s + m[campo], 0) / meses.length;
  const res = v.itens.map((it) => necessidadeVolumoso(meses, ano, it));
  const usados = new Set(v.itens.map((i) => i.alimento_id).filter((x) => x));
  const livres = (vol.alimentos || []).filter((a) => !usados.has(a.id));

  const htmlItem = (it, i) => {
    const n = res[i];
    const faltaNum = (campo) => (it[campo] === null || it[campo] === undefined || it[campo] === "") ? "falta" : "";
    const resumo = it.origem === "produz"
      ? (n.plantar_ha === null ? "⚠️ informe a produtividade para saber a área" : `🌱 Plantar <b>${num(n.plantar_ha, 2)} ha</b>${n.custo !== null ? ` · custo ≈ R$ ${brl(n.custo)}` : ""}`)
      : `🚚 Comprar <b>${num(n.comprar_t, 1)} t</b>${Number(it.preco_t) > 0 ? ` · R$ ${brl(n.custo)}` : " · ⚠️ informe o preço da tonelada"}`;
    return `<div class="planejar-vol" data-item="${i}">
      <div class="planejar-vol-topo"><b>${escapar(it.nome)}</b>
        <select data-vol="origem" data-i="${i}" aria-label="Produz ou compra ${escapar(it.nome)}">
          <option value="produz" ${it.origem === "produz" ? "selected" : ""}>A fazenda produz</option>
          <option value="compra" ${it.origem === "compra" ? "selected" : ""}>A fazenda compra</option></select>
        <button type="button" class="link" data-vol-tirar="${i}">🗑️ Tirar</button></div>
      <p class="animal-cat">Kg de matéria natural por animal por dia${it.de_dieta ? " (começou pelas dietas em uso; mude se quiser)" : ""}. Vazio = o grupo não come.</p>
      <div class="tabela-rolagem"><table class="tabela-dre planejar-leite"><tr>${GRUPOS.map(([, nome]) => `<td class="num">${nome}</td>`).join("")}</tr>
        <tr>${GRUPOS.map(([g, nome]) => `<td class="num"><input data-vol="kg" data-g="${g}" data-i="${i}" type="text" inputmode="decimal"
          value="${campoNum(it.kg?.[g] ?? "")}" aria-label="Kg de ${escapar(it.nome)} para ${nome}"></td>`).join("")}</tr></table></div>
      <div class="planejar-meses">${MESES.map((m, k) => `<label><input type="checkbox" data-vol="mes" data-m="${k}" data-i="${i}" ${it.meses?.[k] !== false ? "checked" : ""}> ${m}</label>`).join("")}
        <button type="button" class="link" data-vol-meses="todos" data-i="${i}">ano todo</button>
        <button type="button" class="link" data-vol-meses="seca" data-i="${i}">só na seca</button></div>
      <div class="pastos-form">
        <label class="campo"><span>Perdas (%)</span><input data-vol="perdas_pct" data-i="${i}" type="text" inputmode="decimal" value="${campoNum(it.perdas_pct)}"></label>
        <label class="campo"><span>Estoque no começo do ano (t)</span><input data-vol="estoque_t" data-i="${i}" type="text" inputmode="decimal" value="${campoNum(it.estoque_t)}"></label>
        ${it.origem === "produz" ? `
        <label class="campo"><span>Produtividade (t de matéria natural/ha)</span><input data-vol="produtividade_t_ha" data-i="${i}" type="text" inputmode="decimal" value="${campoNum(it.produtividade_t_ha)}" class="${faltaNum("produtividade_t_ha")}" placeholder="ex.: 40"></label>
        <label class="campo"><span>Custo da lavoura (R$/ha, opcional)</span><input data-vol="custo_ha" data-i="${i}" type="text" inputmode="decimal" value="${campoNum(it.custo_ha)}"></label>`
        : `<label class="campo"><span>Preço (R$/t posta na fazenda)</span><input data-vol="preco_t" data-i="${i}" type="text" inputmode="decimal" value="${campoNum(it.preco_t)}" class="${faltaNum("preco_t")}"></label>`}
      </div>
      <p class="login-texto">Consumo ${num(n.consumo_t, 1)} t · com perdas ${num(n.com_perdas_t, 1)} t · tirando o estoque falta ${num(n.falta_t, 1)} t → ${resumo}</p>
    </div>`;
  };

  // pasto
  const cap = v.capacidade || {};
  const temCap = Number(cap.aguas) > 0 && Number(cap.seca) > 0;
  const pasto = temCap ? areaDePasto(mesesNoPasto(meses, v.sistema), cap, resultado.premissas.ua) : [];
  const area = Number(vol.pastos?.area_ha || 0);
  const maior = pasto.reduce((m, x) => Math.max(m, x.area_ha || 0), 0);
  const ua = resultado.premissas.ua || {};
  const textoUa = (g) => ua[g] ? `${num(ua[g].valor, 2)} UA${ua[g].origem === "fazenda" ? " (peso da fazenda)" : ua[g].origem === "peso_das_vacas" ? " (pelo peso das vacas)" : " (padrão)"}` : "";

  const totPlantar = res.reduce((s, n) => s + (n.plantar_ha || 0), 0);
  const totComprar = res.reduce((s, n) => s + (n.comprar_t || 0), 0);
  const totCusto = res.reduce((s, n) => s + (n.custo || 0), 0);

  alvo.innerHTML = `
    <h4 class="analise-titulo">🌾 Volumoso e pasto do ano</h4>
    <p class="login-texto"><b>Onde cada grupo come</b> (vale para a área de pasto):</p>
    <table class="tabela-dre">
      <tr><td>Grupo</td><td class="num">Animais (média do ano)</td><td>Sistema</td><td>UA por animal</td></tr>
      ${GRUPOS.map(([g, nome, campo]) => `<tr><td>${nome}</td><td class="num">${num(media(campo), 1)}</td>
        <td><select data-vol="sistema" data-g="${g}" aria-label="Sistema de ${nome}">${SISTEMAS.map(([k, t]) => `<option value="${k}" ${v.sistema?.[g] === k ? "selected" : ""}>${t}</option>`).join("")}</select></td>
        <td class="animal-cat">${escapar(textoUa(g))}</td></tr>`).join("")}
    </table>
    <p class="login-texto"><b>Volumosos no cocho</b> (silagem, feno, cana, capiaçu...):</p>
    ${v.itens.length ? v.itens.map(htmlItem).join("") : `<p class="login-texto">Nenhum volumoso no cocho. ${vol.dietas?.length ? "" : "Sem dieta em uso com volumoso: acrescente abaixo."}</p>`}
    <div class="pastos-form">
      <label class="campo"><span>Acrescentar volumoso</span>
        <select id="volNovoAlimento"><option value="">— escolha —</option>
          ${livres.map((a) => `<option value="${a.id}">${escapar(a.nome)}</option>`).join("")}
          <option value="outro">✏️ Outro (digitar o nome)</option></select></label>
      <label class="campo" id="volNovoNomeCampo" hidden><span>Nome do volumoso</span><input id="volNovoNome" type="text" maxlength="60"></label>
      <button type="button" id="btnVolAcrescentar" class="secundario">➕ Acrescentar</button>
    </div>
    ${v.itens.length ? `<p class="aviso">📦 No ano: plantar <b>${num(totPlantar, 2)} ha</b> · comprar <b>${num(totComprar, 1)} t</b>${totCusto ? ` · custo ≈ <b>R$ ${brl(totCusto)}</b>` : ""}.</p>` : ""}
    <p class="login-texto"><b>🌱 Pasto</b>: capacidade de suporte (UA/ha). ${vol.pastos?.piquetes ? `Começou pela mediana dos ${vol.pastos.piquetes} piquetes cadastrados.` : "Sem piquetes com capacidade cadastrada: informe."}</p>
    <div class="pastos-form">
      <label class="campo"><span>Nas águas (out–mar), UA/ha</span><input data-vol="cap" data-c="aguas" type="text" inputmode="decimal" value="${campoNum(cap.aguas)}" class="${Number(cap.aguas) > 0 ? "" : "falta"}"></label>
      <label class="campo"><span>Na seca (abr–set), UA/ha</span><input data-vol="cap" data-c="seca" type="text" inputmode="decimal" value="${campoNum(cap.seca)}" class="${Number(cap.seca) > 0 ? "" : "falta"}"></label>
    </div>
    ${temCap ? `<div class="tabela-rolagem"><table class="tabela-dre planejar-leite">
      <tr><td>Mês</td><td class="num">UA no pasto</td><td class="num">Área necessária (ha)</td>${area ? `<td class="num">Sobra / falta (ha)</td>` : ""}</tr>
      ${pasto.map((x, i) => `<tr><td>${MESES[i]} ${ehAguas(x.mes) ? "🌧️" : "☀️"}</td><td class="num">${num(x.ua, 1)}</td><td class="num">${num(x.area_ha, 2)}</td>
        ${area ? `<td class="num ${area - x.area_ha < 0 ? "negativo" : ""}">${area - x.area_ha < 0 ? "−" : "+"}${num(Math.abs(area - x.area_ha), 2)}</td>` : ""}</tr>`).join("")}
    </table></div>
    <p class="login-texto">${area ? `Piquetes ativos: <b>${num(area, 2)} ha</b>. ` : "Sem área de piquetes cadastrada. "}Maior necessidade: <b>${num(maior, 2)} ha</b>${area && maior > area ? ` → ⚠️ faltam ${num(maior - area, 2)} ha no mês mais apertado: mais volumoso no cocho na seca, adubar ou reduzir lotação.` : ""}. UA = 450 kg.</p>`
    : `<p class="aviso">⚠️ Informe a capacidade das águas e da seca para calcular a área de pasto.</p>`}`;
  desenharLinhas();
}

// aviso logo embaixo do campo errado (o campo fica vermelho); o valor errado não é guardado
function avisoPerto(el, texto, guardado = true) {
  avisoComum(el, texto, { guardado }); // sem área: cada campo guarda o seu aviso até ser corrigido
}

function mudarVolumoso(el) {
  const v = volumosoAtual();
  const i = el.dataset.i !== undefined ? Number(el.dataset.i) : null;
  const it = i !== null ? v.itens[i] : null;
  const tipo = el.dataset.vol;
  const erro = (t) => avisoPerto(el, t);
  const ler = (chaveLim) => {
    const val = lerNum(el.value);
    if (val === null) return { vazio: true };
    const [nome, min, max] = LIMITES[chaveLim];
    if (Number.isNaN(val) || val < min || val > max) {
      erro(`${nome}: use um número de ${num(min, min > 0 && min < 1 ? 1 : 0)} a ${num(max)}.`);
      return null;
    }
    return { val };
  };
  if (tipo === "sistema") v.sistema = { ...v.sistema, [el.dataset.g]: el.value };
  else if (tipo === "origem") it.origem = el.value;
  else if (tipo === "mes") {
    it.meses = it.meses || Array(12).fill(true);
    it.meses[Number(el.dataset.m)] = el.checked;
  } else if (tipo === "kg") {
    const x = ler("kg");
    if (!x) return;
    it.kg = { ...it.kg };
    if (x.vazio || x.val === 0) delete it.kg[el.dataset.g];
    else it.kg[el.dataset.g] = x.val;
  } else if (tipo === "cap") {
    const x = ler(el.dataset.c);
    if (!x) return;
    v.capacidade = { ...v.capacidade, [el.dataset.c]: x.vazio ? null : x.val };
  } else if (LIMITES[tipo]) {
    const x = ler(tipo);
    if (!x) return;
    it[tipo] = x.vazio ? (tipo === "perdas_pct" ? PERDAS_PADRAO : tipo === "estoque_t" ? 0 : null) : x.val;
  } else return;
  gravarVolumoso(v);
  desenharVolumoso();
}

// ---------- receitas, despesas e salvar o plano (pedaço 3) ----------
const chaveLinha = (l) => `${l.nivel}:${l.codigo}`;
const contas = () => copia.plano.contas || [];

// o que a pessoa escolheu: grupos abertos em contas, linhas acrescentadas e valores mudados.
// Sem rascunho, começa do plano salvo do ano.
function escolhasDasLinhas() {
  const r = lerRascunho();
  if (r.linhas) return r.linhas;
  const salvo = planoDoAno();
  const e = { abertos: [], extras: [], valores: {}, somado: null, observacoes: salvo?.observacoes || "" };
  for (const l of salvo?.linhas || []) {
    e.valores[chaveLinha(l)] = l.valores.map(Number);
    if (l.nivel === "conta") {
      const natural = linhaDaConta(l.codigo, contas());
      if (natural.nivel === "grupo" && !e.abertos.includes(natural.codigo)) e.abertos.push(natural.codigo);
    }
    e.extras.push({ codigo: l.codigo, nivel: l.nivel });
  }
  return e;
}
function gravarEscolhas(e) {
  const r = lerRascunho();
  r.linhas = e;
  gravarRascunho(r);
}

// as linhas da tela: sugeridas pelo histórico + acrescentadas, com o valor de cada mês
function linhasAtuais() {
  const e = escolhasDasLinhas();
  const lista = linhasSugeridas(copia.plano.historico, contas(), copia.plano.hoje, resultado?.inflacao ?? 0,
    new Set(e.abertos), e.extras);
  return lista.map((l) => ({ ...l, valores: (e.valores[chaveLinha(l)] || l.sugeridos).map(Number),
    extra: l.base === "sem histórico" }));
}

// linhas que dá para acrescentar (todas as linhas possíveis do plano de contas, menos o leite)
function linhasPossiveis(atuais) {
  const tem = new Set(atuais.map(chaveLinha));
  const e = escolhasDasLinhas();
  const vistas = new Map();
  for (const c of contas()) {
    if (c.natureza === null || c.codigo === LEITE || c.codigo.startsWith(`${LEITE}.`)) continue;
    let l = linhaDaConta(c.codigo, contas());
    if (l.nivel === "grupo" && e.abertos.includes(l.codigo)) l = { codigo: c.codigo, nivel: "conta" };
    if (tem.has(chaveLinha(l)) || vistas.has(chaveLinha(l))) continue;
    const info = contas().find((x) => x.codigo === l.codigo) || {};
    vistas.set(chaveLinha(l), { ...l, nome: info.nome || l.codigo, tipo: info.tipo });
  }
  return [...vistas.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
}

function situacaoDoAno() {
  const planos = (copia.plano.planos || []).filter((p) => p.ano === ano);
  const rascunho = planos.find((p) => p.situacao === "rascunho") || null;
  const aprovados = planos.filter((p) => p.situacao === "aprovado").sort((a, b) => b.versao - a.versao);
  return { rascunho, aprovado: aprovados[0] || null, revisao: Boolean(rascunho ? rascunho.versao > 0 : aprovados.length) };
}

function desenharLinhas() {
  const alvo = $("planejarLinhas");
  if (!alvo) return;
  if (!resultado) {
    alvo.innerHTML = `<h4 class="analise-titulo">💰 Receitas e despesas do ano</h4><p class="login-texto">Calcule o leite do ano primeiro.</p>`;
    return;
  }
  const e = escolhasDasLinhas();
  const linhas = linhasAtuais();
  const receitaLeite = resultado.leite.map((x) => x.receita);
  const prev = resultadoPrevisto(receitaLeite, linhas);
  const soma = (lista) => lista.reduce((s, v) => s + Number(v || 0), 0);
  const v = volumosoAtual();
  const vr = volumosoEmReais(v.itens.map((it) => necessidadeVolumoso(resultado.meses, ano, it)), v.itens);
  const temVolumoso = soma(vr.compra) + soma(vr.lavoura) > 0;
  const sit = situacaoDoAno();
  const pode = Boolean(copia.plano.pode);

  const linhaHtml = (l) => {
    const aberto = l.nivel === "conta" && linhaDaConta(l.codigo, contas()).nivel === "grupo";
    const grupo = aberto ? linhaDaConta(l.codigo, contas()).codigo : null;
    return `<tr>
      <td class="planejar-nome"><span class="animal-cat">${escapar(l.codigo)}</span> ${escapar(l.nome)}
        <div class="san-botoes">
          ${l.nivel === "grupo" ? `<button type="button" class="link" data-linha-abrir="${escapar(l.codigo)}">📂 abrir em contas</button>` : ""}
          ${aberto ? `<button type="button" class="link" data-linha-juntar="${escapar(grupo)}">📁 juntar o grupo</button>` : ""}
          ${l.extra ? `<button type="button" class="link" data-linha-tirar="${escapar(chaveLinha(l))}">🗑️ tirar</button>` : ""}
        </div>
        <span class="animal-cat" title="${escapar(l.base)}">sugerido no ano: R$ ${brl(soma(l.sugeridos))}</span>
        ${soma(l.sugeridos) === 0 && l.ultimos12 > 0 ? `<span class="animal-cat">⚠️ gasto de vez em quando: R$ ${brl(l.ultimos12)} nos últimos 12 meses (a mediana dá zero); ponha nos meses em que vai acontecer.</span>` : ""}</td>
      ${l.valores.map((x, k) => `<td class="num"><input data-linha="${escapar(chaveLinha(l))}" data-k="${k}" type="text" inputmode="decimal"
          value="${campoNum(x)}" aria-label="${escapar(l.nome)} em ${MESES[k]}"></td>`).join("")}
      <td class="num"><b>${brl(soma(l.valores))}</b></td></tr>`;
  };
  const cabeca = `<tr><td>Linha</td>${MESES.map((m) => `<td class="num">${m}</td>`).join("")}<td class="num">Ano</td></tr>`;
  const totalHtml = (nome, vals, classe = "total") => `<tr class="${classe}"><td>${nome}</td>${vals.map((x) => `<td class="num ${x < 0 ? "negativo" : ""}">${num(x, 0)}</td>`).join("")}
    <td class="num ${soma(vals) < 0 ? "negativo" : ""}"><b>${brl(soma(vals))}</b></td></tr>`;
  const rec = linhas.filter((l) => l.tipo === "receita");
  const desp = linhas.filter((l) => l.tipo === "despesa");
  const possiveis = linhasPossiveis(linhas);

  let botoes = "";
  if (!pode) botoes = `<p class="login-texto">🔒 Só o dono, o gerente ou o técnico financeiro salvam o plano.</p>`;
  else {
    botoes = `${sit.revisao ? `<label class="campo"><span>Motivo da revisão (obrigatório)</span>
        <input id="planejarMotivo" type="text" maxlength="200" value="${escapar(lerRascunho().motivo || sit.rascunho?.motivo || "")}" placeholder="ex.: preço do leite caiu; compra de 10 novilhas"></label>` : ""}
      <label class="campo"><span>Observações (opcional)</span><input id="planejarObs" type="text" maxlength="500" value="${escapar(e.observacoes || "")}"></label>
      <div class="san-botoes">
        <button type="button" id="btnPlanoSalvar" class="primario">💾 Salvar rascunho</button>
        <button type="button" id="btnPlanoAprovar" class="secundario">✅ Salvar e aprovar</button>
        ${sit.rascunho ? `<button type="button" id="btnPlanoDescartar" class="secundario">🗑️ Descartar o rascunho</button>` : ""}
      </div>
      <form id="formPlanoDescartar" class="pastos-form" hidden>
        <label class="campo"><span>Por que descartar o rascunho?</span><input name="motivo" type="text" maxlength="200" required></label>
        <div class="san-botoes"><button type="submit" class="primario">Descartar</button><button type="button" id="btnPlanoDescartarCancelar" class="secundario">Cancelar</button></div>
      </form>`;
  }
  const textoSit = [
    sit.aprovado ? `✅ Aprovado: versão ${sit.aprovado.versao}${sit.aprovado.versao === 0 ? " (original)" : ""} em ${escapar(h.quando(sit.aprovado.aprovado_em))}${sit.aprovado.aprovado_por ? ` por ${escapar(sit.aprovado.aprovado_por)}` : ""}.` : "",
    sit.rascunho ? `📝 Rascunho salvo${sit.rascunho.versao > 0 ? ` (revisão ${sit.rascunho.versao})` : ""} em ${escapar(h.quando(sit.rascunho.alterado_em))}.` : "",
    !sit.aprovado && !sit.rascunho ? "Ainda não salvo no banco: o que você muda fica só neste aparelho." : "",
    sit.aprovado && !sit.rascunho ? "Para mudar o plano aprovado, mude os números e salve: vira uma revisão (o original fica guardado)." : "",
  ].filter(Boolean).join(" ");

  alvo.innerHTML = `
    <h4 class="analise-titulo">💰 Receitas e despesas do ano</h4>
    <p class="login-texto">Cada linha é um <b>grupo de conta</b> com os 12 meses sugeridos pelo histórico (mediana × inflação); mude o mês que quiser. 📂 abre o grupo nas contas dele. A receita do leite vem do cálculo acima.</p>
    ${temVolumoso ? `<p class="aviso">🌾 Volumoso planejado: comprado R$ ${brl(soma(vr.compra))} (no mês do consumo, em 2.01.01.04 Forragens) · lavoura R$ ${brl(soma(vr.lavoura))} (outubro e novembro, em 2.02.09 Agricultura - diversos).
      ${e.somado ? `✅ Já somado nas despesas. <button type="button" class="link" data-volumoso="tirar">Tirar de novo</button>` : `<button type="button" class="link" data-volumoso="somar">➕ Somar nas despesas</button>`}</p>` : ""}
        <div class="tabela-rolagem"><table class="tabela-dre planejar-linhas">
      ${cabeca}
      <tr class="titulo-grupo"><td colspan="14"><b>Receitas</b></td></tr>
      <tr><td class="planejar-nome"><span class="animal-cat">${LEITE}</span> Venda de leite <span class="animal-cat">(do cálculo do rebanho)</span></td>
        ${receitaLeite.map((x) => `<td class="num">${num(x, 0)}</td>`).join("")}<td class="num"><b>${brl(soma(receitaLeite))}</b></td></tr>
      ${rec.map(linhaHtml).join("")}
      ${totalHtml("Total de receitas", prev.map((x) => x.leite + x.receitas))}
      <tr class="titulo-grupo"><td colspan="14"><b>Despesas</b></td></tr>
      ${desp.map(linhaHtml).join("")}
      ${totalHtml("Total de despesas", prev.map((x) => x.despesas))}
      ${totalHtml("Resultado previsto (caixa do ano, com investimentos e financiamentos)", prev.map((x) => x.resultado))}
    </table></div>
    <div class="pastos-form">
      <label class="campo"><span>Acrescentar linha</span><select id="linhaNova"><option value="">— escolha —</option>
        ${possiveis.map((l) => `<option value="${escapar(chaveLinha(l))}">${escapar(l.codigo)} ${escapar(l.nome)} (${l.tipo === "receita" ? "receita" : "despesa"})</option>`).join("")}</select></label>
      <button type="button" id="btnLinhaAcrescentar" class="secundario">➕ Acrescentar</button>
    </div>
    <h4 class="analise-titulo">💾 Salvar o plano de ${ano}</h4>
    <p class="login-texto">${textoSit}</p>
    ${botoes}
    <p id="okPlano" class="aviso ok" role="status" hidden></p>`;
}

// aviso perto de quem chamou (campo ou botão); sem ele, perto dos botões de salvar
function erroLinhas(t, el) {
  const perto = el || $("btnPlanoSalvar")?.closest(".san-botoes") || $("linhaNova");
  if (!perto) return;
  avisoPerto(perto, t, false);
  if (!el) perto.classList.remove("falta");
}

// o pacote do salvar_orcamento (script 108)
function pacoteDoPlano() {
  const e = escolhasDasLinhas();
  const linhas = linhasAtuais().filter((l) => l.valores.some((x) => x > 0) || l.sugeridos.some((x) => x > 0))
    .map((l) => ({ codigo: l.codigo, nivel: l.nivel, valores: l.valores.map((x) => Math.round(x * 100) / 100),
      sugeridos: l.sugeridos, base: l.base }));
  const v = volumosoAtual();
  const premissas = Object.fromEntries(CAMPOS.map(([k]) => [k, resultado.premissas[k]?.valor ?? null]));
  return {
    ano, inflacao_pct: resultado.inflacao, observacoes: ($("planejarObs")?.value || e.observacoes || "").trim(),
    motivo: ($("planejarMotivo")?.value || "").trim(),
    rebanho: { premissas, ua: resultado.premissas.ua, meses: resultado.meses },
    leite: resultado.leite, volumoso: { ...v, necessidade: v.itens.map((it) => necessidadeVolumoso(resultado.meses, ano, it)) },
    linhas,
  };
}

async function salvarPlano(aprovar) {
  document.querySelectorAll("#planejarCorpo .aviso-campo").forEach((x) => x.remove());
  $("okPlano").hidden = true;
  if (!navigator.onLine) return erroLinhas("📴 Precisa de internet para salvar o plano.");
  const dados = pacoteDoPlano();
  if (situacaoDoAno().revisao && dados.motivo.length < 3) return erroLinhas("Escreva o motivo da revisão.", $("planejarMotivo"));
  if (!dados.linhas.length) return erroLinhas("O plano está sem nenhuma linha de receita ou despesa.");
  if (aprovar && !confirm(`Aprovar o plano de ${ano}? Depois de aprovado ele fica travado; mudanças viram revisão com motivo.`)) return;
  let resp;
  try {
    resp = await chamar("salvar_orcamento", { p_fazenda_id: h.fazenda(), p_dados: dados });
    if (aprovar) await chamar("aprovar_orcamento", { p_orcamento_id: resp.orcamento_id });
  } catch (erro) {
    return erroLinhas(`❌ ${erro.message}`);
  }
  const r = lerRascunho();
  delete r.motivo;
  gravarRascunho(r);
  await h.depoisDeMudar();
  const ok = $("okPlano");
  if (ok) {
    ok.textContent = `✅ Plano de ${ano} ${aprovar ? "aprovado" : "salvo como rascunho"} (versão ${resp.versao}, ${resp.linhas} linhas).${resp.avisos?.length ? ` ⚠️ ${resp.avisos.join(" ")}` : ""}`;
    ok.hidden = false;
  }
}

function mudarLinha(el) {
  const val = lerNum(el.value);
  if (val !== null && (Number.isNaN(val) || val < 0 || val > 100000000)) {
    return avisoPerto(el, "Use um valor em reais de 0 para cima (ex.: 1.250,00).");
  }
  const e = escolhasDasLinhas();
  const l = linhasAtuais().find((x) => chaveLinha(x) === el.dataset.linha);
  if (!l) return;
  const vals = [...l.valores];
  vals[Number(el.dataset.k)] = val === null ? 0 : Math.round(val * 100) / 100;
  e.valores[el.dataset.linha] = vals;
  gravarEscolhas(e);
  desenharLinhas();
}

// soma (sinal 1) ou tira (sinal -1) o volumoso planejado das linhas de forragem e lavoura
function somarVolumoso(sinal) {
  const e = escolhasDasLinhas();
  const v = volumosoAtual();
  const vr = sinal > 0 ? volumosoEmReais(v.itens.map((it) => necessidadeVolumoso(resultado.meses, ano, it)), v.itens) : e.somado;
  if (!vr) return;
  const aplicar = (codigoConta, vals) => {
    if (!vals.some((x) => x)) return;
    let l = linhaDaConta(codigoConta, contas());
    if (l.nivel === "grupo" && e.abertos.includes(l.codigo)) l = { codigo: codigoConta, nivel: "conta" };
    const atual = linhasAtuais().find((x) => chaveLinha(x) === chaveLinha(l));
    if (!atual) {
      e.extras.push(l);
      e.valores[chaveLinha(l)] = Array(12).fill(0);
    }
    const base = e.valores[chaveLinha(l)] || atual.valores;
    e.valores[chaveLinha(l)] = base.map((x, k) => Math.max(0, Math.round((x + sinal * vals[k]) * 100) / 100));
  };
  aplicar("2.01.01.04", vr.compra);
  aplicar("2.02.09", vr.lavoura);
  e.somado = sinal > 0 ? vr : null;
  gravarEscolhas(e);
  desenharLinhas();
}

const mediaDe = (meses, campo) => meses.reduce((s, m) => s + m[campo], 0) / meses.length;

// o pedaço 2 e 3 usam a projeção
export const projecaoAtual = () => resultado;

const salvarComTrava = umDeCadaVez((aprovar) => salvarPlano(aprovar));
const descartarComTrava = umDeCadaVez(async (motivo) => {
  const sit = situacaoDoAno();
  if (!sit.rascunho) return;
  if (!navigator.onLine) return erroLinhas("📴 Precisa de internet para descartar o rascunho.");
  try {
    await chamar("descartar_orcamento", { p_orcamento_id: sit.rascunho.id, p_motivo: motivo });
  } catch (erro) {
    return erroLinhas(`❌ ${erro.message}`);
  }
  const r = lerRascunho();
  delete r.linhas;
  delete r.motivo;
  gravarRascunho(r);
  await h.depoisDeMudar();
});

export function ligarPlanejar(ajudantes) {
  h = ajudantes;
  const corpo = $("planejarCorpo");
  corpo.addEventListener("submit", (ev) => {
    if (ev.target.id !== "formPlanoDescartar") return;
    ev.preventDefault();
    const motivo = ev.target.elements.motivo.value.trim();
    if (motivo.length < 3) return erroLinhas("Escreva o motivo (3 letras ou mais).", ev.target.elements.motivo);
    descartarComTrava(motivo);
  });
  corpo.addEventListener("change", (ev) => {
    const el = ev.target;
    tirarAviso(el); // mudou o campo: o aviso dele sai (se ainda estiver errado, volta logo abaixo)
    const r = lerRascunho();
    if (el.id === "planejarAno") {
      ano = Number(el.value);
      desenharCorpo();
      return;
    }
    if (el.id === "planejarInflacao") {
      const v = lerNum(el.value);
      r.inflacao = v === null || Number.isNaN(v) ? null : v;
      delete r.precos; // preço sugerido muda com a inflação
    } else if (el.dataset.premissa) {
      const v = lerNum(el.value);
      const min = Number(el.dataset.min);
      const max = Number(el.dataset.max);
      r.premissas = r.premissas || {};
      if (v === null) delete r.premissas[el.dataset.premissa];
      else if (Number.isNaN(v) || v < min || v > max) {
        avisoPerto(el, `Use um número de ${num(min)} a ${num(max)}.`);
        el.focus();
        return;
      } else r.premissas[el.dataset.premissa] = v;
    } else if (el.dataset.vol) {
      mudarVolumoso(el);
      return;
    } else if (el.dataset.linha) {
      mudarLinha(el);
      return;
    } else if (el.id === "planejarObs") {
      const e = escolhasDasLinhas();
      e.observacoes = el.value.trim();
      gravarEscolhas(e);
      return;
    } else if (el.id === "planejarMotivo") {
      r.motivo = el.value.trim();
      gravarRascunho(r);
      return;
    } else if (el.id === "volNovoAlimento") {
      $("volNovoNomeCampo").hidden = el.value !== "outro";
      return;
    } else if (el.dataset.preco !== undefined) {
      const v = lerNum(el.value);
      r.precos = r.precos || Array(12).fill(null);
      if (v !== null && (Number.isNaN(v) || v <= 0 || v > 20)) {
        $("erroPlanejar").textContent = "O preço do litro vai de 0,01 a 20 reais.";
        $("erroPlanejar").hidden = false;
        return;
      }
      r.precos[Number(el.dataset.preco)] = v;
    } else return;
    $("erroPlanejar").hidden = true;
    gravarRascunho(r);
    if (el.dataset.preco !== undefined) calcular();
    else desenharCorpo();
  });
  corpo.addEventListener("click", (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (el.id === "btnPlanejarCalcular") calcular();
    else if (el.dataset.linhaAbrir || el.dataset.linhaJuntar) {
      const e = escolhasDasLinhas();
      const g = el.dataset.linhaAbrir || el.dataset.linhaJuntar;
      // os valores mudados à mão do grupo (ou das contas) voltam para a sugestão ao abrir/juntar
      if (el.dataset.linhaAbrir) {
        e.abertos.push(g);
        delete e.valores[`grupo:${g}`];
      } else {
        e.abertos = e.abertos.filter((x) => x !== g);
        for (const k of Object.keys(e.valores)) if (k.startsWith(`conta:${g}.`)) delete e.valores[k];
        e.extras = e.extras.filter((x) => !(x.nivel === "conta" && x.codigo.startsWith(`${g}.`)));
      }
      gravarEscolhas(e);
      desenharLinhas();
    } else if (el.dataset.linhaTirar) {
      const e = escolhasDasLinhas();
      e.extras = e.extras.filter((x) => `${x.nivel}:${x.codigo}` !== el.dataset.linhaTirar);
      delete e.valores[el.dataset.linhaTirar];
      gravarEscolhas(e);
      desenharLinhas();
    } else if (el.id === "btnLinhaAcrescentar") {
      const escolha = $("linhaNova").value;
      if (!escolha) return erroLinhas("Escolha a linha a acrescentar.", $("linhaNova"));
      const [nivel, codigo] = [escolha.slice(0, escolha.indexOf(":")), escolha.slice(escolha.indexOf(":") + 1)];
      const e = escolhasDasLinhas();
      e.extras.push({ codigo, nivel });
      gravarEscolhas(e);
      desenharLinhas();
    } else if (el.dataset.volumoso) {
      somarVolumoso(el.dataset.volumoso === "somar" ? 1 : -1);
    } else if (el.id === "btnPlanoSalvar" || el.id === "btnPlanoAprovar") {
      salvarComTrava(el.id === "btnPlanoAprovar");
    } else if (el.id === "btnPlanoDescartar") {
      $("formPlanoDescartar").hidden = false;
    } else if (el.id === "btnPlanoDescartarCancelar") {
      $("formPlanoDescartar").hidden = true;
    } else if (el.dataset.volTirar !== undefined) {
      const v = volumosoAtual();
      const it = v.itens[Number(el.dataset.volTirar)];
      if (!it || !confirm(`Tirar ${it.nome} do plano?`)) return;
      v.itens.splice(Number(el.dataset.volTirar), 1);
      gravarVolumoso(v);
      desenharVolumoso();
    } else if (el.dataset.volMeses) {
      const v = volumosoAtual();
      v.itens[Number(el.dataset.i)].meses = MESES.map((_, k) => el.dataset.volMeses === "todos" || !ehAguas(k + 1));
      gravarVolumoso(v);
      desenharVolumoso();
    } else if (el.id === "btnVolAcrescentar") {
      const v = volumosoAtual();
      const escolha = $("volNovoAlimento").value;
      let item;
      if (escolha === "outro") {
        const nome = $("volNovoNome").value.trim();
        if (nome.length < 2) {
          avisoPerto($("volNovoNome"), "Escreva o nome do volumoso.", false);
          return;
        }
        item = { alimento_id: null, nome };
      } else if (escolha) {
        const a = (copia.rebanho.volumoso?.alimentos || []).find((x) => String(x.id) === escolha);
        if (!a) return;
        item = { alimento_id: a.id, nome: a.nome };
      } else {
        avisoPerto($("volNovoAlimento"), "Escolha o volumoso a acrescentar.", false);
        return;
      }
      $("erroPlanejar").hidden = true;
      v.itens.push({ ...item, origem: "produz", kg: {}, meses: Array(12).fill(true), perdas_pct: PERDAS_PADRAO,
        estoque_t: 0, produtividade_t_ha: null, custo_ha: null, preco_t: null });
      gravarVolumoso(v);
      desenharVolumoso();
    }
  });
}
