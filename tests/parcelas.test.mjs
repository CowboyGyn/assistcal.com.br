import test from "node:test";
import assert from "node:assert/strict";
import { somarMeses, montarParcelas } from "../js/fazenda/parcelas.js";

test("somarMeses: dia que não existe vira o último do mês", () => {
  assert.equal(somarMeses("2027-01-31", 1), "2027-02-28");
  assert.equal(somarMeses("2028-01-31", 1), "2028-02-29");
  assert.equal(somarMeses("2027-01-31", 2), "2027-03-31");
  assert.equal(somarMeses("2026-12-20", 1), "2027-01-20");
  assert.equal(somarMeses("2026-11-15", 14), "2028-01-15");
});

test("montarParcelas: soma bate e o centavo vai na última", () => {
  const p = montarParcelas(333.8, 3, "2027-01-20");
  assert.deepEqual(p.map((x) => x.valor), [111.27, 111.27, 111.26]);
  assert.deepEqual(p.map((x) => x.vencimento), ["2027-01-20", "2027-02-20", "2027-03-20"]);
  const soma = p.reduce((s, x) => s + Math.round(x.valor * 100), 0);
  assert.equal(soma, 33380);
});

test("montarParcelas: 1 parcela = o total", () => {
  assert.deepEqual(montarParcelas(130.48, 1, "2027-01-05"), [{ vencimento: "2027-01-05", valor: 130.48 }]);
});

test("montarParcelas: 100 em 3 = 33,33 + 33,33 + 33,34", () => {
  assert.deepEqual(montarParcelas(100, 3, "2027-01-05").map((x) => x.valor), [33.33, 33.33, 33.34]);
});
