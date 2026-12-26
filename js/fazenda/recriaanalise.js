// Análise do rebanho e da recria (H6): contas puras a partir da cópia do aparelho.
// Animais ativos (view categoria_animal: categoria, sexo, data_nascimento...) e eventos do histórico
// (script 55): o peso vem como texto, "⚖️ 220 kg (fita) · ECC 3,25 · GMD 0,8 kg/dia · 74% do adulto".
import { diasEntre, somarDias } from "./leiteanalise.js";

// fêmeas da recria (do nascimento até antes do 1º parto)
export const RECRIA = ["bezerra_aleitamento", "bezerra_desmamada", "novilha_recria", "novilha_apta", "novilha_prenhe"];
// quem ainda cresce: recria + bezerros machos (o GMD médio do painel usa os menores de 24 meses)
export const CRESCENDO = [...RECRIA, "bezerro_aleitamento", "bezerro_desmamado"];
export const META_COBERTURA = 55; // % do peso adulto para cobrir (pct_meta_cobertura do banco)
export const MESES_META = 14; // a partir de quantos meses a novilha já devia estar na meta (meses_alerta_liberacao)
export const MESES_1PARTO = 24; // idade ideal ao 1º parto (meses_alerta_novilha: com 24 meses sem parir = alerta)
export const META_PARTO = 85; // % do peso adulto no parto (pct_meta_preparto do banco)

// pesagem de uma fêmea que AINDA NÃO PARIU fora do padrão: atrasada para cobrir ou para parir.
// Devolve o motivo (texto) ou null.
export function foraDoPadrao(idade, pct) {
  if (idade >= MESES_1PARTO) return `${Math.floor(idade)} meses e ainda não pariu (ideal: 1º parto aos ${MESES_1PARTO} meses)`;
  if (idade >= MESES_META && pct < META_COBERTURA) return `abaixo de ${META_COBERTURA}% do adulto com ${MESES_META} meses ou mais (atrasada para cobrir)`;
  return null;
}

const numero = (s) => (s == null ? null : Number(s.replace(",", ".")));

// O número do texto do peso (num_br não põe o ponto do milhar: "1234,5")
export function lerPeso(x) {
  const t = x || "";
  const pega = (re) => numero(t.match(re)?.[1] ?? null);
  return {
    kg: pega(/⚖️\s*([\d,]+)\s*kg/),
    fita: /\(fita\)/.test(t),
    ecc: pega(/ECC\s*([\d,]+)/),
    gmd: pega(/GMD\s*(-?[\d,]+)/),
    pct: pega(/([\d,]+)%\s*do adulto/),
  };
}

// Todas as pesagens do histórico, em ordem de data
export function pesagensDoHistorico(eventos) {
  return eventos
    .filter((e) => e.t === "peso")
    .map((e) => ({ a: e.a, d: e.d, ...lerPeso(e.x) }))
    .filter((p) => p.kg != null)
    .sort((p, q) => p.d.localeCompare(q.d));
}

// A pesagem mais recente de cada animal
export function ultimoPeso(pesagens) {
  const m = new Map();
  for (const p of pesagens) m.set(p.a, p); // em ordem de data: fica a última
  return m;
}

export function idadeMeses(nascimento, data) {
  return Math.round((diasEntre(nascimento, data) / 30.4375) * 10) / 10;
}

// Quantos animais em cada categoria (na ordem dada; só as que têm alguém)
export function porCategoria(animais, ordem) {
  const n = new Map();
  for (const a of animais) n.set(a.categoria, (n.get(a.categoria) || 0) + 1);
  return ordem.filter((c) => n.get(c)).map((c) => ({ categoria: c, n: n.get(c) }));
}

// Nascimentos por mês dos animais ativos (os que já saíram não estão na cópia)
export function nascimentosPorMes(animais, meses) {
  return meses.map((mes) => {
    const nasc = animais.filter((a) => a.data_nascimento?.slice(0, 7) === mes);
    return { mes, n: nasc.length, femeas: nasc.filter((a) => a.sexo === "F").length, machos: nasc.filter((a) => a.sexo === "M").length };
  });
}

// Curva da recria: cada pesagem das fêmeas da recria com a idade na data e o % do peso adulto
export function curvaRecria(animais, pesagens) {
  const recria = new Map(animais.filter((a) => RECRIA.includes(a.categoria)).map((a) => [a.animal_id, a]));
  return pesagens
    .filter((p) => recria.has(p.a) && p.pct != null)
    .map((p) => {
      const a = recria.get(p.a);
      return { a: p.a, d: p.d, kg: p.kg, pct: p.pct, idade: idadeMeses(a.data_nascimento, p.d), aproximada: !!a.nascimento_aproximado };
    });
}

// GMD médio por categoria (de hoje) das pesagens dos últimos N dias que têm GMD
export function gmdPorCategoria(animais, pesagens, hoje, dias = 90, ordem = CRESCENDO) {
  const cat = new Map(animais.map((a) => [a.animal_id, a.categoria]));
  const desde = somarDias(hoje, -dias);
  const grupos = new Map();
  for (const p of pesagens) {
    if (p.gmd == null || p.d < desde) continue;
    const c = cat.get(p.a);
    if (!ordem.includes(c)) continue;
    const g = grupos.get(c) || { soma: 0, n: 0, animais: new Set() };
    g.soma += p.gmd;
    g.n += 1;
    g.animais.add(p.a);
    grupos.set(c, g);
  }
  return ordem.filter((c) => grupos.has(c)).map((c) => {
    const g = grupos.get(c);
    return { categoria: c, media: Math.round((g.soma / g.n) * 1000) / 1000, pesagens: g.n, animais: g.animais.size };
  });
}

// Novilha que já devia estar na meta (≥ 14 meses, ainda não prenhe) e está abaixo de 55% do adulto
export function abaixoDaMeta(animal, ultimo, hoje) {
  if (!["novilha_recria", "novilha_apta"].includes(animal.categoria) || ultimo?.pct == null) return false;
  return idadeMeses(animal.data_nascimento, hoje) >= MESES_META && ultimo.pct < META_COBERTURA;
}

// Números do alto quando há filtro (calculados no aparelho para os animais escolhidos;
// sem filtro o cartão mostra os do painel do banco)
export function numerosRecria(animais, pesagens, hoje) {
  const ids = new Set(animais.map((a) => a.animal_id));
  const ultimos = ultimoPeso(pesagens.filter((p) => ids.has(p.a)));
  const recria = animais.filter((a) => RECRIA.includes(a.categoria));
  const pcts = recria.map((a) => ultimos.get(a.animal_id)?.pct).filter((v) => v != null);
  const desde = somarDias(hoje, -90);
  const gmds = pesagens.filter((p) => ids.has(p.a) && p.gmd != null && p.d >= desde).map((p) => p.gmd);
  const media = (l, casas) => (l.length ? Math.round((l.reduce((s, v) => s + v, 0) / l.length) * 10 ** casas) / 10 ** casas : null);
  return {
    animais: animais.length,
    idadeMedia: media(animais.map((a) => idadeMeses(a.data_nascimento, hoje)), 1),
    comPeso: animais.filter((a) => ultimos.has(a.animal_id)).length,
    recria: recria.length,
    pctAdulto: media(pcts, 0),
    gmd: media(gmds, 3),
    pesagensGmd: gmds.length,
    abaixoMeta: animais.filter((a) => abaixoDaMeta(a, ultimos.get(a.animal_id), hoje)).length,
  };
}
