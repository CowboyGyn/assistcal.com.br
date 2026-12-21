// Montador de relatórios sem SQL (js/fazenda/relatorio.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSUNTOS, PRONTOS, montarLinhas, aplicar, totais, paraCsv, formatar, rotuloAnimal } from "../js/fazenda/relatorio.js";

const HOJE = "2026-12-21";
const copias = {
  rebanho: {
    animais: [
      { animal_id: 1, brinco: "10", nome: "Mimosa", sexo: "femea", data_nascimento: "2020-01-01", nascimento_aproximado: true,
        categoria: "vaca_lactacao", alertas: ["vazia"], prenhe: false, previsao_parto: null },
      { animal_id: 2, brinco: "11", nome: "11", sexo: "femea", data_nascimento: "2022-06-15", categoria: "vaca_seca",
        alertas: [], prenhe: true, previsao_parto: "2027-02-10" },
      { animal_id: 3, brinco: null, nome: "Trovão", sexo: "macho", data_nascimento: "2026-09-21", categoria: "bezerro_aleitamento", alertas: [] },
    ],
    carencias: [{ animal_id: 1, leite_liberado_em: "2026-12-25", carne_liberada_em: null }],
  },
  historico: {
    animais: [{ id: 1, raca: "holandes", fracao_holandes: "desconhecido", mae: "07", pai: "JEDHOT", origem: "comprado", elite: true }],
    eventos: [
      { a: 1, d: "2026-09-01", t: "parto", x: "🍼 4º parto" },
      { a: 1, d: "2025-08-01", t: "parto", x: "🍼 3º parto" },
      { a: 1, d: "2026-11-01", t: "cobertura", x: "IA JEDHOT" },
      { a: 1, d: "2026-08-01", t: "cobertura", x: "IA (ciclo anterior)" },
      { a: 2, d: "2026-03-01", t: "parto", x: "🍼 2º parto" },
      { a: 2, d: "2026-05-10", t: "aplicacao", x: "💉 Vermífugo" },
    ],
    leite: [
      { a: 1, d: "2026-12-20", o1: 12, o2: 10.5, o3: null, t: 22.5 },
      { a: 1, d: "2026-12-01", o1: null, o2: null, o3: null, t: 25 },
      { a: 1, d: "2026-10-01", o1: null, o2: null, o3: null, t: 30 },
    ],
  },
  pastos: { lotes: [{ nome: "Lac 01", animais_ids: [{ animal_id: 1, entrada: "2026-12-01" }] }] },
  gastos: { itens: [
    { id: 5, d: "2026-02-01", s: "aprovada", f: "Coopersil", x: "Sal; mineral", v: 1234.5, c: 7, k: 1 },
    { id: 6, d: "2025-12-01", s: "pendente", f: "Posto", x: "Diesel", v: 100, c: null, k: null },
  ] },
  plano: { plano: [{ id: 7, codigo: "2.01.03", nome: "Sal mineral" }], centros: [{ id: 1, nome: "Pecuária de Leite" }] },
};

test("animais: partos, DEL, coberturas do ciclo, lote, leite e carência", () => {
  const [m, a11, trovao] = montarLinhas("animais", copias, HOJE);
  assert.equal(m.partos, 4);
  assert.equal(m.ultimo_parto, "2026-09-01");
  assert.equal(m.del, 111);
  assert.equal(m.coberturas_ciclo, 1);          // a de agosto é do ciclo anterior
  assert.equal(m.ultima_cobertura, "2026-11-01");
  assert.equal(m.lote, "Lac 01");
  assert.equal(m.leite_ultimo, 22.5);
  assert.equal(m.leite_media30, 23.8);          // (22,5 + 25) / 2
  assert.equal(m.carencia_leite, "2026-12-25");
  assert.equal(m.fracao, "desconhecida");
  assert.equal(m.categoria, "vaca em lactação");
  assert.equal(m.idade_meses, 83);
  assert.equal(a11.del, null);                  // seca: sem DEL
  assert.equal(a11.partos, 2);
  assert.equal(trovao.partos, null);            // macho
  assert.equal(rotuloAnimal(copias.rebanho.animais[1]), "11");
});

test("leite: DEL e nº de partos NA DATA da pesagem", () => {
  const linhas = montarLinhas("leite", copias, HOJE);
  const out = linhas.find((l) => l.data === "2026-10-01");
  assert.equal(out.del, 30);
  assert.equal(out.partos, 4);
  assert.equal(out.animal, "10 - Mimosa");
});

test("filtros: texto sem acento, número, data e sim/não", () => {
  const linhas = montarLinhas("animais", copias, HOJE);
  const m = (filtros) => aplicar(linhas, { assunto: "animais", filtros }, HOJE).map((l) => l.nome);
  assert.deepEqual(m([{ coluna: "categoria", op: "igual", valor: "Vaca em lactacao" }]), ["Mimosa"]);
  assert.deepEqual(m([{ coluna: "nome", op: "contem", valor: "trovao" }]), ["Trovão"]);
  assert.deepEqual(m([{ coluna: "del", op: "maior", valor: "100" }]), ["Mimosa"]);
  assert.deepEqual(m([{ coluna: "del", op: "vazio" }]), ["11", "Trovão"]);
  assert.deepEqual(m([{ coluna: "prenhe", op: "sim" }]), ["11"]);
  assert.deepEqual(m([{ coluna: "nascimento", op: "entre", valor: "2022-01-01", valor2: "" }]), ["11", "Trovão"]);
  assert.deepEqual(m([{ coluna: "nascimento", op: "ultimos", valor: "100" }]), ["Trovão"]);
});

test("ordem: decrescente com os vazios no fim; várias colunas", () => {
  const linhas = montarLinhas("animais", copias, HOJE);
  const r = aplicar(linhas, { assunto: "animais", ordem: [{ coluna: "del", desc: true }, { coluna: "nome", desc: false }] }, HOJE);
  assert.deepEqual(r.map((l) => l.nome), ["Mimosa", "11", "Trovão"]);
});

test("eventos: filtro pelos tipos do modelo pronto de sanidade", () => {
  const pronto = PRONTOS.find((p) => p.nome.startsWith("Sanidade"));
  const r = aplicar(montarLinhas("eventos", copias, HOJE), pronto, HOJE);
  assert.deepEqual(r.map((l) => l.tipo), ["Aplicação"]);
});

test("gastos: conta e centro pelo nome; @inicio_ano; totais", () => {
  const linhas = montarLinhas("gastos", copias, HOJE);
  assert.equal(linhas[0].conta, "2.01.03 Sal mineral");
  assert.equal(linhas[1].conta, "(sem conta)");
  const pronto = PRONTOS.find((p) => p.assunto === "gastos");
  const r = aplicar(linhas, pronto, HOJE);
  assert.deepEqual(r.map((l) => l.despesa), [5]);
  const cols = ASSUNTOS.gastos.colunas;
  assert.deepEqual(totais(cols, linhas).valor, { soma: 1334.5, media: 667.25, n: 2 });
  const despesa = totais(cols, linhas).despesa;      // nº da despesa: soma não faz sentido
  assert.equal(despesa.soma, null);
});

test("planilha CSV: BOM, ponto e vírgula, decimal com vírgula, data dd/mm/aaaa, aspas", () => {
  const cols = ASSUNTOS.gastos.colunas.filter((x) => ["data", "descricao", "valor"].includes(x.id));
  const csv = paraCsv(cols, montarLinhas("gastos", copias, HOJE).slice(0, 1));
  assert.equal(csv, '\uFEFFData da nota;Descrição;Valor (R$)\r\n01/02/2026;"Sal; mineral";1234,5\r\n');
  assert.equal(formatar(1234.5, { tipo: "numero", casas: 2 }), "1.234,50");
  assert.equal(formatar(true, { tipo: "simnao" }), "Sim");
});

test("todos os modelos prontos usam colunas que existem", () => {
  for (const p of PRONTOS) {
    const ids = new Set(ASSUNTOS[p.assunto].colunas.map((x) => x.id));
    for (const col of [...p.colunas, ...p.filtros.map((f) => f.coluna), ...p.ordem.map((o) => o.coluna)]) {
      assert.ok(ids.has(col), `${p.nome}: coluna ${col}`);
    }
  }
});

test("planilha CSV: brinco com zero na frente continua com o zero no Excel", () => {
  const cols = [{ id: "brinco", nome: "Brinco", tipo: "texto" }];
  assert.equal(paraCsv(cols, [{ brinco: "033" }, { brinco: "12" }, { brinco: "SI2" }]),
    '\uFEFFBrinco\r\n="033"\r\n12\r\nSI2\r\n');
});
