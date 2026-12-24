import { test } from "node:test";
import assert from "node:assert/strict";
import { lerCsv, limparTouro, eventosColar, textoEvento, dataSugerida, touroPeloNome, montarLancamento, diaDoEvento } from "../js/fazenda/colar.js";

const ARQUIVO = `Events

ID,Data,Nome,DEL/Idade,Descrição
"LAURA","21/12/2026 10:48","Número de partos","1085","número nova lactação: 2, Dias de prenhez: 272, Facilidade Parto: Easy, Grupo Destino: Default"
"BERNADETE","19/12/2026 12:57","Atribuir Tag","13","Tag novo: 15014480, Tipo Tag: FLEX"
"CEGUINHA","19/12/2026 10:47","Positiva","301","Result: Positiva, Data Inseminação efetiva: 28/10/2026, Dias de prenhez: 52 Dias"
"ROSA","17/12/2026 07:37","inseminação","261","Número Inseminação: 5, Touro: NESTORNESTOR, Intervalo: 45"
"ROSA","16/12/2026 23:00","Cio do sistema","260","Índice Cio : 57.85"
"VALERIA","01/11/2026 16:11","Desconforto","327","Duração: 11:00, Tipo: Pré-parto moderado"
"MARQUESINE","04/09/2026 07:00","Sistema Saúde","271","Índice de saúde: 57"
"GILMARA","27/10/2026 11:48","Secagem","248","Dias de prenhez: 120"
"VIVIANE","12/06/2026 18:02","Aborto na mesma lactação","405","Mesmo número de lactação: 3, Dias de prenhez: 129"
"TATY","05/05/2024 00:00","Nasc.","0",""
`;

test("lerCsv: aspas com vírgula dentro e aspas dobradas", () => {
  assert.deepEqual(lerCsv('a,"b, c","d ""e"""\r\nf,g\n'), [["a", "b, c", 'd "e"'], ["f", "g"]]);
});

test("limparTouro: nome curto + completo do SenseHub", () => {
  assert.equal(limparTouro("NESTORNESTOR"), "NESTOR");
  assert.equal(limparTouro("DANIELSDaniels"), "DANIELS");
  assert.equal(limparTouro("TOHOMA TOHOMA "), "TOHOMA");
  assert.equal(limparTouro("Egípcio Egípcio "), "EGÍPCIO");
  assert.equal(limparTouro("JEDHOT"), "JEDHOT");
  assert.equal(limparTouro(""), null);
});

test("eventosColar: só os tipos que interessam, com os números", () => {
  const { eventos, lista } = eventosColar(ARQUIVO);
  assert.equal(lista, false);
  assert.deepEqual(eventos.map((e) => e.tipo),
    ["parto", "diagnostico", "inseminacao", "cio", "desconforto", "saude", "secagem", "aborto"]); // tag e nascimento ficam de fora
  const [parto, dg, ins, cio, desc, saude, sec, aborto] = eventos;
  assert.equal(parto.quando, "2026-12-21T10:48:00-03:00");
  assert.deepEqual(parto.dados, { lactacao: 2, dias_prenhez: 272, facilidade: "Easy" });
  assert.deepEqual(dg.dados, { resultado: "positivo", data_inseminacao: "2026-10-28", dias_prenhez: 52 });
  assert.deepEqual(ins.dados, { numero: 5, touro: "NESTOR" });
  assert.deepEqual(cio.dados, { indice: 57.85 });
  assert.deepEqual(desc.dados, { duracao: "11:00", tipo: "Pré-parto moderado" });
  assert.deepEqual(saude.dados, { indice: 57 });
  assert.deepEqual(sec.dados, { dias_prenhez: 120 });
  assert.deepEqual(aborto.dados, { dias_prenhez: 129 });
});

test("eventosColar: a LISTA de animais é reconhecida (arquivo errado)", () => {
  const r = eventosColar("ID anim.,Grupo,Status\nALINE,Default,Prenha\n");
  assert.deepEqual(r, { eventos: [], lista: true });
});

test("textoEvento: em português", () => {
  const { eventos } = eventosColar(ARQUIVO);
  assert.equal(textoEvento(eventos[3]), "🔥 Cio (índice 57,85)");
  assert.equal(textoEvento(eventos[0]), "🍼 Parto (lactação 2, fácil)");
  assert.equal(textoEvento(eventos[4]), "⚠️ Desconforto: Pré-parto moderado (11:00 h)");
});

test("dataSugerida: cio da noite = dia seguinte, sem passar de hoje", () => {
  assert.equal(dataSugerida({ tipo: "cio", quando: "2026-12-16T23:00:00-03:00" }, "2026-12-24"), "2026-12-17");
  assert.equal(dataSugerida({ tipo: "cio", quando: "2026-12-16T06:00:00-03:00" }, "2026-12-24"), "2026-12-16");
  assert.equal(dataSugerida({ tipo: "cio", quando: "2026-12-24T20:00:00-03:00" }, "2026-12-24"), "2026-12-24");
  assert.equal(dataSugerida({ tipo: "inseminacao", quando: "2026-12-17T07:37:00-03:00" }, "2026-12-24"), "2026-12-17");
  assert.equal(diaDoEvento("2026-12-17T01:30:00+00:00"), "2026-12-16"); // 22h30 em Brasília
});

test("montarLancamento: cobertura com o touro da lista", () => {
  const touros = [{ id: 7, nome: "Nestor" }];
  assert.equal(touroPeloNome("NESTOR", touros).id, 7);
  const ev = { tipo: "inseminacao", animal_id: 5, quando: "2026-12-17T07:37:00-03:00", dados: { touro: "NESTOR" } };
  const r = montarLancamento(ev, { touro_id: 7, tipo_cobertura: "ia", sexado: true }, { hoje: "2026-12-24", nome: "Rosa", touros });
  assert.equal(r.operacao, "rebanho");
  assert.equal(r.evento.tipo, "cobertura");
  assert.equal(r.evento.data, "2026-12-17");
  assert.equal(r.evento.touro_id, 7);
  assert.equal(r.evento.sexado, true);
  assert.match(r.evento.observacoes, /^Do colar \(SenseHub\)/);
  // monta não tem sexado; touro sem cadastro vai como texto
  const m = montarLancamento(ev, { touro_texto: "Zeus", tipo_cobertura: "monta", sexado: true }, { hoje: "2026-12-24", nome: "Rosa", touros });
  assert.equal(m.evento.sexado, false);
  assert.equal(m.evento.touro_texto, "Zeus");
});

test("montarLancamento: parto pede a cria; aborto não; futuro e sem animal recusados", () => {
  const ev = { tipo: "parto", animal_id: 3, quando: "2026-12-21T10:48:00-03:00", dados: {} };
  assert.ok(montarLancamento(ev, {}, { hoje: "2026-12-24", nome: "Laura" }).problema);
  const p = montarLancamento(ev, { sexo: "femea", situacao_nascimento: "viva", nome_cria: "Lua" }, { hoje: "2026-12-24", nome: "Laura" });
  assert.deepEqual(p.evento.parto.crias, [{ sexo: "femea", situacao_nascimento: "viva", nome: "Lua" }]);
  const a = montarLancamento({ ...ev, tipo: "aborto" }, {}, { hoje: "2026-12-24", nome: "Viviane" });
  assert.equal(a.evento.parto.tipo, "aborto");
  assert.deepEqual(a.evento.parto.crias, []);
  assert.ok(montarLancamento(ev, { data: "2027-01-01", sexo: "femea", situacao_nascimento: "viva" }, { hoje: "2026-12-24", nome: "L" }).problema);
  assert.ok(montarLancamento({ ...ev, animal_id: null }, {}, { hoje: "2026-12-24", nome: "L" }).problema);
});

test("montarLancamento: alerta de saúde vira ocorrência (a doença é escolhida)", () => {
  const ev = { tipo: "desconforto", animal_id: 9, quando: "2026-11-01T16:11:00-03:00", dados: {} };
  const doencas = [{ codigo: "mastite_clinica", nome: "Mastite clínica", pede_quarto: true }, { codigo: "febre", nome: "Febre", pede_quarto: false }];
  assert.ok(montarLancamento(ev, {}, { hoje: "2026-12-24", nome: "V", doencas }).problema);
  assert.ok(montarLancamento(ev, { doenca: "mastite_clinica" }, { hoje: "2026-12-24", nome: "V", doencas }).problema);
  const r = montarLancamento(ev, { doenca: "febre", gravidade: "2" }, { hoje: "2026-12-24", nome: "V", doencas });
  assert.equal(r.operacao, "sanidade");
  assert.deepEqual(r.evento.animais, [9]);
  assert.equal(r.evento.gravidade, 2);
  assert.equal("quartos" in r.evento, false); // sem o campo: o banco recusava o null do JSON
  const m = montarLancamento(ev, { doenca: "mastite_clinica", quartos: ["AD"] }, { hoje: "2026-12-24", nome: "V", doencas });
  assert.deepEqual(m.evento.quartos, ["AD"]);
});
