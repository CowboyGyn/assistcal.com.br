import { test } from "node:test";
import assert from "node:assert/strict";
import { responderConsulta } from "../js/fazenda/consultas.js";

const hoje = "2026-12-24";
const nomes = { vaca_lactacao: "vaca em lactação", novilha_prenhe: "novilha prenhe", vaca_seca: "vaca seca" };
const op = { hoje, nomes };

test("sem cópia pede para sincronizar", () => {
  assert.match(responderConsulta("secar", {}, op), /Sincronize/);
  assert.match(responderConsulta("saldo", {}, op), /Sincronize/);
});

test("saldo e gastos só para o financeiro", () => {
  const c = { despesas: { financeiro: false, despesas: [] }, gerencial: { saldos: [] }, gastos: { financeiro: false, itens: [] } };
  assert.match(responderConsulta("saldo", c, op), /🔒/);
  assert.match(responderConsulta("gastos", c, op), /🔒/);
  c.despesas.financeiro = true;
  c.gerencial.saldos = [{ nome: "Sicoob", saldo_atual: 1234.5 }, { nome: "Caixa", saldo_atual: -100 }];
  assert.equal(responderConsulta("saldo", c, op), "💰 Saldos\n- Sicoob: R$ 1.234,50\n- Caixa: R$ -100,00\nTOTAL: R$ 1.134,50");
});

test("gastos do mês: aprovado, pendente e maiores", () => {
  const c = {
    despesas: { financeiro: true },
    gastos: { itens: [
      { id: 1, d: "2026-12-02", s: "aprovada", f: "Coop", x: "Ração", v: 1000 },
      { id: 2, d: "2026-12-10", s: "pendente", f: "Posto", x: "Diesel", v: 250.5 },
      { id: 3, d: "2026-11-30", s: "aprovada", f: "Velho", x: "Fora do mês", v: 999 },
    ] },
  };
  const t = responderConsulta("gastos", c, op);
  assert.match(t, /01\/12\/2026 a 24\/12\/2026/);
  assert.match(t, /Aprovados: R\$ 1\.000,00/);
  assert.match(t, /Pendentes: R\$ 250,50/);
  assert.match(t, /TOTAL: R\$ 1\.250,50/);
  assert.match(t, /Posto · Diesel: R\$ 250,50 \(pendente\)/);
  assert.doesNotMatch(t, /Fora do mês/);
});

test("pendentes: despesas e receitas", () => {
  assert.equal(responderConsulta("pendentes", { despesas: { despesas: [], receitas: [] } }, op), "✅ Nada pendente de aprovação.");
  const t = responderConsulta("pendentes", { despesas: {
    despesas: [{ id: 74, fornecedor_nome: "Auto Posto", data_emissao: "2025-08-06", valor_total: 100 }],
    receitas: [{ id: 7, cliente_nome: "Nestlé", referencia: "2026-07", valor_liquido: 153319.48 }],
  } }, op);
  assert.match(t, /Despesas \(1\), R\$ 100,00:\n- nº 74 Auto Posto, 06\/08\/2025: R\$ 100,00/);
  assert.match(t, /- nº 7 Nestlé, ref\. 07\/2026: R\$ 153\.319,48/);
});

test("secar, partos e carência pela data de hoje", () => {
  const rebanho = {
    animais: [
      { animal_id: 1, nome: "Mimosa", categoria: "vaca_lactacao", prenhe: true, previsao_parto: "2027-02-01" },  // 39 dias
      { animal_id: 2, nome: "Estrela", categoria: "vaca_lactacao", prenhe: true, previsao_parto: "2027-04-01" }, // 98 dias
      { animal_id: 3, brinco: "16", nome: "Acerola", categoria: "novilha_prenhe", prenhe: true, previsao_parto: "2026-12-20" }, // passou 4
      { animal_id: 4, nome: "Pintada", categoria: "vaca_seca", prenhe: false },
    ],
    carencias: [
      { animal_id: 4, leite_liberado_em: "2026-12-28", carne_liberada_em: "2026-12-20", produtos: "Mastite X" },
      { animal_id: 1, leite_liberado_em: "2026-12-23", carne_liberada_em: null, produtos: "Já venceu" },
    ],
  };
  const secar = responderConsulta("secar", { rebanho }, op);
  assert.match(secar, /Mimosa: parto previsto 01\/02\/2027 \(faltam 39 dias\)/);
  assert.doesNotMatch(secar, /Estrela/);
  const partos = responderConsulta("partos", { rebanho }, op);
  assert.match(partos, /16 - Acerola \(novilha prenhe\): 20\/12\/2026, ⚠️ passou 4 dias/);
  assert.doesNotMatch(partos, /Mimosa/);
  const car = responderConsulta("carencia", { rebanho }, op);
  assert.equal(car, "💊 Em carência hoje:\n- Pintada (vaca seca): leite libera em 28/12/2026 (Mastite X)");
});

test("resumo do rebanho pelo painel", () => {
  const painel = {
    rebanho: { ativos: 15, animais_com_alerta: 6, por_categoria: { vaca_lactacao: 2, vaca_seca: 2 } },
    vacas: { em_lactacao: 2, secas: 2, pct_lactacao: 50, del_medio: 104 },
    leite: { ultimo_controle: "2026-12-23", vacas_pesadas: 2, total_litros: 22, media_vaca: 11 },
    reproducao: { vacas_prenhes: 1, pct_vacas_prenhes: 25, novilhas_prenhes: 1, dg_pendente: 1, vazias_del_alto: 0, repetidoras: 0, partos_30d: 1, secar_60d: 1, diagnosticos_12m: 1, taxa_concepcao: 100 },
    recria: { bezerros_sem_desmama: 3, novilhas_abaixo_meta: 1 },
  };
  const t = responderConsulta("rebanho", { rebanho: { animais: [], painel } }, op);
  assert.match(t, /Ativos: 15 \(6 com alerta\)/);
  assert.match(t, /- vaca em lactação: 2/);
  assert.match(t, /50% em lactação/);
  assert.match(t, /Último controle 23\/12\/2026: 2 vacas, 22 L, média 11 L\/vaca/);
  assert.match(t, /Taxa de concepção \(12 meses\): 100%/);
});
