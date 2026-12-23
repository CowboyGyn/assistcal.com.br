// Planilha do leite (H2): conferência e um lançamento por ordenha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { colunasDoModo, lerLitros, montarLotes, media30 } from "../js/fazenda/leitelote.js";

const vacas = [{ id: 1, nome: "Montanha" }, { id: 2, nome: "Pintada" }, { id: 3, nome: "Estrela" }];

test("colunas e leitura dos litros", () => {
  assert.deepEqual(colunasDoModo("total"), [null]);
  assert.deepEqual(colunasDoModo("3"), [1, 2, 3]);
  assert.equal(lerLitros(""), null);
  assert.equal(lerLitros(" 12,5 "), 12.5);
  assert.equal(lerLitros("12.5"), 12.5);
  assert.ok(Number.isNaN(lerLitros("12,5,1")));
  assert.ok(Number.isNaN(lerLitros("-3")));
});

test("total do dia: um lançamento com as vacas digitadas", () => {
  const r = montarLotes({ modo: "total", vacas, valores: new Map([["1|t", "20"], ["3|t", "15,5"]]), existentes: new Map() });
  assert.deepEqual(r.lotes, [{ ordenha: null, pesagens: [{ vaca_id: 1, litros: 20 }, { vaca_id: 3, litros: 15.5 }] }]);
  assert.deepEqual(r.erros, []);
});

test("ordenhas: um lançamento por ordenha; o que já foi lançado fica de fora", () => {
  const valores = new Map([["1|1", "10"], ["1|2", "9"], ["2|1", "8"], ["2|2", "45"]]);
  const existentes = new Map([[1, { o1: 10 }]]);
  const r = montarLotes({ modo: "2", vacas, valores, existentes });
  assert.deepEqual(r.lotes, [
    { ordenha: 1, pesagens: [{ vaca_id: 2, litros: 8 }] },
    { ordenha: 2, pesagens: [{ vaca_id: 1, litros: 9 }, { vaca_id: 2, litros: 45 }] },
  ]);
  assert.equal(r.avisos.length, 1); // 45 L numa ordenha
});

test("erros: fora da faixa e mistura de total com ordenha", () => {
  const r1 = montarLotes({ modo: "total", vacas, valores: new Map([["1|t", "90"], ["2|t", "abc"], ["3|t", "12"]]),
    existentes: new Map([[3, { o1: 6 }]]) });
  assert.equal(r1.erros.length, 3);
  assert.deepEqual(r1.lotes, []);
  const r2 = montarLotes({ modo: "2", vacas, valores: new Map([["2|1", "7"]]), existentes: new Map([[2, { total: 20 }]]) });
  assert.match(r2.erros[0].msg, /total do dia/);
});

test("média de 30 dias antes da data", () => {
  const leite = [
    { a: 1, d: "2026-12-01", t: 20 }, { a: 1, d: "2026-12-10", t: 30 },
    { a: 1, d: "2026-12-23", t: 99 }, // o próprio dia não entra
    { a: 1, d: "2026-10-01", t: 99 }, // mais de 30 dias
    { a: 2, d: "2026-12-10", t: 99 },
  ];
  assert.equal(media30(leite, 1, "2026-12-23"), 25);
  assert.equal(media30(leite, 3, "2026-12-23"), null);
});
