// Análise do leite (H6): contas puras a partir da cópia do aparelho (histórico do script 55:
// leite [{a, d, o1, o2, o3, t}] dos últimos 365 dias e eventos [{a, d, t, x}]). Sem tela aqui.

const arred = (v, casas = 1) => Math.round(v * 10 ** casas) / 10 ** casas;

export function somarDias(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diasEntre(de, ate) {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
}

// Um ponto por dia de controle: quantas vacas pesadas, total do dia e média por vaca
export function controlesDoLeite(leite) {
  const dias = new Map();
  for (const x of leite) {
    const c = dias.get(x.d) || { d: x.d, vacas: 0, total: 0 };
    c.vacas += 1;
    c.total += Number(x.t) || 0;
    dias.set(x.d, c);
  }
  return [...dias.values()]
    .sort((a, b) => a.d.localeCompare(b.d))
    .map((c) => ({ ...c, total: arred(c.total), media: arred(c.total / c.vacas) }));
}

// Média de litros por vaca por dia nas pesagens do período (as duas datas entram)
export function mediaPorVaca(leite, de, ate) {
  const l = leite.filter((x) => x.d >= de && x.d <= ate);
  return l.length ? arred(l.reduce((s, x) => s + Number(x.t), 0) / l.length) : null;
}

// Números do alto: último controle, média dos últimos 30 dias × 30 dias antes
export function resumoLeite(leite, hoje) {
  const controles = controlesDoLeite(leite);
  const atual = mediaPorVaca(leite, somarDias(hoje, -29), hoje);
  const anterior = mediaPorVaca(leite, somarDias(hoje, -59), somarDias(hoje, -30));
  const variacao = atual != null && anterior ? arred(((atual - anterior) / anterior) * 100) : null;
  return { ultimo: controles.at(-1) || null, atual, anterior, variacao, controles: controles.length };
}

// DEL na data: dias desde o último PARTO (inclusive o da situação inicial) até a data; sem parto = null
export function delNaData(eventos, animal, data) {
  let ultimo = null;
  for (const e of eventos) if (e.a === animal && e.t === "parto" && e.d <= data && (!ultimo || e.d > ultimo)) ultimo = e.d;
  return ultimo ? diasEntre(ultimo, data) : null;
}

// Última pesagem de cada vaca desde a data, com o DEL daquele dia (para o gráfico litros × DEL)
export function litrosPorDel(leite, eventos, desde) {
  const ultima = new Map();
  for (const x of leite) if (x.d >= desde && (!ultima.has(x.a) || x.d > ultima.get(x.a).d)) ultima.set(x.a, x);
  return [...ultima.values()]
    .map((x) => ({ a: x.a, d: x.d, t: Number(x.t), del: delNaData(eventos, x.a, x.d) }))
    .filter((p) => p.del != null);
}

export const FAIXAS_DEL = [
  [0, 100, "até 100 dias"],
  [101, 200, "101 a 200"],
  [201, 305, "201 a 305"],
  [306, Infinity, "mais de 305"],
];

export function mediaPorFaixa(pontos) {
  return FAIXAS_DEL.map(([de, ate, nome]) => {
    const p = pontos.filter((x) => x.del >= de && x.del <= ate);
    return { nome, vacas: p.length, media: p.length ? arred(p.reduce((s, x) => s + x.t, 0) / p.length) : null };
  });
}

// Vacas do dia que caíram pelo menos `limite`% em relação à média delas nos 30 dias antes
export function quedas(leite, dia, limite = 20) {
  const de = somarDias(dia, -30);
  return leite
    .filter((x) => x.d === dia)
    .map((x) => {
      const antes = leite.filter((y) => y.a === x.a && y.d < dia && y.d >= de);
      if (!antes.length) return null;
      const media = antes.reduce((s, y) => s + Number(y.t), 0) / antes.length;
      if (!media) return null;
      return { a: x.a, t: Number(x.t), media: arred(media), pct: arred(((Number(x.t) - media) / media) * 100) };
    })
    .filter((q) => q && q.pct <= -limite)
    .sort((a, b) => a.pct - b.pct);
}
