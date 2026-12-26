import { test } from "node:test";
import assert from "node:assert/strict";
import { lerVersao, compararVersoes, maiorVersao } from "../js/versao.js";

test("lê versão de 3 números e a antiga de um número só", () => {
  assert.deepEqual(lerVersao("1.2.3"), [1, 2, 3]);
  assert.deepEqual(lerVersao("57"), [0, 57, 0]);
  assert.equal(lerVersao("1.2"), null);
  assert.equal(lerVersao("abc"), null);
  assert.equal(lerVersao(""), null);
});

test("compara número por número", () => {
  assert.ok(compararVersoes("1.0.10", "1.0.9") > 0);
  assert.ok(compararVersoes("1.1.0", "1.0.99") > 0);
  assert.ok(compararVersoes("2.0.0", "1.9.9") > 0);
  assert.ok(compararVersoes("1.0.0", "57") > 0);
  assert.ok(compararVersoes("57", "56") > 0);
  assert.equal(compararVersoes("1.0.0", "1.0.0"), 0);
});

test("das cópias guardadas vale a mais nova do mesmo endereço", () => {
  assert.equal(maiorVersao(["assist-cal-v57", "assist-cal-v1.0.0"], "assist-cal"), "1.0.0");
  assert.equal(maiorVersao(["assist-cal-v1.0.9", "assist-cal-v1.0.10"], "assist-cal"), "1.0.10");
  assert.equal(maiorVersao(["ateg-cal-v2.0.0", "assist-cal-v56", "assist-cal-v57"], "assist-cal"), "57");
  assert.equal(maiorVersao(["outra-coisa"], "assist-cal"), "");
  assert.equal(maiorVersao([], "assist-cal"), "");
});
