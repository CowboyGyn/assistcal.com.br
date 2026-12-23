import { test } from "node:test";
import assert from "node:assert/strict";
import { numerosRepro, tipoDaCobertura, coberturasComResultado, porMes, porTipo, ultimosMeses, situacaoFemeas, partosPorMes } from "../js/fazenda/reproanalise.js";

const eventos = [
  { a: 1, d: "2026-01-10", t: "parto", x: "🍼 2º parto" },
  { a: 1, d: "2026-03-01", t: "cobertura", x: "❤️ IA · JEDHOT" },
  { a: 1, d: "2026-04-05", t: "diagnostico", x: "🔎 DG negativo" },
  { a: 1, d: "2026-04-20", t: "cobertura", x: "❤️ IATF · JEDHOT (sexado)" },
  { a: 1, d: "2026-05-30", t: "diagnostico", x: "🔎 DG POSITIVO · 40 dias" },
  { a: 2, d: "2026-02-01", t: "cobertura", x: "❤️ Monta natural" },
  { a: 2, d: "2026-11-01", t: "parto", x: "🍼 1º parto" },
  { a: 3, d: "2026-12-01", t: "cobertura", x: "❤️ TE/FIV" },
  { a: 5, d: "2026-09-10", t: "cobertura", x: "❤️ IA" },
  { a: 5, d: "2026-09-11", t: "cobertura", x: "❤️ IA" },
  { a: 5, d: "2026-12-15", t: "cobertura", x: "❤️ IA" },
];

test("tipo da cobertura pelo texto (IATF antes de IA)", () => {
  assert.equal(tipoDaCobertura("❤️ IATF · X"), "IATF");
  assert.equal(tipoDaCobertura("❤️ IA · X"), "IA");
  assert.equal(tipoDaCobertura("❤️ Monta natural"), "Monta natural");
  assert.equal(tipoDaCobertura("❤️ TE/FIV"), "TE/FIV");
});

test("resultado: 1º DG depois; parto de 240-300 dias confirma; sem nada = null", () => {
  const c = coberturasComResultado(eventos);
  assert.deepEqual(c.map((x) => [x.a, x.d, x.tipo, x.resultado]), [
    [2, "2026-02-01", "Monta natural", "positivo"],
    [1, "2026-03-01", "IA", "negativo"],
    [1, "2026-04-20", "IATF", "positivo"],
    [5, "2026-09-10", "IA", "negativo"], // de novo no dia seguinte: mesmo cio, mesmo resultado
    [5, "2026-09-11", "IA", "negativo"], // repetiu o cio (coberta de novo 95 dias depois)
    [3, "2026-12-01", "TE/FIV", null],
    [5, "2026-12-15", "IA", null],
  ]);
});

test("por mês e por tipo: taxa só das que têm resultado", () => {
  const c = coberturasComResultado(eventos);
  const meses = ultimosMeses("2026-04-15", 3);
  assert.deepEqual(meses, ["2026-02", "2026-03", "2026-04"]);
  assert.deepEqual(porMes(c, meses).map((m) => [m.mes, m.coberturas, m.taxa]), [["2026-02", 1, 100], ["2026-03", 1, 0], ["2026-04", 1, 100]]);
  const t = porTipo(c);
  assert.deepEqual(t.map((x) => [x.tipo, x.coberturas, x.taxa]), [["IA", 4, 0], ["IATF", 1, 100], ["Monta natural", 1, 100], ["TE/FIV", 1, null]]);
});

test("situação das fêmeas hoje", () => {
  const animais = [
    { animal_id: 1, categoria: "vaca_lactacao", prenhe: true, previsao_parto: "2027-01-27" },
    { animal_id: 2, categoria: "vaca_lactacao", prenhe: false },
    { animal_id: 3, categoria: "novilha_apta", prenhe: false },
    { animal_id: 4, categoria: "bezerra_aleitamento", prenhe: false },
  ];
  const s = situacaoFemeas(animais, eventos, "2026-12-20");
  assert.deepEqual(s.map((x) => [x.a, x.situacao, x.del, x.coberturas]), [[1, "prenhe", 344, 2], [2, "vazia", 49, 0], [3, "aguardando", null, 1]]);
  assert.deepEqual(partosPorMes(animais, "2026-12-20", 3).map((m) => [m.mes, m.partos]), [["2026-12", 0], ["2027-01", 1], ["2027-02", 0]]);
});

test("números do alto com filtro", () => {
  const femeas = [
    { a: 1, situacao: "prenhe", coberturas: 1, previsao: "2027-01-10" },
    { a: 2, situacao: "vazia", coberturas: 3, previsao: null },
    { a: 3, situacao: "aguardando", coberturas: 1, previsao: null },
    { a: 4, situacao: "prenhe", coberturas: 2, previsao: "2027-05-01" },
  ];
  const cob = [{ resultado: "positivo" }, { resultado: "negativo" }, { resultado: null }];
  assert.deepEqual(numerosRepro(femeas, cob, "2026-12-23"),
    { femeas: 4, prenhes: 2, aguardando: 1, vazias: 1, coberturas: 3, comResultado: 2, positivas: 1, taxa: 50, partos30: 1, repetidoras: 1 });
});
