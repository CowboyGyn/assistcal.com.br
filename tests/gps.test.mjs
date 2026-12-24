// Local de cada lançamento (gps.js: localDoLancamento). Sem internet só o GPS de satélite responde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { localDoLancamento } from "../js/fazenda/gps.js";

const PONTO = { lat: -15.02256, lon: -49.895597, precisao_m: 20, em: "2026-12-24T11:45:39.781Z" };

// pegar de mentira: responde na ordem da lista e anota como foi chamado
function falso(respostas) {
  const chamadas = [];
  const pegar = async (opcoes = {}) => { chamadas.push(opcoes); return respostas[chamadas.length - 1]; };
  return { pegar, chamadas };
}

test("com internet: a posição rápida basta, não chama o GPS de satélite", async () => {
  const f = falso([PONTO]);
  assert.deepEqual(await localDoLancamento(f.pegar), PONTO);
  assert.equal(f.chamadas.length, 1);
});

test("sem internet: a rápida falha e o GPS de satélite (alta, 15 s) responde", async () => {
  const f = falso([{ erro: "sem sinal" }, PONTO]);
  assert.deepEqual(await localDoLancamento(f.pegar), PONTO);
  assert.equal(f.chamadas.length, 2);
  assert.deepEqual(f.chamadas[1], { alta: true, maximoMs: 15000 });
});

test("permissão negada: não tenta de novo e o lançamento segue sem local", async () => {
  const f = falso([{ erro: "negado", negado: true }]);
  assert.equal(await localDoLancamento(f.pegar), null);
  assert.equal(f.chamadas.length, 1);
});

test("os dois falham: lançamento segue sem local", async () => {
  const f = falso([{ erro: "sem sinal" }, { erro: "demorou" }]);
  assert.equal(await localDoLancamento(f.pegar), null);
});
