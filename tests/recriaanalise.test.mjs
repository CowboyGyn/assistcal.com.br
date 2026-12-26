import { test } from "node:test";
import assert from "node:assert/strict";
import { lerPeso, pesagensDoHistorico, ultimoPeso, idadeMeses, porCategoria, nascimentosPorMes, curvaRecria, gmdPorCategoria, abaixoDaMeta, numerosRecria }
  from "../js/fazenda/recriaanalise.js";

test("lê o texto do peso do histórico", () => {
  assert.deepEqual(lerPeso("⚖️ 220 kg (fita) · ECC 3,25 · GMD 0,8 kg/dia · 74% do adulto"),
    { kg: 220, fita: true, ecc: 3.25, gmd: 0.8, pct: 74 });
  assert.deepEqual(lerPeso("⚖️ 1234,5 kg"), { kg: 1234.5, fita: false, ecc: null, gmd: null, pct: null });
  assert.equal(lerPeso("⚖️ 300 kg · GMD -0,15 kg/dia").gmd, -0.15);
  assert.equal(lerPeso("⚖️ sem peso").kg, null);
});

const eventos = [
  { a: 1, d: "2026-12-01", t: "peso", x: "⚖️ 200 kg · GMD 0,7 kg/dia · 45% do adulto" },
  { a: 1, d: "2026-09-01", t: "peso", x: "⚖️ 140 kg · 32% do adulto" },
  { a: 2, d: "2026-11-20", t: "peso", x: "⚖️ 110 kg · GMD 0,2 kg/dia · 20% do adulto" },
  { a: 3, d: "2026-12-10", t: "peso", x: "⚖️ 600 kg · ECC 3 · 95% do adulto" },
  { a: 1, d: "2026-10-01", t: "desmama", x: "🥣 Desmama · 90 kg" },
];
const animais = [
  { animal_id: 1, categoria: "novilha_recria", sexo: "F", data_nascimento: "2025-09-15" },
  { animal_id: 2, categoria: "bezerra_desmamada", sexo: "F", data_nascimento: "2026-07-01", nascimento_aproximado: true },
  { animal_id: 3, categoria: "vaca_lactacao", sexo: "F", data_nascimento: "2021-01-01" },
  { animal_id: 4, categoria: "bezerro_aleitamento", sexo: "M", data_nascimento: "2026-12-05" },
];

test("pesagens em ordem e a última de cada animal", () => {
  const p = pesagensDoHistorico(eventos);
  assert.deepEqual(p.map((x) => [x.a, x.d]), [[1, "2026-09-01"], [2, "2026-11-20"], [1, "2026-12-01"], [3, "2026-12-10"]]);
  const u = ultimoPeso(p);
  assert.equal(u.get(1).kg, 200);
  assert.equal(u.get(3).ecc, 3);
});

test("idade, categorias e nascimentos", () => {
  assert.equal(idadeMeses("2025-09-15", "2026-12-23"), 15.2);
  assert.deepEqual(porCategoria(animais, ["bezerra_desmamada", "novilha_recria", "novilha_apta", "vaca_lactacao", "bezerro_aleitamento"]),
    [{ categoria: "bezerra_desmamada", n: 1 }, { categoria: "novilha_recria", n: 1 }, { categoria: "vaca_lactacao", n: 1 }, { categoria: "bezerro_aleitamento", n: 1 }]);
  assert.deepEqual(nascimentosPorMes(animais, ["2026-07", "2026-08", "2026-12"]),
    [{ mes: "2026-07", n: 1, femeas: 1, machos: 0 }, { mes: "2026-08", n: 0, femeas: 0, machos: 0 }, { mes: "2026-12", n: 1, femeas: 0, machos: 1 }]);
});

test("curva da recria só com fêmeas da recria e GMD por categoria", () => {
  const p = pesagensDoHistorico(eventos);
  const c = curvaRecria(animais, p);
  assert.deepEqual(c.map((x) => [x.a, x.idade, x.pct, x.aproximada]), [[1, 11.5, 32, false], [2, 4.7, 20, true], [1, 14.5, 45, false]]);
  assert.deepEqual(gmdPorCategoria(animais, p, "2026-12-23"),
    [{ categoria: "bezerra_desmamada", media: 0.2, pesagens: 1, animais: 1 }, { categoria: "novilha_recria", media: 0.7, pesagens: 1, animais: 1 }]);
  assert.deepEqual(gmdPorCategoria(animais, p, "2026-12-23", 25).map((g) => g.categoria), ["novilha_recria"]);
});

test("abaixo da meta: novilha com 14 meses ou mais e menos de 55% do adulto", () => {
  const u = ultimoPeso(pesagensDoHistorico(eventos));
  assert.equal(abaixoDaMeta(animais[0], u.get(1), "2026-12-23"), true);
  assert.equal(abaixoDaMeta(animais[0], u.get(1), "2026-10-23"), false); // 13 meses: ainda não
  assert.equal(abaixoDaMeta(animais[1], u.get(2), "2026-12-23"), false); // bezerra
  assert.equal(abaixoDaMeta(animais[0], { pct: 60 }, "2026-12-23"), false);
});

test("números do alto com filtro", () => {
  const p = pesagensDoHistorico(eventos);
  assert.deepEqual(numerosRecria(animais.slice(0, 2), p, "2026-12-23"),
    { animais: 2, idadeMedia: 10.5, comPeso: 2, recria: 2, pctAdulto: 33, gmd: 0.45, pesagensGmd: 2, abaixoMeta: 1 });
  assert.equal(numerosRecria([], p, "2026-12-23").pctAdulto, null);
});

test("pesagem fora do padrão: atrasada para cobrir ou para parir", async () => {
  const { foraDoPadrao } = await import("../js/fazenda/recriaanalise.js");
  assert.equal(foraDoPadrao(4, 17), null);          // bezerra: sem meta ainda
  assert.equal(foraDoPadrao(13.9, 40), null);       // antes dos 14 meses
  assert.match(foraDoPadrao(21, 49), /atrasada para cobrir/);
  assert.equal(foraDoPadrao(22.5, 73), null);       // na meta e antes dos 24 meses
  assert.match(foraDoPadrao(25, 80), /25 meses e ainda não pariu/);
});
