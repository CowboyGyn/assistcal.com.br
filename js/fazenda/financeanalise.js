// Análise financeira (H6): contas puras a partir da cópia do gerencial (dre_mensal + litros_competencia).
// Regime de competência, só o que foi APROVADO (igual ao DRE). Linhas do DRE: 11/12 receita bruta,
// 13 impostos sobre a venda, 2x COE (custo operacional efetivo; valor negativo no banco), 4x financeiro.
import { calcularDre } from "./dre.js";

const doMes = (competencia) => String(competencia).slice(0, 7);
const centavos = (v) => Math.round(v * 100) / 100 + 0; // + 0: nunca "-0"

export function litrosDoMes(litros, mes) {
  return litros.filter((l) => doMes(l.competencia) === mes).reduce((s, l) => s + Number(l.litros || 0), 0);
}

// Soma de um mês das linhas do DRE que começam com o número dado (custo vem negativo: troca o sinal)
const somaLinha = (doMesLinhas, prefixo, sinal = 1) =>
  centavos(sinal * doMesLinhas.filter((x) => x.linha.startsWith(prefixo)).reduce((s, x) => s + Number(x.valor), 0));

// Um ponto por mês (mesmo sem lançamento: tudo zero). Custos em número POSITIVO (coe).
// concentrado = linhas aprovadas das contas 2.01.01.01, 2.01.01.02 e 2.01.01.03 [{competencia, valor}] (null = cópia antiga)
// Indicadores (parecer do zootecnista, referências ATeG/Educampo):
//   % concentrado = concentrado (protéico, energético, minerais e aditivos) ÷ receita bruta do LEITE (linha 11)
//   % mão de obra = linha 24 ÷ receita bruta do leite
//   RMCA = receita bruta do leite − alimentação total (linha 21 + linha 23, volumoso produzido na fazenda)
export function dreMensal(linhas, litros, meses, concentrado = null) {
  return meses.map((mes) => {
    const l = litrosDoMes(litros, mes);
    const doMesLinhas = linhas.filter((x) => doMes(x.competencia) === mes);
    const d = calcularDre(doMesLinhas.map((x) => ({ ...x, competencia: mes })), mes, l);
    const coe = centavos(-d.coe);
    const receitaLeite = somaLinha(doMesLinhas, "11");
    const alimentacao = somaLinha(doMesLinhas, "21", -1) + somaLinha(doMesLinhas, "23", -1);
    return {
      receitaLeite,
      concentrado: concentrado ? centavos(-concentrado.filter((x) => doMes(x.competencia) === mes).reduce((s, x) => s + Number(x.valor), 0)) : null,
      maoDeObra: somaLinha(doMesLinhas, "24", -1),
      alimentacao: centavos(alimentacao),
      rmca: centavos(receitaLeite - alimentacao),
      mes,
      receitaBruta: centavos(d.receitaBruta),
      impostos: centavos(-d.impostos.reduce((s, x) => s + x.valor, 0)),
      receitaLiquida: centavos(d.receitaLiquida),
      coe,
      margemBruta: centavos(d.margemBruta),
      financeiro: centavos(d.financeiro.reduce((s, x) => s + x.valor, 0)),
      resultado: centavos(d.resultado),
      litros: l,
      coeLitro: l ? coe / l : null,
      receitaLitro: l ? d.receitaLiquida / l : null,
    };
  });
}

// Soma do período (os números do alto)
export function totaisDoPeriodo(mensal, linhas, meses) {
  const soma = (k) => centavos(mensal.reduce((s, m) => s + m[k], 0));
  const t = Object.fromEntries(["receitaBruta", "impostos", "receitaLiquida", "coe", "margemBruta", "financeiro", "resultado", "litros",
    "receitaLeite", "maoDeObra", "alimentacao", "rmca"].map((k) => [k, soma(k)]));
  t.concentrado = mensal.some((m) => m.concentrado == null) ? null : soma("concentrado");
  const alimentacao = coePorGrupo(linhas, meses).find((g) => g.linha.startsWith("21"))?.valor || 0;
  return {
    ...t,
    coeLitro: t.litros ? t.coe / t.litros : null,
    receitaLitro: t.litros ? t.receitaLiquida / t.litros : null,
    pctMargem: t.receitaBruta ? (t.margemBruta / t.receitaBruta) * 100 : null,
    pctAlimentacao: t.coe ? (alimentacao / t.coe) * 100 : null,
    ...indicadores(t),
  };
}

// % concentrado, % mão de obra e RMCA por litro (de um mês ou do período); null = sem receita do leite
export function indicadores(x) {
  return {
    pctConcentrado: x.receitaLeite && x.concentrado != null ? (x.concentrado / x.receitaLeite) * 100 : null,
    pctMaoDeObra: x.receitaLeite ? (x.maoDeObra / x.receitaLeite) * 100 : null,
    rmcaLitro: x.litros ? x.rmca / x.litros : null,
  };
}

// Só as linhas do COE (2x) dos meses dados, com o filtro de grupo (linha do DRE) e/ou centro
function custos(linhas, meses, { grupo = null, centro = null } = {}) {
  const ms = new Set(meses);
  return linhas.filter((l) => l.linha.startsWith("2") && ms.has(doMes(l.competencia))
    && (!grupo || l.linha === grupo) && (!centro || l.centro_nome === centro));
}

export function coePorMes(linhas, meses, filtro) {
  const c = custos(linhas, meses, filtro);
  return meses.map((mes) => ({ mes, valor: centavos(-c.filter((l) => doMes(l.competencia) === mes).reduce((s, l) => s + Number(l.valor), 0)) }));
}

// Grupos do COE (21 Alimentação, 22 Sanidade...) na ordem do DRE; nome sem o número
export function coePorGrupo(linhas, meses, filtro) {
  const g = new Map();
  for (const l of custos(linhas, meses, filtro)) g.set(l.linha, (g.get(l.linha) || 0) - Number(l.valor));
  return [...g].sort(([a], [b]) => a.localeCompare(b)).map(([linha, valor]) => ({ linha, nome: linha.replace(/^\d+\s*/, ""), valor: centavos(valor) }));
}

// COE por centro de custo, maior primeiro
export function coePorCentro(linhas, meses, filtro) {
  const g = new Map();
  for (const l of custos(linhas, meses, filtro)) g.set(l.centro_nome, (g.get(l.centro_nome) || 0) - Number(l.valor));
  return [...g].map(([centro, valor]) => ({ centro, valor: centavos(valor) })).sort((a, b) => b.valor - a.valor);
}
