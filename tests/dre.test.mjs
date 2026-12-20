import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularDre, mesesDoDre } from "../js/fazenda/dre.js";

const perto = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

// Um mês com receita, imposto, custos em dois centros e despesa financeira; e outro mês à parte.
const linhas = [
  { competencia: "2026-07-01", linha: "11 Venda de leite", centro_nome: "Pecuária de Leite", valor: 100000 },
  { competencia: "2026-07-01", linha: "12 Outras receitas", centro_nome: "Pecuária de Leite", valor: 2000 },
  { competencia: "2026-07-01", linha: "13 (−) Impostos sobre a venda", centro_nome: "Pecuária de Leite", valor: -1500 },
  { competencia: "2026-07-01", linha: "21 Alimentação", centro_nome: "Pecuária de Leite", valor: -40000 },
  { competencia: "2026-07-01", linha: "21 Alimentação", centro_nome: "Recria", valor: -8000 },
  { competencia: "2026-07-01", linha: "24 Mão de obra", centro_nome: "Pecuária de Leite", valor: -12000 },
  { competencia: "2026-07-01", linha: "41 Resultado financeiro", centro_nome: "Pecuária de Leite", valor: -500 },
  { competencia: "2026-08-01", linha: "25 Máquinas, serviços e manutenção", centro_nome: "Pecuária de Leite", valor: -100 },
];

test("soma as linhas pelo número da frente, só do mês pedido", () => {
  const d = calcularDre(linhas, "2026-07-01", 40000);
  perto(d.receitaBruta, 102000);
  perto(d.receitaLiquida, 100500);
  perto(d.coe, -60000);
  perto(d.margemBruta, 40500);
  perto(d.resultado, 40000);
});

test("valores por litro, % alimentação e % margem", () => {
  const d = calcularDre(linhas, "2026-07-01", 40000);
  perto(d.porLitro.coe, -1.5);
  perto(d.porLitro.resultado, 1.0);
  perto(d.pctAlimentacao, 80); // 48.000 de 60.000
  perto(d.pctMargem, (40500 / 102000) * 100);
});

test("linhas do mesmo nome somam os centros; o número da frente sai do nome", () => {
  const d = calcularDre(linhas, "2026-07-01", 40000);
  assert.deepEqual(d.custos.map((c) => c.nome), ["Alimentação", "Mão de obra"]);
  perto(d.custos[0].valor, -48000);
});

test("COE por centro com o percentual", () => {
  const d = calcularDre(linhas, "2026-07-01", 40000);
  assert.deepEqual(d.coePorCentro.map((c) => c.centro), ["Pecuária de Leite", "Recria"]);
  perto(d.coePorCentro[1].valor, -8000);
  perto(d.coePorCentro[1].pct, (8000 / 60000) * 100);
});

test("sem litros (sem demonstrativo) não calcula por litro", () => {
  const d = calcularDre(linhas, "2026-08-01", 0);
  perto(d.coe, -100);
  assert.equal(d.porLitro.coe, null);
  assert.equal(d.pctMargem, null); // sem receita
});

test("meses do mais novo para o mais velho, sem repetir", () => {
  assert.deepEqual(mesesDoDre(linhas), ["2026-08-01", "2026-07-01"]);
});
