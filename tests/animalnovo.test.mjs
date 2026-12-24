// Cadastro de um animal pelo app (animalnovo.js: montarAnimal, script 87).
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarAnimal, somarDias } from "../js/fazenda/animalnovo.js";

const HOJE = "2026-12-24";
const ctx = { hoje: HOJE, touros: [{ id: 1, nome: "JEDHOT" }] };
const base = { brinco: "T1", nome: "", sexo: "femea", nascimento: "2022-01-10", origem: "nascido" };

test("somarDias atravessa mês e ano", () => {
  assert.equal(somarDias("2026-12-24", 10), "2027-01-03");
  assert.equal(somarDias("2026-03-01", -1), "2026-02-28");
});

test("bezerra nascida aqui: só o básico", () => {
  const r = montarAnimal({ ...base, raca: "girolando", fracao: "1/2", mae: "5", obs: " mancha na testa " }, ctx);
  assert.equal(r.problema, undefined);
  assert.deepEqual(r.dados, { brinco: "T1", nome: null, sexo: "femea", data_nascimento: "2022-01-10",
    nascimento_aproximado: false, raca: "girolando", fracao_holandes: "1/2", origem: "nascido",
    observacoes: "mancha na testa", mae_id: 5 });
});

test("sem brinco nem nome, sem sexo, nascimento no futuro = recusa", () => {
  assert.match(montarAnimal({ ...base, brinco: "" }, ctx).problema, /brinco ou o nome/);
  assert.match(montarAnimal({ ...base, sexo: "" }, ctx).problema, /sexo/);
  assert.match(montarAnimal({ ...base, nascimento: "2027-01-01" }, ctx).problema, /futuro/);
});

test("vaca comprada em lactação, prenhe por dias, com a despesa", () => {
  const r = montarAnimal({ ...base, origem: "comprado", entrada: "2026-12-20", valor: "8.500,00", despesa: true,
    forma: "pix", fornecedor: "Sítio Vizinho", pariu: true, partos: "2", ultimoParto: "2026-07-27",
    situacaoHoje: "lactacao", prenhe: true, diasPrenhe: "90", tipoCobertura: "ia", touroCobertura: "1" }, ctx);
  assert.equal(r.problema, undefined);
  assert.equal(r.dados.valor_compra, 8500);
  assert.deepEqual(r.dados.despesa, { forma_pagamento: "pix", fornecedor_nome: "Sítio Vizinho" });
  assert.deepEqual(r.dados.situacao_inicial, { partos: 2, ultimo_parto: "2026-07-27", parto_aproximado: false });
  assert.deepEqual(r.dados.prenhez, { data_cobertura: "2026-09-25", tipo: "ia", data_dg: HOJE, touro_id: 1 });
  assert.match(r.resumo, /comprado.*2 parto.*prenhe.*despesa/);
});

test("comprado sem data de chegada ou com valor errado = recusa; despesa sem valor = recusa", () => {
  assert.match(montarAnimal({ ...base, origem: "comprado" }, ctx).problema, /chegou/);
  assert.match(montarAnimal({ ...base, origem: "comprado", entrada: "2026-12-01", valor: "abc" }, ctx).problema, /Valor/);
  assert.match(montarAnimal({ ...base, origem: "comprado", entrada: "2026-12-01", despesa: true }, ctx).problema, /valor da compra/);
});

test("seca sem a data: último parto + 305 dias, ou hoje se ainda não deu, aproximada", () => {
  const velha = montarAnimal({ ...base, pariu: true, partos: "3", ultimoParto: "2025-10-01", situacaoHoje: "seca" }, ctx);
  assert.deepEqual(velha.dados.situacao_inicial, { partos: 3, ultimo_parto: "2025-10-01", parto_aproximado: false,
    seca_em: "2026-08-02", seca_aproximada: true });
  const nova = montarAnimal({ ...base, pariu: true, partos: "1", ultimoParto: "2026-10-01", situacaoHoje: "seca" }, ctx);
  assert.equal(nova.dados.situacao_inicial.seca_em, HOJE);
  assert.match(montarAnimal({ ...base, pariu: true, partos: "1", ultimoParto: "2026-10-01" }, ctx).problema, /lactação ou seca/);
});

test("prenhez: cobertura há menos de 20 dias ou antes do último parto = recusa", () => {
  assert.match(montarAnimal({ ...base, prenhe: true, cobertura: "2026-12-10", tipoCobertura: "ia" }, ctx).problema, /menos de 20 dias/);
  assert.match(montarAnimal({ ...base, pariu: true, partos: "1", ultimoParto: "2026-10-01", situacaoHoje: "lactacao",
    prenhe: true, cobertura: "2026-09-01", tipoCobertura: "ia" }, ctx).problema, /depois do último parto/);
  assert.match(montarAnimal({ ...base, prenhe: true, diasPrenhe: "10", tipoCobertura: "ia" }, ctx).problema, /de 20 a 300/);
});

test("macho: partos, prenhez e liberação são ignorados; desmama com peso fora da faixa = recusa", () => {
  const r = montarAnimal({ ...base, sexo: "macho", pariu: true, prenhe: true, liberacao: "2026-01-01",
    desmama: "2022-04-10", pesoDesmama: "95,5" }, ctx);
  assert.equal(r.dados.situacao_inicial, undefined);
  assert.equal(r.dados.prenhez, undefined);
  assert.equal(r.dados.data_liberacao, undefined);
  assert.equal(r.dados.peso_desmama, 95.5);
  assert.match(montarAnimal({ ...base, desmama: "2022-04-10", pesoDesmama: "500" }, ctx).problema, /desmama/);
});

test("elite precisa do valor", () => {
  assert.match(montarAnimal({ ...base, elite: true }, ctx).problema, /elite/);
  assert.equal(montarAnimal({ ...base, elite: true, valorElite: "16.000" }, ctx).dados.valor_elite, 16000);
});
