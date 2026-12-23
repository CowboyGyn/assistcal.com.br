// Análise dos pastos (H6): contas puras a partir da cópia do aparelho (pastos_app, scripts 68/70):
// piquetes (área), situacao (metas de altura e descanso, ocupado/pronto), pastejos dos últimos 180 dias
// {piquete_id, lote_id, entrada, saida, ua, altura_entrada_cm, altura_saida_cm} e adubacao por piquete.
import { diasEntre, somarDias } from "./leiteanalise.js";

export const ESTADOS = [
  ["ocupado", "Ocupados"],
  ["pronto", "Prontos para entrar"],
  ["descanso", "Em descanso"],
  ["sem", "Sem medição de altura"],
];

// mesma regra do cartão 🌱 Pastos
export function estadoPiquete(s) {
  if (!s) return "sem";
  if (s.lotes_no_piquete) return "ocupado";
  if (s.pronto) return "pronto";
  return s.ultima_altura_cm == null ? "sem" : "descanso";
}

const arred = (v, casas = 1) => (v == null ? null : Math.round(v * 10 ** casas) / 10 ** casas);
const media = (l, casas = 1) => (l.length ? arred(l.reduce((s, v) => s + v, 0) / l.length, casas) : null);

// Cada pastejo com os dias de ocupação (aberto = até hoje), a lotação no piquete (UA/ha), o descanso
// que o piquete teve antes (entrada − saída do pastejo anterior do mesmo piquete) e se as alturas
// ficaram na meta (entrada 90–120% da meta; saída 90–130% do resíduo: as faixas do banco, script 66)
export function pastejosComDias(pastejos, piquetes, situacao, hoje) {
  const area = new Map(piquetes.map((p) => [p.id, Number(p.area_ha) || null]));
  const metas = new Map(situacao.map((s) => [s.piquete_id, s]));
  const ordem = [...pastejos].sort((a, b) => a.entrada.localeCompare(b.entrada) || a.id - b.id);
  const ultimaSaida = new Map();
  return ordem.map((p) => {
    const fim = p.saida || hoje;
    const a = area.get(p.piquete_id);
    const m = metas.get(p.piquete_id) || {};
    const anterior = ultimaSaida.get(p.piquete_id);
    if (p.saida) ultimaSaida.set(p.piquete_id, p.saida);
    const naFaixa = (alt, meta, min, max) => (alt == null || !meta ? null : alt >= meta * min && alt <= meta * max);
    return {
      ...p,
      aberto: !p.saida,
      dias: diasEntre(p.entrada, fim),
      uaHa: a ? arred(Number(p.ua) / a, 2) : null,
      descansoAntes: anterior && anterior <= p.entrada ? diasEntre(anterior, p.entrada) : null,
      entradaNaMeta: naFaixa(p.altura_entrada_cm, m.meta_entrada_cm, 0.9, 1.2),
      saidaNaMeta: naFaixa(p.altura_saida_cm, m.meta_saida_cm, 0.9, 1.3),
    };
  });
}

// Taxa de lotação média de cada mês (UA/ha) sobre a área dada: UA × dias de pastejo dentro do mês
// ÷ (dias do mês × área). Pastejo aberto conta até hoje; o mês atual, só até hoje.
// Mês antes do 1º pastejo lançado = null (sem registro, não "pasto vazio": não puxa a média para baixo).
export function lotacaoPorMes(pastejos, areaHa, meses, hoje) {
  const amanha = somarDias(hoje, 1);
  const primeiro = pastejos.reduce((m, p) => (!m || p.entrada < m ? p.entrada : m), null)?.slice(0, 7);
  return meses.map((mes) => {
    if (!primeiro || mes < primeiro) return { mes, uaDias: 0, lotacao: null };
    const ini = `${mes}-01`;
    const [ano, m] = mes.split("-").map(Number);
    let fim = new Date(Date.UTC(ano, m, 1)).toISOString().slice(0, 10); // dia 1 do mês seguinte
    if (fim > amanha) fim = amanha;
    const diasMes = Math.max(0, diasEntre(ini, fim));
    let uaDias = 0;
    for (const p of pastejos) {
      const a = p.entrada > ini ? p.entrada : ini;
      const pFim = p.saida || amanha;
      const b = pFim < fim ? pFim : fim;
      if (b > a) uaDias += Number(p.ua) * diasEntre(a, b);
    }
    return { mes, uaDias: arred(uaDias, 1), lotacao: diasMes && areaHa ? arred(uaDias / (diasMes * areaHa), 2) : null };
  });
}

// Médias por piquete (na ordem dos piquetes): pastejos, dias de ocupação, descanso e lotação
export function porPiquete(pastejosD, piquetes) {
  return piquetes.map((q) => {
    const meus = pastejosD.filter((p) => p.piquete_id === q.id);
    const fechados = meus.filter((p) => !p.aberto);
    return {
      id: q.id,
      nome: q.nome,
      pastejos: meus.length,
      ocupacao: media(fechados.map((p) => p.dias)),
      descanso: media(meus.map((p) => p.descansoAntes).filter((v) => v != null)),
      uaHa: media(meus.map((p) => p.uaHa).filter((v) => v != null), 2),
    };
  });
}

// Pastejos que tocam o mês (AAAA-MM)
export const noMes = (p, mes, hoje) => p.entrada.slice(0, 7) <= mes && (p.saida || hoje).slice(0, 7) >= mes;

// Números do alto (seguem o filtro: piquetes escolhidos e, se houver, o mês)
export function numerosPastos(piquetes, situacao, pastejosD, adubacao, lotacaoMeses) {
  const ids = new Set(piquetes.map((q) => q.id));
  const est = situacao.filter((s) => ids.has(s.piquete_id)).map(estadoPiquete);
  const fechados = pastejosD.filter((p) => !p.aberto);
  // % de sim numa lista de sim/não (null = sem meta ou sem altura: fica de fora)
  const pct = (l) => {
    const com = l.filter((v) => v != null);
    return com.length ? Math.round((com.filter(Boolean).length / com.length) * 100) : null;
  };
  const n = adubacao.filter((a) => ids.has(a.piquete_id)).map((a) => Number(a.n_kg_ha_12m) || 0);
  const lot = lotacaoMeses.map((m) => m.lotacao).filter((v) => v != null);
  return {
    piquetes: piquetes.length,
    areaHa: arred(piquetes.reduce((s, q) => s + (Number(q.area_ha) || 0), 0), 2),
    ocupados: est.filter((e) => e === "ocupado").length,
    prontos: est.filter((e) => e === "pronto").length,
    lotacao: media(lot, 2),
    pastejos: pastejosD.length,
    ocupacao: media(fechados.map((p) => p.dias)),
    descanso: media(pastejosD.map((p) => p.descansoAntes).filter((v) => v != null)),
    entradaNaMeta: pct(pastejosD.map((p) => p.entradaNaMeta)),
    saidaNaMeta: pct(pastejosD.map((p) => p.saidaNaMeta)),
    nKgHa: media(n, 1),
  };
}
