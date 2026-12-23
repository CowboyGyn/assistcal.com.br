import { test } from "node:test";
import assert from "node:assert/strict";
import { litrosDoMes, dreMensal, totaisDoPeriodo, coePorMes, coePorGrupo, coePorCentro, indicadores } from "../js/fazenda/financeanalise.js";

const linhas = [
  { competencia: "2026-07-01", linha: "11 Venda de leite", centro_nome: "Pecuária de Leite", valor: 10000 },
  { competencia: "2026-07-01", linha: "13 (-) Impostos sobre a venda", centro_nome: "Pecuária de Leite", valor: -150 },
  { competencia: "2026-07-01", linha: "21 Alimentação", centro_nome: "Pecuária de Leite", valor: -4000 },
  { competencia: "2026-07-01", linha: "21 Alimentação", centro_nome: "Recria", valor: -1000 },
  { competencia: "2026-07-01", linha: "24 Mão de obra", centro_nome: "Pecuária de Leite", valor: -2000 },
  { competencia: "2026-08-01", linha: "25 Máquinas, serviços e manutenção", centro_nome: "Pecuária de Leite", valor: -500 },
  { competencia: "2026-08-01", linha: "41 Resultado financeiro", centro_nome: "Pecuária de Leite", valor: -100 },
];
const litros = [{ competencia: "2026-07-01", litros: 5000 }];
const meses = ["2026-06", "2026-07", "2026-08"];

test("DRE mês a mês, com mês vazio e mês sem leite (resultado negativo)", () => {
  assert.equal(litrosDoMes(litros, "2026-07"), 5000);
  const m = dreMensal(linhas, litros, meses);
  assert.deepEqual(m[0], { mes: "2026-06", receitaLeite: 0, concentrado: null, maoDeObra: 0, alimentacao: 0, rmca: 0,
    receitaBruta: 0, impostos: 0, receitaLiquida: 0, coe: 0, margemBruta: 0, financeiro: 0, resultado: 0, litros: 0, coeLitro: null, receitaLitro: null });
  assert.equal(m[1].receitaLiquida, 9850);
  assert.equal(m[1].impostos, 150);
  assert.equal(m[1].coe, 7000);
  assert.equal(m[1].margemBruta, 2850);
  assert.equal(m[1].coeLitro, 1.4);
  assert.equal(m[1].receitaLitro, 1.97);
  assert.equal(m[2].resultado, -600);
  assert.equal(m[2].financeiro, -100);
});

test("totais do período", () => {
  const t = totaisDoPeriodo(dreMensal(linhas, litros, meses), linhas, meses);
  assert.equal(t.coe, 7500);
  assert.equal(t.resultado, 2250);
  assert.equal(t.litros, 5000);
  assert.equal(t.coeLitro, 1.5);
  assert.equal(Math.round(t.pctAlimentacao * 10) / 10, 66.7);
  assert.equal(t.pctMargem, 23.5);
});

test("COE por mês, grupo e centro, com filtro", () => {
  assert.deepEqual(coePorMes(linhas, meses).map((x) => x.valor), [0, 7000, 500]);
  assert.deepEqual(coePorMes(linhas, meses, { grupo: "21 Alimentação" }).map((x) => x.valor), [0, 5000, 0]);
  assert.deepEqual(coePorGrupo(linhas, meses), [
    { linha: "21 Alimentação", nome: "Alimentação", valor: 5000 },
    { linha: "24 Mão de obra", nome: "Mão de obra", valor: 2000 },
    { linha: "25 Máquinas, serviços e manutenção", nome: "Máquinas, serviços e manutenção", valor: 500 },
  ]);
  assert.deepEqual(coePorGrupo(linhas, meses, { centro: "Recria" }), [{ linha: "21 Alimentação", nome: "Alimentação", valor: 1000 }]);
  assert.deepEqual(coePorCentro(linhas, ["2026-07"]), [{ centro: "Pecuária de Leite", valor: 6000 }, { centro: "Recria", valor: 1000 }]);
});

test("% concentrado, % mão de obra e RMCA (receita do leite − alimentação 21 + 23)", () => {
  const mais = [...linhas, { competencia: "2026-07-01", linha: "23 Agricultura e volumosos", centro_nome: "Pecuária de Leite", valor: -1000 }];
  const conc = [{ competencia: "2026-07-01", valor: -2500 }, { competencia: "2026-07-01", valor: -500 }];
  const m = dreMensal(mais, litros, meses, conc);
  assert.equal(m[1].receitaLeite, 10000);
  assert.equal(m[1].concentrado, 3000);
  assert.equal(m[1].maoDeObra, 2000);
  assert.equal(m[1].alimentacao, 6000);
  assert.equal(m[1].rmca, 4000);
  assert.equal(m[0].concentrado, 0);
  assert.deepEqual(indicadores(m[1]), { pctConcentrado: 30, pctMaoDeObra: 20, rmcaLitro: 0.8 });
  assert.deepEqual(indicadores(m[2]), { pctConcentrado: null, pctMaoDeObra: null, rmcaLitro: null }); // mês sem leite
  const t = totaisDoPeriodo(m, mais, meses);
  assert.equal(t.rmca, 4000);
  assert.equal(t.pctConcentrado, 30);
  assert.equal(totaisDoPeriodo(dreMensal(mais, litros, meses), mais, meses).pctConcentrado, null); // cópia antiga, sem o concentrado
});
