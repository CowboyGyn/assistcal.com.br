// Contas do 📅 Planejamento anual (puras, sem tela; scripts 108 e 109).
//   * sugestão de cada linha pela MEDIANA do histórico + inflação;
//   * projeção do rebanho mês a mês (partos, secagens, descarte, novilhas que parem);
//   * litros por mês pela curva de lactação da fazenda;
//   * volumoso necessário (toneladas, hectares a plantar ou a comprar) e área de pasto.
// Tudo com números da FAZENDA quando há dados; sem eles, o que a pessoa informar.

const DIA = 86400000;
export const GESTACAO = 283;
export const SECO_PADRAO = 60;
const MIN_DADOS = 3; // abaixo disso o número da fazenda não vale: a tela pede

const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const r1 = (v) => Math.round((v + Number.EPSILON) * 10) / 10;
const dt = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
const isoDe = (d) => d.toISOString().slice(0, 10);
export const somarDias = (iso, n) => isoDe(new Date(dt(iso).getTime() + Math.round(n) * DIA));
export const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / DIA);
export const mesIso = (ano, m) => `${ano}-${String(m).padStart(2, "0")}-01`;
export const diasNoMes = (ano, m) => new Date(Date.UTC(ano, m, 0)).getUTCDate();

export function mediana(lista) {
  const v = (lista || []).filter((x) => x !== null && x !== undefined && !Number.isNaN(Number(x)))
    .map(Number).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// ---------- 1. sugestão pelas linhas do histórico ----------

// grupo de planejamento de uma conta analítica: o "pai" (2.01.01.01 → 2.01.01);
// conta pendurada direto no 1º nível (1.06) não tem grupo: é planejada como conta.
export function grupoDe(codigo) {
  const partes = String(codigo).split(".");
  return partes.length >= 3 ? partes.slice(0, -1).join(".") : null;
}

// meses do histórico: do 1º mês com dado (no máximo 36 meses atrás) até o mês passado
export function mesesDoHistorico(historico, hoje) {
  const atual = `${String(hoje).slice(0, 7)}-01`;
  const meses = (historico || []).map((h) => String(h.m).slice(0, 10)).filter((m) => m < atual).sort();
  if (!meses.length) return [];
  const lista = [];
  let [a, m] = meses[0].split("-").map(Number);
  const [aFim, mFim] = atual.split("-").map(Number);
  while (a < aFim || (a === aFim && m < mFim)) {
    lista.push(mesIso(a, m));
    m += 1;
    if (m > 12) { m = 1; a += 1; }
  }
  return lista.slice(-36);
}

// soma do histórico por mês para um conjunto de códigos de conta
export function serieDe(historico, codigos) {
  const quais = new Set(codigos);
  const serie = new Map();
  for (const h of historico || []) {
    if (!quais.has(h.c)) continue;
    const m = String(h.m).slice(0, 10);
    serie.set(m, (serie.get(m) || 0) + Number(h.v));
  }
  return serie;
}

// 6–11 meses: mediana dos meses; 12–23: (mesmo mês do ano passado + mediana dos últimos 12) ÷ 2;
// 24+: mediana do mesmo mês nos anos anteriores. Tudo × (1 + inflação).
export function sugerirLinha(serie, meses, inflacaoPct) {
  const n = meses.length;
  if (n < 6) return null;
  const valor = (m) => serie.get(m) || 0;
  const fator = 1 + Number(inflacaoPct || 0) / 100;
  const doMes = (k) => meses.filter((m) => Number(m.slice(5, 7)) === k);
  let valores;
  let base;
  if (n < 12) {
    const med = mediana(meses.map(valor));
    valores = Array.from({ length: 12 }, () => med);
    base = `mediana dos ${n} meses`;
  } else if (n < 24) {
    const med12 = mediana(meses.slice(-12).map(valor));
    valores = Array.from({ length: 12 }, (_, i) => {
      const ultimos = doMes(i + 1);
      const mesmo = ultimos.length ? valor(ultimos[ultimos.length - 1]) : med12;
      return (mesmo + med12) / 2;
    });
    base = `mesmo mês do ano passado com a mediana de 12 meses (${n} meses de dados)`;
  } else {
    valores = Array.from({ length: 12 }, (_, i) => mediana(doMes(i + 1).map(valor)) ?? 0);
    base = `mediana do mesmo mês em ${Math.floor(n / 12)} anos`;
  }
  return { valores: valores.map((v) => r2(Math.max(0, v) * fator)), base };
}

// preço do leite: mediana do mesmo mês (bruto ÷ litros); sem o mês, mediana de todos; × inflação
export function precoLeiteSugerido(leiteHist, inflacaoPct) {
  const pontos = (leiteHist || []).filter((l) => Number(l.litros) > 0 && Number(l.bruto) > 0)
    .map((l) => ({ k: Number(String(l.m).slice(5, 7)), p: Number(l.bruto) / Number(l.litros) }));
  if (!pontos.length) return null;
  const geral = mediana(pontos.map((x) => x.p));
  const fator = 1 + Number(inflacaoPct || 0) / 100;
  return Array.from({ length: 12 }, (_, i) => {
    const doMes = pontos.filter((x) => x.k === i + 1).map((x) => x.p);
    return Math.round((doMes.length ? mediana(doMes) : geral) * fator * 1000) / 1000;
  });
}

// leite NÃO vendido por mês: produzido = litros do rebanho no dia de controle (mediana) × dias do mês;
// vendido = litros do demonstrativo do mesmo mês. Só os meses que têm os dois.
// (bezerras, descarte por carência/mastite, consumo da casa, perdas)
export function naoVendidoPorMes(controles, leiteHist) {
  const vendido = new Map((leiteHist || []).map((l) => [String(l.m).slice(0, 10), Number(l.litros)]));
  return (controles || []).map((c) => {
    const m = String(c.m).slice(0, 10);
    const v = vendido.get(m);
    const [a, mm] = m.split("-").map(Number);
    const produzido = Math.round(Number(c.litros_dia) * diasNoMes(a, mm));
    if (!v || !produzido) return null;
    const pctV = (100 * v) / produzido;
    return { m, produzido, vendido: v, pctVendido: r1(pctV), pctNaoVendido: r1(100 - pctV),
      confiavel: pctV > 50 && pctV <= 105, dias: Number(c.dias || 0), vacas: Number(c.vacas || 0) };
  }).filter(Boolean).sort((x, y) => (x.m < y.m ? -1 : 1));
}

// leite NÃO vendido pelo LEITE DO DIA anotado (script 111): soma do mês; vale com 15+ dias anotados
export const DIAS_MINIMOS_DIARIO = 15;
export function naoVendidoDoDiario(diario) {
  const meses = new Map();
  for (const d of diario || []) {
    const m = `${String(d.d).slice(0, 7)}-01`;
    const s = meses.get(m) || { m, dias: 0, v: 0, b: 0, c: 0, x: 0 };
    s.dias += 1;
    s.v += Number(d.v || 0); s.b += Number(d.b || 0); s.c += Number(d.c || 0); s.x += Number(d.x || 0);
    meses.set(m, s);
  }
  return [...meses.values()].map((s) => {
    const total = s.v + s.b + s.c + s.x;
    return { m: s.m, fonte: "diario", dias: s.dias, produzido: Math.round(total), vendido: Math.round(s.v),
      bezerras: Math.round(s.b), consumo: Math.round(s.c), descarte: Math.round(s.x),
      pctVendido: total ? r1((100 * s.v) / total) : null, pctNaoVendido: total ? r1((100 * (total - s.v)) / total) : null,
      confiavel: s.dias >= DIAS_MINIMOS_DIARIO && total > 0 };
  }).sort((x, y) => (x.m < y.m ? -1 : 1));
}

// por mês: o LEITE DO DIA quando o mês tem 15+ dias anotados; senão a conta pela pesagem do leite
export function naoVendidoMensal(diario, controles, leiteHist) {
  const doDiario = new Map(naoVendidoDoDiario(diario).filter((x) => x.confiavel).map((x) => [x.m, x]));
  const pelaPesagem = naoVendidoPorMes(controles, leiteHist).filter((x) => !doDiario.has(x.m))
    .map((x) => ({ ...x, fonte: "pesagem" }));
  return [...doDiario.values(), ...pelaPesagem].sort((x, y) => (x.m < y.m ? -1 : 1));
}

// % do leite produzido que foi vendido: mediana dos meses confiáveis (pesagem fora de 50–105% fica fora:
// costuma ser controle de poucas vacas)
export function pctVendido(controles, leiteHist, diario = []) {
  const pcts = naoVendidoMensal(diario, controles, leiteHist).filter((x) => x.confiavel).map((x) => x.pctVendido);
  return pcts.length ? r1(mediana(pcts)) : null;
}

// ---------- 2. premissas do rebanho ----------

// o que vem da fazenda (com quantos dados) e o que falta a pessoa informar
export function premissasDaFazenda(ind) {
  const i = ind || {};
  const da = (valor, n, minimo = MIN_DADOS) => (valor !== null && valor !== undefined && n >= minimo
    ? { valor: Number(valor), n, origem: "fazenda" } : { valor: null, n: n || 0, origem: "falta" });
  const seco = da(i.seco_dias, i.seco_n);
  return {
    iep: da(i.iep_dias, i.iep_n),
    seco: seco.valor === null ? { valor: SECO_PADRAO, n: seco.n, origem: "padrao" } : seco,
    idade1: da(i.idade_1parto_meses, i.idade_1parto_n),
    descarte: (i.vacas_hoje || 0) >= 5 ? { valor: Number(i.descarte_pct || 0), n: i.saidas_vacas_12m || 0, origem: "fazenda" }
      : { valor: null, n: 0, origem: "falta" },
    litrosMulti: da(i.litros_multipara ?? i.litros_vaca_dia, i.litros_n, 10),
    litrosPrim: i.litros_primipara !== null && i.litros_primipara !== undefined
      ? { valor: Number(i.litros_primipara), n: i.litros_n, origem: "fazenda" } : { valor: null, n: 0, origem: "estimado" },
    // % de fêmeas nas crias: da fazenda com 10+ crias; senão sexado 90% e convencional 50%
    femeaSexado: comPadrao(i.femeas_sexado_pct, i.femeas_sexado_n, 10, FEMEA_SEXADO),
    femeaConv: comPadrao(i.femeas_conv_pct, i.femeas_conv_n, 10, FEMEA_CONVENCIONAL),
    // % das inseminações com sexado (para as prenhezes que ainda vão acontecer); sem dado = 0
    usoSexado: comPadrao(i.uso_sexado_pct, i.uso_sexado_n, 5, 0),
    ua: uaDaFazenda(i.pesos),
  };
}

export const FEMEA_SEXADO = 90;
export const FEMEA_CONVENCIONAL = 50;
function comPadrao(valor, n, minimo, padrao) {
  return valor !== null && valor !== undefined && Number(n) >= minimo
    ? { valor: Number(valor), n: Number(n), origem: "fazenda" } : { valor: padrao, n: Number(n || 0), origem: "padrao" };
}

// UA (450 kg) de cada grupo pelo PESO dos animais da fazenda (mediana, 3+ pesados);
// grupo sem peso: pela proporção do peso das vacas da fazenda; sem nenhum peso, o padrão.
export const UA_PADRAO = { lactacao: 1.25, seca: 1.25, novilha: 0.7, bezerra: 0.25 };
const PROPORCAO_DA_VACA = { lactacao: 1, seca: 1, novilha: 0.6, bezerra: 0.2 };
export function uaDaFazenda(pesos) {
  const ok = (g) => pesos && pesos[g] && Number(pesos[g].n) >= MIN_DADOS ? Number(pesos[g].kg) : null;
  const vaca = mediana([ok("lactacao"), ok("seca")]);
  const ua = {};
  for (const g of Object.keys(UA_PADRAO)) {
    const kg = ok(g);
    if (kg !== null) ua[g] = { valor: r2(kg / 450), kg, n: Number(pesos[g].n), origem: "fazenda" };
    else if (vaca !== null) ua[g] = { valor: r2((vaca * PROPORCAO_DA_VACA[g]) / 450), kg: Math.round(vaca * PROPORCAO_DA_VACA[g]), n: 0, origem: "peso_das_vacas" };
    else ua[g] = { valor: UA_PADRAO[g], kg: null, n: 0, origem: "padrao" };
  }
  return ua;
}

export function faltando(premissas) {
  return Object.entries(premissas).filter(([, p]) => p && p.valor === null && p.origem === "falta").map(([k]) => k);
}

// fração de fêmeas de um parto: prenhez de hoje com o sêmen conhecido, ou a mistura da fazenda
export function fracaoFemea(premissas, sexado) {
  const fs = Number(premissas.femeaSexado?.valor ?? FEMEA_SEXADO) / 100;
  const fc = Number(premissas.femeaConv?.valor ?? FEMEA_CONVENCIONAL) / 100;
  if (sexado === true) return fs;
  if (sexado === false) return fc;
  const uso = Number(premissas.usoSexado?.valor ?? 0) / 100;
  return uso * fs + (1 - uso) * fc;
}

// ---------- 3. curva de lactação ----------

// forma padrão por faixa de 30 dias de DEL (pico no 2º–3º mês); média dos 10 primeiros = 1
const FORMA = [0.93, 1.12, 1.14, 1.10, 1.04, 0.98, 0.92, 0.86, 0.80, 0.74, 0.68, 0.62].map((v) => v / 0.963);

// litros/dia de uma vaca: a curva da fazenda na faixa (se tiver 3+ dados), senão a forma × a mediana
export function litrosPorDel(del, primipara, premissas, curvaFazenda = []) {
  const faixa = Math.min(11, Math.max(0, Math.floor(del / 30)));
  const ponto = curvaFazenda.find((c) => Number(c.faixa) === faixa && Boolean(c.prim) === Boolean(primipara) && Number(c.n) >= MIN_DADOS);
  if (ponto) return Number(ponto.litros);
  const multi = Number(premissas.litrosMulti.valor || 0);
  const prim = premissas.litrosPrim.valor !== null ? Number(premissas.litrosPrim.valor) : multi * 0.85;
  return FORMA[faixa] * (primipara ? prim : multi);
}

// ---------- 4. projeção do rebanho mês a mês ----------

// a vida de cada fêmea: lactações [{inicio, fim, ordem}] e quando passou a ser vaca
function vidaDaFemea(a, p, hoje, fim) {
  const iep = Number(p.iep.valor);
  const seco = Number(p.seco.valor);
  const lact = [];
  let proximo;
  let ordem = Number(a.partos || 0);
  // vazia hoje: emprenha num dos próximos 3 cios (21, 42 ou 63 dias, espalhado pelo nº do animal)
  // e pare 283 dias depois; assim os partos não caem todos no mesmo dia
  const minimo = somarDias(hoje, GESTACAO + 21 * (1 + (Number(a.id) || 0) % 3));
  if (a.produziu) {
    proximo = a.prenhe && a.previsao_parto ? a.previsao_parto
      : (a.ultimo_parto && somarDias(a.ultimo_parto, iep) > minimo ? somarDias(a.ultimo_parto, iep) : minimo);
    if (a.em_lactacao && a.ultimo_parto) {
      let seca = somarDias(proximo, -seco);
      if (seca < hoje) seca = hoje; // já devia estar seca
      lact.push({ inicio: a.ultimo_parto, fim: seca, ordem });
    }
  } else {
    if (Number(a.meses || 0) < 6 && !a.prenhe) return { lact, vacaDesde: null, nascimento: a.nascimento };
    const pelaIdade = somarDias(a.nascimento, Number(p.idade1.valor) * 30.4375);
    proximo = a.prenhe && a.previsao_parto ? a.previsao_parto : (pelaIdade > minimo ? pelaIdade : minimo);
  }
  let vacaDesde = a.produziu ? hoje : null;
  let semen = a.prenhe && a.previsao_parto && typeof a.sexado === "boolean" ? a.sexado : null;
  while (proximo <= fim) {
    ordem += 1;
    if (!vacaDesde) vacaDesde = proximo;
    lact.push({ inicio: proximo, fim: somarDias(proximo, iep - seco), ordem, femea: fracaoFemea(p, semen) });
    semen = null; // as próximas prenhezes: a mistura da fazenda
    proximo = somarDias(proximo, iep);
  }
  return { lact, vacaDesde, nascimento: a.nascimento };
}

// meses: [{mes, lactacao, primiparas, secas, novilhas, bezerras, partos, litrosDia, litrosMes, delMedio}]
export function projetarRebanho(animais, premissas, ano, hoje, curvaFazenda = []) {
  // sem os números que faltam não projeta (a tela pede antes); IEP curto travaria a conta
  if (!(Number(premissas.iep?.valor) >= 280) || !(Number(premissas.idade1?.valor) >= 15)) {
    throw new Error("Informe o intervalo entre partos (280 dias ou mais) e a idade ao 1º parto (15 meses ou mais).");
  }
  const fim = `${ano}-12-31`;
  const sobrevive = (1 - Number(premissas.descarte.valor || 0) / 100) ** (1 / 365);
  const femeas = (animais || []).filter((a) => a.sexo === "femea").map((a) => vidaDaFemea(a, premissas, hoje, fim));
  const meses = [];
  for (let m = 1; m <= 12; m += 1) {
    const amostras = [5, 15, 25].map((d) => mesIso(ano, m).slice(0, 8) + String(d).padStart(2, "0"));
    const soma = { lactacao: 0, primiparas: 0, secas: 0, novilhas: 0, bezerras: 0, litros: 0, del: 0 };
    for (const dia of amostras) {
      for (const f of femeas) {
        const peso = f.vacaDesde && f.vacaDesde <= dia ? sobrevive ** Math.max(0, diasEntre(f.vacaDesde > hoje ? f.vacaDesde : hoje, dia)) : 1;
        const l = f.lact.find((x) => x.inicio <= dia && dia < x.fim);
        if (l) {
          const del = diasEntre(l.inicio, dia);
          soma.lactacao += peso;
          if (l.ordem === 1) soma.primiparas += peso;
          soma.litros += peso * litrosPorDel(del, l.ordem === 1, premissas, curvaFazenda);
          soma.del += peso * del;
        } else if (f.vacaDesde && f.vacaDesde <= dia) {
          soma.secas += peso;
        } else if (f.nascimento && diasEntre(f.nascimento, dia) >= 365) {
          soma.novilhas += 1;
        } else {
          soma.bezerras += 1;
        }
      }
      // bezerras que nascem dos partos projetados (fração de fêmeas da fazenda / do sêmen)
      for (const f of femeas) {
        for (const l of f.lact) if (l.inicio > hoje && l.inicio <= dia) soma.bezerras += l.femea ?? 0.5;
      }
    }
    const k = amostras.length;
    const partos = femeas.reduce((s, f) => s + f.lact.filter((l) => l.inicio.slice(0, 7) === mesIso(ano, m).slice(0, 7) && l.inicio > hoje).length, 0);
    const litrosDia = soma.litros / k;
    meses.push({
      mes: m,
      lactacao: r2(soma.lactacao / k), primiparas: r2(soma.primiparas / k), secas: r2(soma.secas / k),
      novilhas: r2(soma.novilhas / k), bezerras: r2(soma.bezerras / k), partos,
      litrosDia: r2(litrosDia), litrosMes: Math.round(litrosDia * diasNoMes(ano, m)),
      delMedio: soma.lactacao ? Math.round(soma.del / soma.lactacao) : null,
    });
  }
  return meses;
}

// ---------- 5. leite: litros vendidos e receita ----------
export function planoDoLeite(meses, pctVendidoValor, precos) {
  return meses.map((x, i) => {
    const vendidos = Math.round(x.litrosMes * Number(pctVendidoValor || 0) / 100);
    const preco = precos ? Number(precos[i] || 0) : 0;
    return { mes: x.mes, vacas: x.lactacao, litros_dia: x.litrosDia, litros: x.litrosMes, vendidos, preco, receita: r2(vendidos * preco) };
  });
}

// ---------- 6. volumoso ----------
// consumo kg MN por animal por dia de cada volumoso, por categoria, tirado das dietas em uso
export function consumoDasDietas(dietas) {
  const porVol = new Map();
  for (const d of dietas || []) {
    const cat = d.categoria; // lactacao, seca, novilha
    for (const v of d.volumosos || []) {
      const chave = v.alimento_id;
      if (!porVol.has(chave)) porVol.set(chave, { alimento_id: chave, nome: v.nome, kg: {} });
      const kg = porVol.get(chave).kg;
      (kg[cat] ||= []).push(Number(v.kg_mn));
    }
  }
  return [...porVol.values()].map((v) => ({
    ...v, kg: Object.fromEntries(Object.entries(v.kg).map(([c, lista]) => [c, r2(mediana(lista))])),
  }));
}

// item: {nome, origem 'produz'|'compra', kg {lactacao, seca, novilha, bezerra}, meses [12 × true/false],
//        perdas_pct, estoque_t, produtividade_t_ha, custo_ha, preco_t}
export function necessidadeVolumoso(meses, ano, item) {
  const kg = item.kg || {};
  const porMes = meses.map((x, i) => {
    if (item.meses && !item.meses[i]) return 0;
    const dia = (x.lactacao * (kg.lactacao || 0)) + (x.secas * (kg.seca || 0))
      + (x.novilhas * (kg.novilha || 0)) + (x.bezerras * (kg.bezerra || 0));
    return (dia * diasNoMes(ano, x.mes)) / 1000;
  });
  const consumo = porMes.reduce((s, v) => s + v, 0);
  const perdas = Math.min(60, Math.max(0, Number(item.perdas_pct || 0)));
  const bruto = consumo / (1 - perdas / 100);
  const falta = Math.max(0, bruto - Number(item.estoque_t || 0));
  const res = { porMes: porMes.map((v) => r1(v)), consumo_t: r1(consumo),
    com_perdas_t: r1(bruto), falta_t: r1(falta) };
  if (item.origem === "produz") {
    const prod = Number(item.produtividade_t_ha || 0);
    res.plantar_ha = prod > 0 ? Math.round((falta / prod) * 100) / 100 : null;
    // custo de formar a lavoura (R$/ha), quando informado
    res.custo = res.plantar_ha !== null && Number(item.custo_ha) > 0 ? r2(res.plantar_ha * Number(item.custo_ha)) : null;
  } else {
    res.comprar_t = res.falta_t;
    res.custo = r2(falta * Number(item.preco_t || 0));
  }
  return res;
}

// pasto: área necessária pela capacidade da época (águas out–mar); ua = {grupo: número} ou premissas.ua
export function areaDePasto(meses, capacidade, uaGrupos = UA_PADRAO) {
  const ua = Object.fromEntries(Object.entries(uaGrupos).map(([g, v]) => [g, Number(typeof v === "object" ? v.valor : v)]));
  return meses.map((x) => {
    const uas = x.lactacao * ua.lactacao + x.secas * ua.seca + x.novilhas * ua.novilha + x.bezerras * ua.bezerra;
    const aguas = x.mes >= 10 || x.mes <= 3;
    const cap = Number(aguas ? capacidade.aguas : capacidade.seca) || 0;
    return { mes: x.mes, ua: r2(uas), area_ha: cap > 0 ? r2(uas / cap) : null };
  });
}

// ---------- 7. sistema de produção: quem ocupa o pasto em cada mês ----------
// sistema = {lactacao, seca, novilha, bezerra}: 'pasto' o ano todo, 'aguas' só out–mar, 'cocho' nunca vai ao pasto
export const GRUPOS_VOL = ["lactacao", "seca", "novilha", "bezerra"];
export const ehAguas = (mes) => mes >= 10 || mes <= 3;
export function mesesNoPasto(meses, sistema = {}) {
  const no = (g, mes) => {
    const s = sistema[g] || "pasto";
    return s === "pasto" || (s === "aguas" && ehAguas(mes));
  };
  return meses.map((x) => ({
    ...x,
    lactacao: no("lactacao", x.mes) ? x.lactacao : 0, secas: no("seca", x.mes) ? x.secas : 0,
    novilhas: no("novilha", x.mes) ? x.novilhas : 0, bezerras: no("bezerra", x.mes) ? x.bezerras : 0,
  }));
}

// ponto de partida do volumoso: os kg das dietas em uso (mediana por categoria).
// Fazenda com piquetes: todos no pasto; sem piquetes: quem tem volumoso na dieta fica no cocho.
export const PERDAS_PADRAO = 15;
export function volumosoInicial(vol) {
  const itens = consumoDasDietas(vol?.dietas).map((c) => ({
    alimento_id: c.alimento_id, nome: c.nome, origem: "produz", kg: c.kg, de_dieta: true,
    meses: Array(12).fill(true), perdas_pct: PERDAS_PADRAO, estoque_t: 0,
    produtividade_t_ha: null, custo_ha: null, preco_t: null,
  }));
  const temPasto = Number(vol?.pastos?.piquetes || 0) > 0;
  const noCocho = new Set(itens.flatMap((i) => Object.keys(i.kg)));
  const sistema = Object.fromEntries(GRUPOS_VOL.map((g) => [g, temPasto || !noCocho.has(g) ? "pasto" : "cocho"]));
  const p = vol?.pastos || {};
  return { sistema, itens, capacidade: { aguas: p.capacidade_aguas ?? null, seca: p.capacidade_seca ?? null } };
}

// ---------- 8. as linhas do plano (receitas e despesas) ----------
// O leite (1.01.01) vem da projeção do rebanho, não do histórico.
export const LEITE = "1.01.01";
const ehLeite = (c) => c === LEITE || String(c).startsWith(`${LEITE}.`);

// em que linha cada conta analítica entra: o grupo pai; mas conta pendurada num grupo de 2º nível
// que também tem subgrupos (2.02.09 ao lado de 2.02.01) entra como conta própria (o banco recusa
// grupo e conta de dentro dele ao mesmo tempo).
export function linhaDaConta(codigo, contas) {
  const g = grupoDe(codigo);
  if (!g) return { codigo, nivel: "conta" };
  if (g.split(".").length === 2) {
    const temSubgrupo = (contas || []).some((c) => c.natureza === null && grupoDe(c.codigo) === g);
    if (temSubgrupo) return { codigo, nivel: "conta" };
  }
  return { codigo: g, nivel: "grupo" };
}

// contas analíticas que uma linha soma (para a sugestão e para o executado)
export function contasDaLinha(linha, contas) {
  if (linha.nivel === "conta") return [linha.codigo];
  return (contas || []).filter((c) => c.natureza !== null && !ehLeite(c.codigo)
    && linhaDaConta(c.codigo, contas).codigo === linha.codigo).map((c) => c.codigo);
}

// linhas sugeridas: uma por grupo com histórico (ou uma por conta, nos grupos "abertos")
// abertos = Set dos grupos abertos em contas; extras = [{codigo, nivel}] acrescentados à mão
export function linhasSugeridas(historico, contas, hoje, inflacaoPct, abertos = new Set(), extras = []) {
  const meses = mesesDoHistorico(historico, hoje);
  const porCodigo = new Map((contas || []).map((c) => [c.codigo, c]));
  const chaves = new Map();
  const incluir = (l) => { if (!chaves.has(`${l.nivel}:${l.codigo}`)) chaves.set(`${l.nivel}:${l.codigo}`, l); };
  const quebrar = (l) => (l.nivel === "grupo" && abertos.has(l.codigo)
    ? contasDaLinha(l, contas).map((c) => ({ codigo: c, nivel: "conta" })) : [l]);
  for (const h of historico || []) {
    if (!h.c || ehLeite(h.c) || !porCodigo.has(h.c)) continue;
    const l = linhaDaConta(h.c, contas);
    // grupo aberto: só as contas que têm histórico (as outras, a pessoa acrescenta)
    incluir(l.nivel === "grupo" && abertos.has(l.codigo) ? { codigo: h.c, nivel: "conta" } : l);
  }
  for (const e of extras) for (const l of quebrar(e)) incluir(l);
  return [...chaves.values()].map((l) => {
    const cod = contasDaLinha(l, contas);
    const serie = serieDe(historico, cod);
    const sug = serie.size ? sugerirLinha(serie, meses, inflacaoPct) : null;
    const c = porCodigo.get(l.codigo) || {};
    // gasto de vez em quando (juros, frete): a mediana dá zero; a tela mostra quanto foi em 12 meses
    const ultimos12 = meses.slice(-12).reduce((t, m) => t + (serie.get(m) || 0), 0);
    return { ...l, nome: c.nome || l.codigo, tipo: c.tipo || (String(l.codigo).startsWith("1") ? "receita" : "despesa"),
      sugeridos: sug ? sug.valores : Array(12).fill(0), base: sug ? sug.base : "sem histórico", ultimos12: r2(ultimos12) };
  }).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
}

// volumoso planejado em reais por mês: comprado = no mês do consumo; lavoura = outubro e novembro
// (plantio de verão no Brasil Central). Vai como sugestão: compra → 2.01.01.04 Forragens; lavoura → 2.02.09.
export function volumosoEmReais(res, itens) {
  const compra = Array(12).fill(0);
  const lavoura = Array(12).fill(0);
  itens.forEach((it, i) => {
    const n = res[i];
    if (!n || !n.custo) return;
    if (it.origem === "compra") {
      const tot = n.porMes.reduce((s, v) => s + v, 0);
      n.porMes.forEach((v, k) => { compra[k] += tot > 0 ? (n.custo * v) / tot : n.custo / 12; });
    } else {
      lavoura[9] += n.custo / 2;
      lavoura[10] += n.custo / 2;
    }
  });
  return { compra: compra.map(r2), lavoura: lavoura.map(r2) };
}

// resultado previsto por mês: leite + receitas − despesas
export function resultadoPrevisto(receitaLeite, linhas) {
  return Array.from({ length: 12 }, (_, k) => {
    const rec = linhas.filter((l) => l.tipo === "receita").reduce((s, l) => s + Number(l.valores[k] || 0), 0);
    const desp = linhas.filter((l) => l.tipo === "despesa").reduce((s, l) => s + Number(l.valores[k] || 0), 0);
    const leite = Number(receitaLeite?.[k] || 0);
    return { leite: r2(leite), receitas: r2(rec), despesas: r2(desp), resultado: r2(leite + rec - desp) };
  });
}
