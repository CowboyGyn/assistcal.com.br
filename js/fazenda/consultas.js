// Minha Fazenda: ❓ Consultas rápidas, as mesmas perguntas de uma palavra do WhatsApp
// (saldo, pendentes, gastos, secar, partos, carência, rebanho), respondidas SEM INTERNET
// pelas cópias do aparelho (foto da última sincronização). Contas puras: devolvem texto.

export const DIAS_SECAR = 60;          // igual a dias_alerta_secar() do banco
export const PARTOS_ANTES = 15;        // partos de 15 dias atrás (atrasados) ...
export const PARTOS_DEPOIS = 30;       // ... até 30 dias para a frente (script 47)

export const CONSULTAS = [
  { id: "saldo", nome: "💰 Saldo", financeiro: true },
  { id: "pendentes", nome: "⏳ Pendentes" },
  { id: "gastos", nome: "📊 Gastos do mês", financeiro: true },
  { id: "secar", nome: "🛑 Secar" },
  { id: "partos", nome: "🍼 Partos" },
  { id: "carencia", nome: "💊 Carência" },
  { id: "rebanho", nome: "🐄 Rebanho" },
];

const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "-");
const dias = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const nomeAnimal = (a) => [...new Set([a.brinco, a.nome].filter(Boolean))].join(" - ") || `nº ${a.animal_id}`;
const faltam = (n) => (n >= 0 ? `faltam ${n} dias` : `⚠️ passou ${-n} dias`);
const SEM_COPIA = "📴 Ainda não há dados no aparelho. Sincronize com internet uma vez.";

// c = cópias do aparelho: { rebanho, despesas, gerencial, gastos } (o .valor de cada uma)
// nomes = nomes das categorias; hoje = "aaaa-mm-dd"
export function responderConsulta(consulta, c, { hoje, nomes = {} }) {
  const cat = (k) => nomes[k] || k || "";
  const financeiro = c.despesas?.financeiro === true;

  if (consulta === "saldo") {
    if (!c.gerencial) return SEM_COPIA;
    if (!financeiro) return "🔒 O saldo é só para o financeiro da fazenda.";
    const contas = c.gerencial.saldos || [];
    if (!contas.length) return "Não há contas cadastradas nesta fazenda.";
    const total = contas.reduce((t, x) => t + Number(x.saldo_atual || 0), 0);
    return [`💰 Saldos`, ...contas.map((x) => `- ${x.nome}: R$ ${brl(x.saldo_atual)}`), `TOTAL: R$ ${brl(total)}`].join("\n");
  }

  if (consulta === "pendentes") {
    if (!c.despesas) return SEM_COPIA;
    const despesas = c.despesas.despesas || [];
    const receitas = c.despesas.receitas || [];
    if (!despesas.length && !receitas.length) return "✅ Nada pendente de aprovação.";
    const linhas = ["⏳ Pendentes de aprovação"];
    if (despesas.length) {
      const total = despesas.reduce((t, d) => t + Number(d.valor_total || 0), 0);
      linhas.push("", `Despesas (${despesas.length}), R$ ${brl(total)}:`);
      for (const d of despesas.slice(0, 10)) {
        linhas.push(`- nº ${d.id} ${d.fornecedor_nome || "-"}, ${dataBr(d.data_emissao)}: R$ ${brl(d.valor_total)}`);
      }
      if (despesas.length > 10) linhas.push(`... e mais ${despesas.length - 10}`);
    }
    if (receitas.length) {
      const total = receitas.reduce((t, x) => t + Number(x.valor_liquido || 0), 0);
      linhas.push("", `Receitas (${receitas.length}), R$ ${brl(total)}:`);
      for (const x of receitas.slice(0, 10)) {
        const ref = x.referencia ? x.referencia.split("-").reverse().join("/") : "-";
        linhas.push(`- nº ${x.id} ${x.cliente_nome || "-"}, ref. ${ref}: R$ ${brl(x.valor_liquido)}`);
      }
      if (receitas.length > 10) linhas.push(`... e mais ${receitas.length - 10}`);
    }
    return linhas.join("\n");
  }

  if (consulta === "gastos") {
    if (!c.gastos) return SEM_COPIA;
    if (!financeiro || c.gastos.financeiro === false) return "🔒 Os gastos são só para o financeiro da fazenda.";
    const inicio = `${hoje.slice(0, 8)}01`;
    const itens = (c.gastos.itens || []).filter((i) => i.d >= inicio && i.d <= hoje);
    const titulo = `📊 Gastos de ${dataBr(inicio)} a ${dataBr(hoje)}`;
    if (!itens.length) return `${titulo}\nNão achei nenhum gasto.`;
    const soma = (s) => itens.filter((i) => i.s === s).reduce((t, i) => t + Math.round(Number(i.v) * 100), 0) / 100;
    const aprovado = soma("aprovada");
    const pendente = soma("pendente");
    const maiores = [...itens].sort((a, b) => Number(b.v) - Number(a.v)).slice(0, 5);
    return [titulo, `Aprovados: R$ ${brl(aprovado)}`, `Pendentes: R$ ${brl(pendente)}`, `TOTAL: R$ ${brl(aprovado + pendente)}`,
      "", "Maiores:",
      ...maiores.map((i) => `- ${dataBr(i.d)} ${[i.f, i.x].filter(Boolean).join(" · ")}: R$ ${brl(i.v)}${i.s === "pendente" ? " (pendente)" : ""}`),
    ].join("\n");
  }

  const animais = c.rebanho?.animais;
  if (!animais) return SEM_COPIA;

  if (consulta === "secar") {
    const vacas = animais
      .filter((a) => a.prenhe && a.categoria === "vaca_lactacao" && a.previsao_parto && dias(hoje, a.previsao_parto) <= DIAS_SECAR)
      .sort((a, b) => a.previsao_parto.localeCompare(b.previsao_parto));
    if (!vacas.length) return `🛑 Nenhuma vaca para secar (prenhe em lactação com parto em até ${DIAS_SECAR} dias).`;
    return [`🛑 Vacas para SECAR (parto em até ${DIAS_SECAR} dias):`,
      ...vacas.map((a) => `- ${nomeAnimal(a)}: parto previsto ${dataBr(a.previsao_parto)} (${faltam(dias(hoje, a.previsao_parto))})`),
    ].join("\n");
  }

  if (consulta === "partos") {
    const lista = animais
      .filter((a) => a.prenhe && a.previsao_parto && dias(hoje, a.previsao_parto) >= -PARTOS_ANTES && dias(hoje, a.previsao_parto) <= PARTOS_DEPOIS)
      .sort((a, b) => a.previsao_parto.localeCompare(b.previsao_parto));
    if (!lista.length) return `🍼 Nenhum parto previsto para os próximos ${PARTOS_DEPOIS} dias.`;
    return [`🍼 Partos previstos (próximos ${PARTOS_DEPOIS} dias):`,
      ...lista.map((a) => `- ${nomeAnimal(a)} (${cat(a.categoria)}): ${dataBr(a.previsao_parto)}, ${faltam(dias(hoje, a.previsao_parto))}`),
    ].join("\n");
  }

  if (consulta === "carencia") {
    const porId = new Map(animais.map((a) => [a.animal_id, a]));
    // só o que ainda vale HOJE (a cópia pode ser de outro dia)
    const lista = (c.rebanho.carencias || [])
      .map((x) => ({ ...x, leite: x.leite_liberado_em > hoje ? x.leite_liberado_em : null, carne: x.carne_liberada_em > hoje ? x.carne_liberada_em : null }))
      .filter((x) => (x.leite || x.carne) && porId.has(x.animal_id));
    if (!lista.length) return "💊 Nenhum animal em carência hoje.";
    return ["💊 Em carência hoje:", ...lista.map((x) => {
      const a = porId.get(x.animal_id);
      const partes = [x.leite && `leite libera em ${dataBr(x.leite)}`, x.carne && `carne libera em ${dataBr(x.carne)}`].filter(Boolean);
      return `- ${nomeAnimal(a)} (${cat(a.categoria)}): ${partes.join(", ")}${x.produtos ? ` (${x.produtos})` : ""}`;
    })].join("\n");
  }

  if (consulta === "rebanho") {
    const p = c.rebanho.painel;
    if (!p) return SEM_COPIA;
    const r = p.rebanho || {}, v = p.vacas || {}, l = p.leite || {}, rep = p.reproducao || {}, rec = p.recria || {};
    const linhas = [`📊 Rebanho`, `Ativos: ${r.ativos ?? 0} (${r.animais_com_alerta ?? 0} com alerta)`];
    for (const [k, nome] of Object.entries(nomes)) if (r.por_categoria?.[k]) linhas.push(`- ${nome}: ${r.por_categoria[k]}`);
    linhas.push("", `🥛 Lactação: ${v.em_lactacao ?? 0} | secas: ${v.secas ?? 0} | ${num(v.pct_lactacao)}% em lactação (meta ≥ 83%) | DEL médio ${v.del_medio ?? "-"}`);
    if (l.ultimo_controle) {
      linhas.push(`Último controle ${dataBr(l.ultimo_controle)}: ${l.vacas_pesadas} vacas, ${num(l.total_litros)} L, média ${num(l.media_vaca)} L/vaca`);
    }
    linhas.push("", `🤰 Vacas prenhes: ${rep.vacas_prenhes ?? 0} (${num(rep.pct_vacas_prenhes)}%) | novilhas prenhes: ${rep.novilhas_prenhes ?? 0}`,
      `Diagnóstico pendente: ${rep.dg_pendente ?? 0} | vazias com DEL alto: ${rep.vazias_del_alto ?? 0} | repetidoras: ${rep.repetidoras ?? 0}`,
      `Partos em 30 dias: ${rep.partos_30d ?? 0} | secar em 60 dias: ${rep.secar_60d ?? 0}`);
    if (rep.diagnosticos_12m) linhas.push(`Taxa de concepção (12 meses): ${num(rep.taxa_concepcao)}%`);
    linhas.push("", `🌱 Sem desmama no prazo: ${rec.bezerros_sem_desmama ?? 0} | novilhas abaixo da meta de peso: ${rec.novilhas_abaixo_meta ?? 0}`);
    return linhas.join("\n");
  }

  return "🤔 Consulta desconhecida.";
}
