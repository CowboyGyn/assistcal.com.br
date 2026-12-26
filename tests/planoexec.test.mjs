import { test } from "node:test";
import assert from "node:assert/strict";
import { versoesAprovadas, anosComPlano, mesesFechados, compararLinha, compararPlano } from "../js/fazenda/planoexec.js";

const contas = [
  { codigo: "1.01", nome: "Leite e derivados", tipo: "receita", natureza: null },
  { codigo: "1.01.01", nome: "Venda de leite", tipo: "receita", natureza: "operacional" },
  { codigo: "1.02", nome: "Venda de animais", tipo: "receita", natureza: null },
  { codigo: "1.02.01", nome: "Vacas de descarte", tipo: "receita", natureza: "operacional" },
  { codigo: "2.01.01", nome: "Concentrados", tipo: "despesa", natureza: null },
  { codigo: "2.01.01.01", nome: "Ração", tipo: "despesa", natureza: "operacional" },
  { codigo: "2.01.01.02", nome: "Farelo", tipo: "despesa", natureza: "operacional" },
  { codigo: "2.04.01", nome: "Combustível", tipo: "despesa", natureza: null },
  { codigo: "2.04.01.01", nome: "Diesel", tipo: "despesa", natureza: "operacional" },
];

test("versões aprovadas, anos e meses fechados", () => {
  const planos = [
    { ano: 2026, versao: 0, situacao: "aprovado" },
    { ano: 2026, versao: 1, situacao: "aprovado" },
    { ano: 2026, versao: 2, situacao: "rascunho" },
    { ano: 2027, versao: 0, situacao: "rascunho" },
  ];
  assert.deepEqual(versoesAprovadas(planos, 2026).map((p) => p.versao), [1, 0]);
  assert.deepEqual(anosComPlano(planos), [2026]);
  assert.deepEqual(mesesFechados(2026, "2026-07-15"), { fechados: 6, atual: 6 });
  assert.deepEqual(mesesFechados(2025, "2026-07-15"), { fechados: 12, atual: -1 });
  assert.deepEqual(mesesFechados(2027, "2026-07-15"), { fechados: 0, atual: -1 });
});

test("alertas de uma linha", () => {
  const corte = { fechados: 6, atual: 6 };
  const plan = Array(12).fill(1000);
  // despesa no plano: 6.500 até junho contra 6.000 = 🚨
  let c = compararLinha(plan, [1000, 1000, 1000, 1000, 1000, 1500, 0, 0, 0, 0, 0, 0], "despesa", corte);
  assert.equal(c.planAc, 6000);
  assert.equal(c.execAc, 6500);
  assert.equal(c.dif, 500);
  assert.equal(c.pct, 108);
  assert.equal(c.alerta.nivel, "🚨");
  // diferença de R$ 30: não apita
  c = compararLinha(plan, [1000, 1000, 1000, 1000, 1000, 1030, 0, 0, 0, 0, 0, 0], "despesa", corte);
  assert.equal(c.alerta, null);
  // gastou 11.000 do ano (92%) em julho, mas pelo plano seriam só 7.000: ⚠️
  c = compararLinha(plan, [0, 0, 0, 0, 0, 5000, 6000, 0, 0, 0, 0, 0], "despesa", corte);
  assert.equal(c.alerta.nivel, "⚠️");
  assert.match(c.alerta.texto, /92%/);
  // em dezembro, 90% do ano é normal: não apita
  c = compararLinha(plan, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 0], "despesa", { fechados: 11, atual: 11 });
  assert.equal(c.alerta, null);
  // despesa fora do plano
  c = compararLinha(Array(12).fill(0), [0, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "despesa", corte);
  assert.equal(c.alerta.texto, "nada planejado no ano");
  // receita abaixo de 90%
  c = compararLinha(plan, [1000, 1000, 1000, 1000, 500, 500, 0, 0, 0, 0, 0, 0], "receita", corte);
  assert.equal(c.alerta.nivel, "⚠️");
  assert.equal(c.pct, 83);
  // ano que ainda não começou: nada fechado, nada apita
  c = compararLinha(plan, Array(12).fill(0), "receita", { fechados: 0, atual: -1 });
  assert.equal(c.alerta, null);
  assert.equal(c.pct, null);
});

test("o plano inteiro: linhas, conta fora do plano, sem conta, leite e chave competência/caixa", () => {
  const plano = {
    ano: 2026, versao: 1,
    linhas: [
      { codigo: "2.01.01", nivel: "grupo", valores: Array(12).fill(1000) },
      { codigo: "1.02.01", nivel: "conta", valores: [0, 0, 0, 0, 0, 3000, 0, 0, 0, 0, 0, 0] },
    ],
    leite: Array.from({ length: 12 }, () => ({ vendidos: 10000, receita: 25000 })),
  };
  const base = {
    contas,
    executado: [
      { m: "2026-01-01", c: "2.01.01.01", ap: 800, pe: 0, cx: 800 },
      { m: "2026-01-01", c: "2.01.01.02", ap: 0, pe: 300, cx: 0 },   // pendente
      { m: "2026-02-01", c: "2.04.01.01", ap: 400, pe: 0, cx: 400 }, // diesel: fora do plano
      { m: "2026-02-01", c: null, ap: 0, pe: 90, cx: 0 },            // sem conta ainda
      { m: "2026-01-01", c: "1.01.01", ap: 24000, pe: 0, cx: 0 },    // leite de janeiro: recebido em fevereiro
      { m: "2026-02-01", c: "1.01.01", ap: 0, pe: 26000, cx: 24000 },
      { m: "2025-12-01", c: "2.01.01.01", ap: 999, pe: 0, cx: 999 },  // outro ano: fora
    ],
    leite: [{ m: "2026-01-01", litros: 9500 }, { m: "2026-02-01", litros: 10400 }],
  };
  const r = compararPlano(plano, base, "competencia", "2026-03-10");
  assert.equal(r.fechados, 2);
  const conc = r.linhas.find((l) => l.codigo === "2.01.01");
  assert.equal(conc.exec[0], 1100);
  assert.equal(conc.pend[0], 300);
  const diesel = r.linhas.find((l) => l.codigo === "2.04.01");
  assert.equal(diesel.noPlano, false);
  assert.equal(diesel.cmp.alerta.texto, "nada planejado no ano");
  assert.equal(r.semConta.exec[1], 90);
  assert.equal(r.leite.exec[0], 24000);
  assert.equal(r.leite.cmp.execAc, 50000);
  assert.equal(r.litros.cmp.execAc, 19900);
  // despesas até fevereiro: 1.100 + 400 + 90 = 1.590 contra 2.000 planejado
  assert.equal(r.totais.despesas.cmp.execAc, 1590);
  assert.equal(r.totais.receitas.cmp.planAc, 50000);
  assert.equal(r.totais.resultado.cmp.execAc, 50000 - 1590);
  assert.equal(r.difAcumulada.length, 3); // jan, fev e março (em andamento)
  assert.ok(r.alertas.some((a) => a.nome === "Combustível"));

  // caixa: só o que foi pago; o pendente e o sem conta saem
  const cx = compararPlano(plano, base, "caixa", "2026-03-10");
  assert.equal(cx.linhas.find((l) => l.codigo === "2.01.01").exec[0], 800);
  assert.equal(cx.semConta, null);
  assert.equal(cx.leite.exec[0], 0);
  assert.equal(cx.leite.exec[1], 24000);
});
