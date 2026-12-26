import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularCustoTotal } from "../js/fazenda/dre.js";

// o mesmo mês do teste 107: trator 70/30, terra 1,5 milhão, João R$ 3.000, rebanho 198.000
const custo = {
  mes: "2026-12-01", taxa_padrao: 7.5, taxa_fazenda: 6,
  centros: [
    { entra_no_custo: true, depreciacao: 1400, mao_obra: 3000, capital_bens: 92434.5, capital_terra: 1500000, capital_rebanho: 198000, rebanho_estimado: false },
    { entra_no_custo: false, depreciacao: 600, mao_obra: 0, capital_bens: 39614.78, capital_terra: 0, capital_rebanho: 0, rebanho_estimado: false },
  ],
};
const d = { coe: -20000, receitaLiquida: 50000, litros: 10000 };

test("COT = COE + depreciação + família, só dos centros que entram no custo", () => {
  const c = calcularCustoTotal(d, custo);
  assert.equal(c.depreciacao, -1400);
  assert.equal(c.maoObra, -3000);
  assert.equal(c.cot, -24400);
  assert.equal(c.margemLiquida, 25600);
  assert.equal(c.porLitro.cot, -2.44);
});

test("CT padrão 7,5% e da fazenda 6%: juros sobre bens + rebanho, terra à parte", () => {
  const c = calcularCustoTotal(d, custo);
  assert.equal(Math.round(c.padrao.juros * 100) / 100, -1815.22); // (92.434,50 + 198.000) × 7,5% ÷ 12
  assert.equal(c.padrao.terra, -9375);                           // 1.500.000 × 7,5% ÷ 12
  assert.equal(Math.round(c.padrao.ct * 100) / 100, -35590.22);
  assert.equal(Math.round(c.padrao.lucro * 100) / 100, 14409.78);
  assert.equal(c.fazenda.terra, -7500);
  assert.equal(c.estimado, false);
});

test("sem taxa da fazenda = só o padrão; sem custo = null", () => {
  const c = calcularCustoTotal(d, { ...custo, taxa_fazenda: null });
  assert.equal(c.fazenda, null);
  assert.equal(calcularCustoTotal(d, null), null);
});
