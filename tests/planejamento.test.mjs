import test from "node:test";
import assert from "node:assert/strict";
import {
  mediana, grupoDe, mesesDoHistorico, serieDe, sugerirLinha, precoLeiteSugerido, pctVendido,
  premissasDaFazenda, faltando, fracaoFemea, uaDaFazenda, naoVendidoPorMes, naoVendidoMensal, projetarRebanho, planoDoLeite, consumoDasDietas, necessidadeVolumoso, areaDePasto, mesesNoPasto, volumosoInicial, linhaDaConta, contasDaLinha, linhasSugeridas, volumosoEmReais, resultadoPrevisto,
} from "../js/fazenda/planejamento.js";

test("mediana e grupo", () => {
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), null);
  assert.equal(grupoDe("2.01.01.01"), "2.01.01");
  assert.equal(grupoDe("1.02.01"), "1.02");
  assert.equal(grupoDe("1.06"), null);
});

test("meses do histórico vão do 1º dado até o mês passado", () => {
  const hist = [{ m: "2026-06-01", c: "x", v: 1 }, { m: "2026-12-01", c: "x", v: 1 }];
  assert.deepEqual(mesesDoHistorico(hist, "2026-12-25"),
    ["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"]);
});

test("6 a 11 meses: mediana × inflação; mês sem lançamento conta zero", () => {
  const meses = ["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"];
  const serie = serieDe([
    { m: "2026-06-01", c: "2.01.01.01", v: 1000 }, { m: "2026-07-01", c: "2.01.01.01", v: 1000 },
    { m: "2026-08-01", c: "2.01.01.01", v: 5000 }, { m: "2026-09-01", c: "2.01.01.02", v: 200 },
    { m: "2026-10-01", c: "2.01.01.01", v: 1200 },
  ], ["2.01.01.01", "2.01.01.02"]);
  // valores: 1000, 1000, 5000, 200, 1200, 0 → mediana 1000 (o pico de 5000 não puxa)
  const s = sugerirLinha(serie, meses, 5);
  assert.equal(s.valores[0], 1050);
  assert.equal(s.valores[11], 1050);
  assert.equal(sugerirLinha(serie, meses.slice(1), 5), null);
});

test("12 a 23 meses: mesmo mês do ano passado com a mediana de 12", () => {
  const meses = [];
  const hist = [];
  for (let i = 0; i < 12; i += 1) {
    const m = `2026-${String(i + 1).padStart(2, "0")}-01`;
    meses.push(m);
    hist.push({ m, c: "a", v: i === 2 ? 5000 : 1000 }); // março = silagem
  }
  const s = sugerirLinha(serieDe(hist, ["a"]), meses, 0);
  assert.equal(s.valores[2], 3000); // (5000 + 1000) / 2
  assert.equal(s.valores[0], 1000);
});

test("24+ meses: mediana do mesmo mês", () => {
  const meses = [];
  const hist = [];
  for (const ano of [2025, 2026]) for (let k = 1; k <= 12; k += 1) {
    const m = `${ano}-${String(k).padStart(2, "0")}-01`;
    meses.push(m);
    hist.push({ m, c: "a", v: k === 3 ? (ano === 2025 ? 4000 : 6000) : 1000 });
  }
  const s = sugerirLinha(serieDe(hist, ["a"]), meses, 10);
  assert.equal(s.valores[2], 5500);
  assert.equal(s.valores[5], 1100);
});

test("preço do leite e % vendido", () => {
  const leite = [{ m: "2026-07-01", litros: 1000, bruto: 2500 }, { m: "2026-08-01", litros: 1000, bruto: 2700 }];
  const p = precoLeiteSugerido(leite, 0);
  assert.equal(p[6], 2.5);
  assert.equal(p[0], 2.6); // sem janeiro: mediana de todos
  const pct = pctVendido([{ m: "2026-07-01", litros_dia: 34 }], [{ m: "2026-07-01", litros: 1000 }]);
  assert.equal(pct, 94.9);
});

test("premissas: sem dados a tela pede; período seco padrão 60", () => {
  const p = premissasDaFazenda({ iep_dias: 400, iep_n: 1, seco_n: 0, vacas_hoje: 2, litros_n: 0 });
  assert.equal(p.seco.valor, 60);
  assert.deepEqual(faltando(p).sort(), ["descarte", "idade1", "iep", "litrosMulti"]);
  const q = premissasDaFazenda({ iep_dias: 410, iep_n: 8, seco_dias: 55, seco_n: 6, idade_1parto_meses: 27, idade_1parto_n: 4,
    vacas_hoje: 30, descarte_pct: 22, litros_multipara: 20, litros_n: 40 });
  assert.equal(q.seco.valor, 55);
  assert.deepEqual(faltando(q), []);
});

const P = {
  iep: { valor: 400, origem: "fazenda" }, seco: { valor: 60, origem: "padrao" }, idade1: { valor: 26, origem: "fazenda" },
  descarte: { valor: 0, origem: "fazenda" }, litrosMulti: { valor: 20, origem: "fazenda" }, litrosPrim: { valor: null, origem: "estimado" },
};

test("projeção: vaca prenhe seca 60 dias antes do parto e volta a parir", () => {
  const vaca = { id: 1, sexo: "femea", produziu: true, em_lactacao: true, ultimo_parto: "2026-06-01", partos: 2,
    prenhe: true, previsao_parto: "2027-05-01", nascimento: "2021-01-01", meses: 70 };
  const meses = projetarRebanho([vaca], P, 2027, "2026-12-25");
  assert.equal(meses[0].lactacao, 1);          // janeiro em lactação
  assert.equal(meses[2].secas, 1);             // seca desde 01/03
  assert.equal(meses[4].partos, 1);            // pariu em maio
  assert.equal(meses[5].lactacao, 1);
  assert.ok(meses[5].litrosDia > meses[0].litrosDia); // pico depois do parto
});

test("projeção: novilha vazia pare pela idade ao 1º parto e vira primípara", () => {
  const nov = { id: 3, sexo: "femea", produziu: false, prenhe: false, nascimento: "2025-03-01", meses: 21 };
  const meses = projetarRebanho([nov], P, 2027, "2026-12-25");
  // pela idade (26 meses) pariria em 05/2027, mas está VAZIA hoje: 1º cio (nº 3 → 21 dias) + gestação = 25/10/2027
  assert.equal(meses[0].novilhas, 1);
  assert.equal(meses[8].novilhas, 1);
  assert.equal(meses[10].primiparas, 1);
  assert.equal(meses[11].bezerras, 0.5);       // a cria fêmea (metade)
  // bezerra de 12 meses: pela idade só pare em 2028, fica novilha o ano todo
  const nova = projetarRebanho([{ id: 3, sexo: "femea", produziu: false, prenhe: false, nascimento: "2026-01-01", meses: 12 }], P, 2027, "2026-12-25");
  assert.equal(nova[11].novilhas, 1);
  assert.equal(nova[11].primiparas, 0);
});

test("projeção: descarte de 20% ao ano tira vacas aos poucos", () => {
  const vaca = { id: 1, sexo: "femea", produziu: true, em_lactacao: false, ultimo_parto: "2026-01-01", partos: 3,
    prenhe: true, previsao_parto: "2028-06-01", nascimento: "2020-01-01", meses: 80 };
  const meses = projetarRebanho([vaca], { ...P, descarte: { valor: 20 } }, 2027, "2026-12-25");
  assert.ok(meses[11].secas > 0.79 && meses[11].secas < 0.82);
});

test("leite, volumoso e pasto", () => {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, lactacao: 10, secas: 2, novilhas: 5, bezerras: 3, litrosDia: 200, litrosMes: 6000 }));
  const leite = planoDoLeite(meses, 95, Array(12).fill(2.5));
  assert.equal(leite[0].vendidos, 5700);
  assert.equal(leite[0].receita, 14250);
  const consumo = consumoDasDietas([{ categoria: "lactacao", volumosos: [{ alimento_id: 3, nome: "Silagem", kg_mn: 30 }] },
    { categoria: "lactacao", volumosos: [{ alimento_id: 3, nome: "Silagem", kg_mn: 40 }] }]);
  assert.equal(consumo[0].kg.lactacao, 35);
  // 10 vacas × 35 kg × 365 dias = 127,75 t; perdas 15% → 150,3 t; estoque 20 → falta 130,3; 45 t/ha → 2,9 ha
  const n = necessidadeVolumoso(meses, 2027, { origem: "produz", kg: { lactacao: 35 }, perdas_pct: 15, estoque_t: 20, produtividade_t_ha: 45 });
  assert.ok(Math.abs(n.consumo_t - 127.75) < 0.06);
  assert.equal(n.falta_t, 130.3);
  assert.equal(n.plantar_ha, 2.9);
  const c = necessidadeVolumoso(meses, 2027, { origem: "compra", kg: { lactacao: 35 }, perdas_pct: 0, preco_t: 300,
    meses: [false, false, false, false, false, true, true, true, true, false, false, false] });
  assert.equal(c.comprar_t, 42.7); // jun–set = 122 dias × 350 kg
  const pasto = areaDePasto(meses, { aguas: 5, seca: 2 });
  assert.equal(pasto[0].ua, 19.25); // 10×1,25 + 2×1,25 + 5×0,7 + 3×0,25
  assert.equal(pasto[0].area_ha, 3.85);
  assert.equal(pasto[6].area_ha, 9.63);
});

test("sêmen sexado: fêmeas pela fazenda; sem dados 90% e 50%", () => {
  const sem = premissasDaFazenda({});
  assert.equal(fracaoFemea(sem, true), 0.9);
  assert.equal(fracaoFemea(sem, false), 0.5);
  assert.equal(fracaoFemea(sem, null), 0.5); // sem inseminações registradas: convencional
  const com = premissasDaFazenda({ femeas_sexado_pct: 88, femeas_sexado_n: 25, femeas_conv_pct: 47, femeas_conv_n: 40,
    uso_sexado_pct: 50, uso_sexado_n: 30 });
  assert.equal(fracaoFemea(com, true), 0.88);
  assert.equal(fracaoFemea(com, null), 0.675); // metade sexado: (0,88 + 0,47) ÷ 2
  // vaca prenhe de sexado: a cria de maio vale 0,9 bezerra
  const vaca = { id: 1, sexo: "femea", produziu: true, em_lactacao: true, ultimo_parto: "2026-06-01", partos: 2,
    prenhe: true, previsao_parto: "2027-05-01", sexado: true, nascimento: "2021-01-01", meses: 70 };
  const meses = projetarRebanho([vaca], { ...sem, ...P }, 2027, "2026-12-25");
  assert.equal(meses[11].bezerras, 0.9);
});

test("UA pelo peso da fazenda; sem peso do grupo, pela proporção das vacas; sem nada, o padrão", () => {
  const ua = uaDaFazenda({ lactacao: { kg: 585, n: 12 }, seca: { kg: 600, n: 2 }, novilha: { kg: 360, n: 5 } });
  assert.equal(ua.lactacao.valor, 1.3);
  assert.equal(ua.lactacao.origem, "fazenda");
  assert.equal(ua.novilha.valor, 0.8);
  assert.equal(ua.seca.origem, "peso_das_vacas"); // só 2 secas pesadas: usa as vacas (585)
  assert.equal(ua.seca.valor, 1.3);
  assert.equal(ua.bezerra.valor, 0.26);            // 585 × 0,2 = 117 kg
  assert.equal(uaDaFazenda({}).novilha.origem, "padrao");
  assert.throws(() => projetarRebanho([], premissasDaFazenda({}), 2027, "2026-12-25"), /intervalo entre partos/);
  const pasto = areaDePasto([{ mes: 1, lactacao: 10, secas: 0, novilhas: 0, bezerras: 0 }], { aguas: 5, seca: 2 }, ua);
  assert.equal(pasto[0].ua, 13);
});

test("leite não vendido por mês: só os meses com controle e demonstrativo", () => {
  const meses = naoVendidoPorMes(
    [{ m: "2026-07-01", litros_dia: 100, dias: 1, vacas: 5 }, { m: "2026-08-01", litros_dia: 100 }, { m: "2026-09-01", litros_dia: 10 }],
    [{ m: "2026-07-01", litros: 2945 }, { m: "2026-09-01", litros: 2900 }]);
  assert.equal(meses.length, 2);              // agosto sem demonstrativo fica de fora
  assert.equal(meses[0].pctNaoVendido, 5);    // 3.100 produzidos, 2.945 vendidos
  assert.equal(meses[1].confiavel, false);    // controle de poucas vacas: vendeu mais que produziu
});

test("leite do dia anotado vale no lugar da pesagem (mês com 15+ dias)", () => {
  const diario = Array.from({ length: 20 }, (_, i) => ({ d: `2026-07-${String(i + 1).padStart(2, "0")}`, v: 90, b: 6, c: 1, x: 3 }));
  diario.push({ d: "2026-08-01", v: 100, b: 50 }); // agosto: 1 dia só, não vale
  const meses = naoVendidoMensal(diario,
    [{ m: "2026-07-01", litros_dia: 100 }, { m: "2026-08-01", litros_dia: 100 }],
    [{ m: "2026-07-01", litros: 2945 }, { m: "2026-08-01", litros: 2945 }]);
  assert.equal(meses.length, 2);
  assert.equal(meses[0].fonte, "diario");
  assert.equal(meses[0].pctNaoVendido, 10);   // 6 + 1 + 3 de 100
  assert.equal(meses[1].fonte, "pesagem");    // agosto volta para a pesagem
  assert.equal(pctVendido([], [], diario), 90);
});

test("volumoso: custo da lavoura, quem está no pasto e o ponto de partida pelas dietas", () => {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, lactacao: 10, secas: 2, novilhas: 5, bezerras: 3 }));
  const n = necessidadeVolumoso(meses, 2027, { origem: "produz", kg: { lactacao: 35 }, perdas_pct: 15, estoque_t: 20,
    produtividade_t_ha: 45, custo_ha: 6000 });
  assert.equal(n.custo, 17400); // 2,9 ha × 6.000
  const pasto = mesesNoPasto(meses, { lactacao: "cocho", seca: "pasto", novilha: "aguas", bezerra: "cocho" });
  assert.equal(pasto[0].lactacao, 0);
  assert.equal(pasto[0].novilhas, 5);   // janeiro = águas
  assert.equal(pasto[6].novilhas, 0);   // julho = seca, no cocho
  assert.equal(pasto[6].secas, 2);
  assert.equal(areaDePasto(pasto, { aguas: 5, seca: 2 })[6].ua, 2.5); // só as 2 secas
  const sem = volumosoInicial({ dietas: [{ categoria: "lactacao", volumosos: [{ alimento_id: 3, nome: "Silagem", kg_mn: 30 }] }],
    pastos: { piquetes: 0 } });
  assert.equal(sem.itens[0].kg.lactacao, 30);
  assert.equal(sem.sistema.lactacao, "cocho");
  assert.equal(sem.sistema.novilha, "pasto");
  const com = volumosoInicial({ dietas: [], pastos: { piquetes: 3, capacidade_aguas: 5, capacidade_seca: 2 } });
  assert.equal(com.sistema.lactacao, "pasto");
  assert.equal(com.capacidade.aguas, 5);
});

const CONTAS = [
  { codigo: "1.01.01", natureza: null, tipo: "receita", nome: "Venda de leite" },
  { codigo: "1.01.01.01", natureza: "operacional", tipo: "receita", nome: "Leite indústria" },
  { codigo: "1.01.02", natureza: null, tipo: "receita", nome: "Venda de animais" },
  { codigo: "1.01.02.01", natureza: "operacional", tipo: "receita", nome: "Vacas descarte" },
  { codigo: "2.01.01", natureza: null, tipo: "despesa", nome: "Alimentação" },
  { codigo: "2.01.01.01", natureza: "operacional", tipo: "despesa", nome: "Concentrado protéico" },
  { codigo: "2.01.01.04", natureza: "operacional", tipo: "despesa", nome: "Forragens" },
  { codigo: "2.02", natureza: null, tipo: "despesa", nome: "Agricultura" },
  { codigo: "2.02.01", natureza: null, tipo: "despesa", nome: "Fertilizantes" },
  { codigo: "2.02.01.06", natureza: "operacional", tipo: "despesa", nome: "Adubos" },
  { codigo: "2.02.09", natureza: "operacional", tipo: "despesa", nome: "Agricultura - diversos" },
  { codigo: "1.02", natureza: null, tipo: "receita", nome: "Receitas da agricultura" },
  { codigo: "1.02.01", natureza: "operacional", tipo: "receita", nome: "Grãos" },
];

test("linhas do plano: grupo, conta pendurada, leite fora, grupo aberto", () => {
  assert.deepEqual(linhaDaConta("2.01.01.01", CONTAS), { codigo: "2.01.01", nivel: "grupo" });
  assert.deepEqual(linhaDaConta("2.02.09", CONTAS), { codigo: "2.02.09", nivel: "conta" }); // 2.02 tem subgrupo
  assert.deepEqual(linhaDaConta("1.02.01", CONTAS), { codigo: "1.02", nivel: "grupo" });    // 1.02 sem subgrupo
  assert.deepEqual(contasDaLinha({ codigo: "2.01.01", nivel: "grupo" }, CONTAS), ["2.01.01.01", "2.01.01.04"]);
  const hist = [];
  for (let m = 1; m <= 6; m += 1) {
    const mes = `2026-${String(m + 5).padStart(2, "0")}-01`;
    hist.push({ m: mes, c: "2.01.01.01", v: 1000 }, { m: mes, c: "2.01.01.04", v: 200 }, { m: mes, c: "1.01.01.01", v: 9000 },
      { m: mes, c: "2.02.09", v: 50 });
  }
  const l = linhasSugeridas(hist, CONTAS, "2026-12-25", 10);
  assert.deepEqual(l.map((x) => x.codigo), ["2.01.01", "2.02.09"]); // o leite não entra
  assert.equal(l[0].sugeridos[0], 1320); // (1000 + 200) × 1,10
  const aberto = linhasSugeridas(hist, CONTAS, "2026-12-25", 0, new Set(["2.01.01"]));
  assert.deepEqual(aberto.map((x) => `${x.nivel}:${x.codigo}`), ["conta:2.01.01.01", "conta:2.01.01.04", "conta:2.02.09"]);
  const extra = linhasSugeridas(hist, CONTAS, "2026-12-25", 0, new Set(), [{ codigo: "1.01.02", nivel: "grupo" }]);
  assert.equal(extra.find((x) => x.codigo === "1.01.02").base, "sem histórico");
  const raro = linhasSugeridas([...hist, { m: "2026-08-01", c: "1.02.01", v: 700 }], CONTAS, "2026-12-25", 0);
  const graos = raro.find((x) => x.codigo === "1.02");
  assert.equal(graos.sugeridos[0], 0);   // só 1 mês em 6: a mediana dá zero
  assert.equal(graos.ultimos12, 700);   // a tela avisa quanto foi
});

test("volumoso em reais e resultado previsto", () => {
  const v = volumosoEmReais(
    [{ custo: 1200, porMes: [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0] }, { custo: 6000, porMes: [] }],
    [{ origem: "compra" }, { origem: "produz" }]);
  assert.equal(v.compra[3], 400);
  assert.equal(v.compra[0], 0);
  assert.equal(v.lavoura[9], 3000);
  const r = resultadoPrevisto(Array(12).fill(10000), [{ tipo: "despesa", valores: Array(12).fill(6000) },
    { tipo: "receita", valores: Array(12).fill(500) }]);
  assert.deepEqual(r[0], { leite: 10000, receitas: 500, despesas: 6000, resultado: 4500 });
});
