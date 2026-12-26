import { test } from "node:test";
import assert from "node:assert/strict";
import { contaBem, somaRateio, resumoBens } from "../js/fazenda/bens.js";

const HOJE = "2026-12-25";

test("trator pelo valor de novo: igual ao teste 105 do banco", () => {
  const c = contaBem({ grupo: "maquina", metodo: "novo", ano: 2020, valor_novo: 300000, vida_util_anos: 10, residual_pct: 20 }, HOJE);
  assert.equal(c.anual, 24000);
  assert.equal(c.mensal, 2000);
  assert.equal(c.residual, 60000);
  assert.equal(c.fim, "2030-01-01");
  assert.equal(Math.round(c.valorHoje), 132444); // o banco deu 132444
  assert.equal(c.totalmente, false);
});

test("galpão pelo valor de hoje: (100.000 − 10.000) ÷ 20", () => {
  const c = contaBem({ grupo: "instalacao", metodo: "atual", valor_atual: 100000, vida_restante_anos: 20, avaliado_em: HOJE, residual_pct: 10 }, HOJE);
  assert.equal(c.anual, 4500);
  assert.equal(c.mensal, 375);
  assert.equal(c.valorHoje, 100000);
});

test("passou da vida útil: não deprecia mais e vale o residual", () => {
  const c = contaBem({ grupo: "implemento", metodo: "novo", ano: 2010, valor_novo: 50000, vida_util_anos: 10, residual_pct: 10 }, HOJE);
  assert.equal(c.mensal, 0);
  assert.equal(c.totalmente, true);
  assert.equal(c.valorHoje, 5000);
});

test("vendido não deprecia; terra não deprecia", () => {
  const v = contaBem({ grupo: "maquina", metodo: "novo", ano: 2020, valor_novo: 300000, vida_util_anos: 10, residual_pct: 20, situacao: "vendido" }, HOJE);
  assert.equal(v.mensal, 0);
  const t = contaBem({ grupo: "terra", valor_atual: 1500000 }, HOJE);
  assert.deepEqual([t.anual, t.mensal, t.valorHoje], [0, 0, 1500000]);
});

test("faltando dado = null (o formulário avisa)", () => {
  assert.equal(contaBem({ grupo: "maquina", metodo: "novo", ano: 2020, valor_novo: 0, vida_util_anos: 10 }, HOJE), null);
});

test("soma do rateio e resumo só dos ativos", () => {
  assert.equal(somaRateio([{ pct: 33.33 }, { pct: 33.33 }, { pct: 33.34 }]), 100);
  const r = resumoBens([
    { grupo: "maquina", situacao: "ativo", valor_hoje: 100, mensal_hoje: 10 },
    { grupo: "maquina", situacao: "vendido", valor_hoje: 999, mensal_hoje: 99 },
    { grupo: "terra", situacao: "ativo", valor_hoje: 1000, mensal_hoje: 0 },
  ]);
  assert.deepEqual(r.grupos.maquina, { itens: 1, valor: 100, mensal: 10 });
  assert.deepEqual(r.total, { itens: 2, valor: 1100, mensal: 10 });
});
