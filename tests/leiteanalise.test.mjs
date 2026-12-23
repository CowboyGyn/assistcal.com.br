import { test } from "node:test";
import assert from "node:assert/strict";
import { controlesDoLeite, resumoLeite, delNaData, litrosPorDel, mediaPorFaixa, quedas, somarDias } from "../js/fazenda/leiteanalise.js";

const leite = [
  { a: 1, d: "2026-12-01", t: 20 },
  { a: 2, d: "2026-12-01", t: 10 },
  { a: 1, d: "2026-12-15", t: 22 },
  { a: 2, d: "2026-12-15", t: 6 },
  { a: 1, d: "2026-10-20", t: 30 },
];
const eventos = [
  { a: 1, d: "2026-09-01", t: "parto" },
  { a: 1, d: "2025-08-01", t: "parto" },
  { a: 2, d: "2026-03-01", t: "parto" },
  { a: 1, d: "2026-11-01", t: "cobertura" },
];

test("controles: um por dia, em ordem, com total e média por vaca", () => {
  assert.deepEqual(controlesDoLeite(leite), [
    { d: "2026-10-20", vacas: 1, total: 30, media: 30 },
    { d: "2026-12-01", vacas: 2, total: 30, media: 15 },
    { d: "2026-12-15", vacas: 2, total: 28, media: 14 },
  ]);
});

test("resumo: 30 dias × 30 dias antes", () => {
  const r = resumoLeite(leite, "2026-12-20");
  assert.equal(r.atual, 14.5); // 20, 10, 22, 6
  assert.equal(r.ultimo.d, "2026-12-15");
});

test("somarDias e janela do resumo", () => {
  assert.equal(somarDias("2026-12-20", -59), "2026-10-22");
  // 20/10 fica fora da janela anterior (22/10 a 20/11): sem dado = null
  assert.equal(resumoLeite(leite, "2026-12-20").anterior, null);
});

test("DEL pelo último parto até a data (cobertura não conta)", () => {
  assert.equal(delNaData(eventos, 1, "2026-12-15"), 105);
  assert.equal(delNaData(eventos, 1, "2026-01-01"), 153);
  assert.equal(delNaData(eventos, 3, "2026-12-15"), null);
});

test("litros por DEL: última pesagem de cada vaca e média por faixa", () => {
  const p = litrosPorDel(leite, eventos, "2026-12-01");
  assert.deepEqual(p.map((x) => [x.a, x.t, x.del]), [[1, 22, 105], [2, 6, 289]]);
  const f = mediaPorFaixa(p);
  assert.deepEqual(f.map((x) => x.media), [null, 22, 6, null]);
});

test("quedas: só quem caiu 20% ou mais", () => {
  assert.deepEqual(quedas(leite, "2026-12-15"), [{ a: 2, t: 6, media: 10, pct: -40 }]);
});
