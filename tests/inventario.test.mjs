// Inventário do rebanho: leitura do valor digitado (js/fazenda/dinheiro.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerDinheiro } from "../js/fazenda/dinheiro.js";

test("valor digitado: com e sem ponto de milhar, vírgula decimal, vazio e inválido", () => {
  assert.equal(lerDinheiro("9000"), 9000);
  assert.equal(lerDinheiro("9.000"), 9000);
  assert.equal(lerDinheiro("R$ 9.000,50"), 9000.5);
  assert.equal(lerDinheiro("1.250.000"), 1250000);
  assert.equal(lerDinheiro("850,5"), 850.5);
  assert.equal(lerDinheiro("12.5"), 12.5);
  assert.equal(lerDinheiro(""), null);
  assert.ok(Number.isNaN(lerDinheiro("nove mil")));
});
