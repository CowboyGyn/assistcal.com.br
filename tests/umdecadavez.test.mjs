// Trava contra lançamento em dobro (comum.js: umDeCadaVez).
import { test } from "node:test";
import assert from "node:assert/strict";
import { umDeCadaVez } from "../js/fazenda/trava.js";

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test("dois toques enquanto o primeiro ainda espera = roda uma vez só", async () => {
  let vezes = 0;
  const salvar = umDeCadaVez(async () => { vezes++; await esperar(50); });
  await Promise.all([salvar(), salvar(), salvar()]);
  assert.equal(vezes, 1);
});

test("depois de terminar, libera o próximo (mesmo se deu erro)", async () => {
  let vezes = 0;
  const salvar = umDeCadaVez(async () => { vezes++; if (vezes === 1) throw new Error("falhou"); });
  await assert.rejects(salvar());
  await salvar();
  assert.equal(vezes, 2);
});

test("repassa os parâmetros e a resposta", async () => {
  const somar = umDeCadaVez(async (a, b) => a + b);
  assert.equal(await somar(2, 3), 5);
});

test("toque ignorado também impede o envio do formulário", async () => {
  const salvar = umDeCadaVez(async () => esperar(30));
  const primeiro = salvar(new Event("click"));
  const segundo = new Event("submit", { cancelable: true });
  await salvar(segundo);
  assert.equal(segundo.defaultPrevented, true);
  await primeiro;
});
