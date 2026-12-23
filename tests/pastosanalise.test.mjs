import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoPiquete, pastejosComDias, lotacaoPorMes, porPiquete, noMes, numerosPastos } from "../js/fazenda/pastosanalise.js";

const piquetes = [{ id: 1, nome: "P1", area_ha: 1 }, { id: 2, nome: "P2", area_ha: 2.5 }];
const situacao = [
  { piquete_id: 1, lotes_no_piquete: "Vacas", meta_entrada_cm: 70, meta_saida_cm: 35, ultima_altura_cm: 75 },
  { piquete_id: 2, lotes_no_piquete: null, pronto: false, meta_entrada_cm: 90, meta_saida_cm: 50, ultima_altura_cm: 40 },
];
const pastejos = [
  { id: 1, piquete_id: 1, entrada: "2026-11-01", saida: "2026-11-04", ua: 3, altura_entrada_cm: 72, altura_saida_cm: 30 },
  { id: 2, piquete_id: 2, entrada: "2026-11-04", saida: "2026-11-09", ua: 3, altura_entrada_cm: 120, altura_saida_cm: 50 },
  { id: 3, piquete_id: 1, entrada: "2026-12-04", saida: null, ua: 3, altura_entrada_cm: 70, altura_saida_cm: null },
];
const hoje = "2026-12-10";

test("situação do piquete igual ao cartão Pastos", () => {
  assert.deepEqual(situacao.map(estadoPiquete), ["ocupado", "descanso"]);
  assert.equal(estadoPiquete({ pronto: true, ultima_altura_cm: 80 }), "pronto");
  assert.equal(estadoPiquete({ ultima_altura_cm: null }), "sem");
  assert.equal(estadoPiquete(undefined), "sem");
});

test("pastejos com dias, lotação no piquete, descanso antes e alturas na meta", () => {
  const d = pastejosComDias(pastejos, piquetes, situacao, hoje);
  assert.deepEqual(d.map((p) => [p.id, p.dias, p.uaHa, p.descansoAntes, p.entradaNaMeta, p.saidaNaMeta, p.aberto]), [
    [1, 3, 3, null, true, false, false], // saída 30 < 90% de 35
    [2, 5, 1.2, null, false, true, false], // entrada 120 > 120% de 90? 120 ≤ 108 não: fora
    [3, 6, 3, 30, true, null, true], // aberto até hoje; descanso de 04/11 a 04/12
  ]);
  assert.deepEqual(porPiquete(d, piquetes), [
    { id: 1, nome: "P1", pastejos: 2, ocupacao: 3, descanso: 30, uaHa: 3 },
    { id: 2, nome: "P2", pastejos: 1, ocupacao: 5, descanso: null, uaHa: 1.2 },
  ]);
  assert.equal(noMes(d[2], "2026-12", hoje), true);
  assert.equal(noMes(d[0], "2026-12", hoje), false);
});

test("lotação por mês: UA × dias ÷ (dias do mês × área); mês atual até hoje", () => {
  // novembro: 3 UA × 3 dias + 3 UA × 5 dias = 24 UA·dia ÷ (30 × 3,5 ha) = 0,23
  // dezembro (até 10/12): 3 UA × 7 dias (04 a 10) = 21 ÷ (10 × 3,5) = 0,6
  assert.deepEqual(lotacaoPorMes(pastejos, 3.5, ["2026-10", "2026-11", "2026-12"], hoje), [
    { mes: "2026-10", uaDias: 0, lotacao: null }, // antes do 1º pastejo: sem registro
    { mes: "2026-11", uaDias: 24, lotacao: 0.23 },
    { mes: "2026-12", uaDias: 21, lotacao: 0.6 },
  ]);
});

test("números do alto", () => {
  const d = pastejosComDias(pastejos, piquetes, situacao, hoje);
  const lot = lotacaoPorMes(pastejos, 3.5, ["2026-11", "2026-12"], hoje);
  const adub = [{ piquete_id: 1, n_kg_ha_12m: 67.5 }, { piquete_id: 2, n_kg_ha_12m: 0 }];
  assert.deepEqual(numerosPastos(piquetes, situacao, d, adub, lot), {
    piquetes: 2, areaHa: 3.5, ocupados: 1, prontos: 0, lotacao: 0.42, pastejos: 3, ocupacao: 4, descanso: 30,
    entradaNaMeta: 67, saidaNaMeta: 50, nKgHa: 33.8,
  });
});
