// Minha Fazenda: monta o DRE de um mês a partir das linhas da view dre_mensal (script 18).
// O banco já classifica e soma cada valor (sinal: receita +, custo −); aqui só se agrupa
// pelo número da frente da linha, igual ao dre.py do terminal:
//   11/12 receita bruta · 13 impostos sobre a venda · 2x COE · 4x resultado financeiro.
// Função pura (sem tela e sem banco): testada em tests/dre.test.mjs.

// linhas: [{ competencia: "2026-07-01", linha: "11 Venda de leite", centro_nome, valor }]
// litros: litros vendidos no mês (litros_competencia); 0 ou null = sem demonstrativo.
export function calcularDre(linhas, competencia, litros) {
  const doMes = linhas.filter((l) => l.competencia === competencia);
  const porLinha = new Map(); // "11 Venda de leite" → soma (todos os centros)
  const porCentro = new Map(); // só o COE (linhas 2x), por centro
  for (const l of doMes) {
    const valor = Number(l.valor);
    porLinha.set(l.linha, (porLinha.get(l.linha) ?? 0) + valor);
    if (l.linha.startsWith("2")) porCentro.set(l.centro_nome, (porCentro.get(l.centro_nome) ?? 0) + valor);
  }
  const soma = (...prefixos) =>
    [...porLinha].filter(([nome]) => prefixos.some((p) => nome.startsWith(p))).reduce((s, [, v]) => s + v, 0);
  const grupo = (...prefixos) =>
    [...porLinha]
      .filter(([nome]) => prefixos.some((p) => nome.startsWith(p)))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([nome, valor]) => ({ nome: nome.replace(/^\d+\s*/, ""), valor }));

  const receitaBruta = soma("11", "12");
  const receitaLiquida = receitaBruta + soma("13");
  const coe = soma("2");
  const margemBruta = receitaLiquida + coe;
  const resultado = margemBruta + soma("4");
  const alimentacao = soma("21");
  const porLitro = (v) => (litros ? v / litros : null);

  return {
    competencia,
    litros: litros || 0,
    receitas: grupo("11", "12"),
    impostos: grupo("13"),
    custos: grupo("2"),
    financeiro: grupo("4"),
    receitaBruta,
    receitaLiquida,
    coe,
    margemBruta,
    resultado,
    porLitro: {
      receitaLiquida: porLitro(receitaLiquida),
      coe: porLitro(coe),
      margemBruta: porLitro(margemBruta),
      resultado: porLitro(resultado),
    },
    coePorCentro: [...porCentro]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([centro, valor]) => ({ centro, valor, pct: coe ? (valor / coe) * 100 : 0 })),
    pctAlimentacao: coe ? Math.abs((alimentacao / coe) * 100) : null,
    pctMargem: receitaBruta ? (margemBruta / receitaBruta) * 100 : null,
  };
}

// Meses com dados, do mais novo para o mais velho ("2026-07-01", ...).
export const mesesDoDre = (linhas) => [...new Set(linhas.map((l) => l.competencia))].sort().reverse();

// COT e CT do mês (scripts 105 a 107). d = resultado do calcularDre; custo = o mês do
// custo_total_app {mes, taxa_padrao, taxa_fazenda, centros: [{entra_no_custo, depreciacao,
// mao_obra, capital_bens, capital_terra, capital_rebanho, rebanho_estimado}]}.
// Mesmo sinal do DRE: custo negativo. Só os centros que entram no custo do leite (não
// Particular nem safra). Juros do mês = capital × taxa ao ano ÷ 100 ÷ 12.
// Devolve null sem dados; com taxa da fazenda, também o CT e o lucro com ela ("fazenda").
export function calcularCustoTotal(d, custo) {
  if (!d || !custo) return null;
  const centros = (custo.centros || []).filter((c) => c.entra_no_custo);
  const soma = (campo) => centros.reduce((s, c) => s + Number(c[campo] || 0), 0);
  const depreciacao = -soma("depreciacao");
  const maoObra = -soma("mao_obra");
  const capital = soma("capital_bens") + soma("capital_rebanho");
  const terraValor = soma("capital_terra");
  const cot = d.coe + depreciacao + maoObra;
  const porLitro = (v) => (d.litros ? v / d.litros : null);
  const comTaxa = (taxa) => {
    if (taxa == null) return null;
    const juros = -capital * Number(taxa) / 100 / 12;
    const terra = -terraValor * Number(taxa) / 100 / 12;
    const ct = cot + juros + terra;
    const lucro = d.receitaLiquida + ct;
    return { taxa: Number(taxa), juros, terra, ct, lucro, porLitro: { ct: porLitro(ct), lucro: porLitro(lucro) } };
  };
  return {
    depreciacao,
    maoObra,
    cot,
    margemLiquida: d.receitaLiquida + cot,
    capital,
    terraValor,
    estimado: (custo.centros || []).some((c) => c.rebanho_estimado),
    padrao: comTaxa(custo.taxa_padrao),
    fazenda: comTaxa(custo.taxa_fazenda),
    porLitro: { cot: porLitro(cot), margemLiquida: porLitro(d.receitaLiquida + cot) },
  };
}
