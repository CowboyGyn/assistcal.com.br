// 📊 Planejado × executado (sem tela): compara o plano APROVADO do ano com o que foi lançado.
// Usa a mesma cópia do 📅 Planejamento (planejamento_app, script 108): planos, executado e leite.
// Executado por COMPETÊNCIA (aprovado + pendente, pela data da nota / mês do leite) ou por CAIXA
// (o que foi pago ou recebido). Acumulado = só os meses FECHADOS (até o mês passado): o mês atual
// ainda está correndo e o demonstrativo do leite chega no mês seguinte.
import { contasDaLinha, linhaDaConta, LEITE } from "./planejamento.js";

const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const ehLeite = (c) => c === LEITE || String(c).startsWith(`${LEITE}.`);
const soma = (lista, ate = 12) => lista.slice(0, ate).reduce((s, v) => s + Number(v || 0), 0);
const zeros = () => Array(12).fill(0);

export const TOLERANCIA = 50;     // R$: diferença menor que isso não apita
export const LIMITE_ANO = 0.9;    // despesa: já usou 90% do planejado no ano
export const LIMITE_RECEITA = 0.9; // receita/leite: abaixo de 90% do planejado até agora

// versões APROVADAS do ano, da mais nova para a mais velha
export function versoesAprovadas(planos, ano) {
  return (planos || []).filter((p) => p.ano === ano && p.situacao === "aprovado").sort((a, b) => b.versao - a.versao);
}

// anos que têm plano aprovado (para a escolha)
export function anosComPlano(planos) {
  return [...new Set((planos || []).filter((p) => p.situacao === "aprovado").map((p) => p.ano))].sort();
}

// quantos meses do ano já fecharam e qual é o mês atual (-1 = o ano não é este)
export function mesesFechados(ano, hojeIso) {
  const a = Number(String(hojeIso).slice(0, 4));
  const m = Number(String(hojeIso).slice(5, 7));
  if (ano < a) return { fechados: 12, atual: -1 };
  if (ano > a) return { fechados: 0, atual: -1 };
  return { fechados: m - 1, atual: m - 1 };
}

// valor de uma linha do executado pela chave escolhida
function valorDe(e, modo) {
  if (modo === "caixa") return { v: Number(e.cx || 0), p: 0 };
  return { v: Number(e.ap || 0) + Number(e.pe || 0), p: Number(e.pe || 0) };
}

// comparação de uma linha: planejado e executado acumulados, ano e o alerta
export function compararLinha(plan, exec, tipo, { fechados, atual }) {
  const planAc = r2(soma(plan, fechados));
  const execAc = r2(soma(exec, fechados));
  const planAno = r2(soma(plan));
  const execAno = r2(soma(exec));
  const dif = r2(execAc - planAc);
  const pct = planAc > 0 ? Math.round((execAc / planAc) * 100) : null;
  const doMes = atual >= 0 ? { plan: r2(plan[atual] || 0), exec: r2(exec[atual] || 0) } : null;
  let alerta = null;
  if (tipo === "despesa") {
    if (planAno === 0 && execAno > TOLERANCIA) alerta = { nivel: "🚨", texto: "nada planejado no ano" };
    else if (fechados > 0 && dif > TOLERANCIA) alerta = { nivel: "🚨", texto: `acima do planejado até o mês passado${pct !== null ? ` (${pct}%)` : ""}` };
    // já gastou 90% do ano quando, pelo plano, ainda não era para ter chegado lá (em dezembro é normal)
    else if (planAno > 0 && execAno >= planAno * LIMITE_ANO
      && soma(plan, atual >= 0 ? atual + 1 : fechados) < planAno * LIMITE_ANO)
      alerta = { nivel: "⚠️", texto: `já usou ${Math.round((execAno / planAno) * 100)}% do planejado no ano` };
  } else if (fechados > 0 && planAc > 0 && execAc < planAc * LIMITE_RECEITA && planAc - execAc > TOLERANCIA) {
    alerta = { nivel: "⚠️", texto: `abaixo do planejado até o mês passado (${pct}%)` };
  }
  return { planAc, execAc, dif, pct, planAno, execAno, doMes, alerta };
}

// a comparação inteira. plano = uma versão aprovada (do planejamento_app); base = copia.plano
export function compararPlano(plano, base, modo, hojeIso) {
  const ano = plano.ano;
  const corte = mesesFechados(ano, hojeIso);
  const contas = base.contas || [];
  const nomes = new Map(contas.map((c) => [c.codigo, c]));
  const chave = (l) => `${l.nivel}:${l.codigo}`;

  // linhas do plano, com o executado zerado
  const linhas = (plano.linhas || []).map((l) => {
    const c = nomes.get(l.codigo) || {};
    return { codigo: l.codigo, nivel: l.nivel, nome: c.nome || l.codigo,
      tipo: c.tipo || (String(l.codigo).startsWith("1") ? "receita" : "despesa"),
      plan: (l.valores || []).map(Number), exec: zeros(), pend: zeros(), noPlano: true };
  });
  const porChave = new Map(linhas.map((l) => [chave(l), l]));
  // cada conta analítica → a linha do plano que a soma (conta própria primeiro, depois o grupo)
  const destino = new Map();
  for (const l of linhas) for (const c of contasDaLinha(l, contas)) if (!destino.has(c) || l.nivel === "conta") destino.set(c, l);

  const fora = new Map();     // executado que não está em nenhuma linha do plano
  const semConta = { exec: zeros(), pend: zeros() };
  const leite = { exec: zeros(), pend: zeros() };
  for (const e of base.executado || []) {
    const s = String(e.m || "");
    if (Number(s.slice(0, 4)) !== ano) continue;
    const k = Number(s.slice(5, 7)) - 1;
    const { v, p } = valorDe(e, modo);
    if (!v && !p) continue;
    let alvo;
    if (!e.c) alvo = semConta;
    else if (ehLeite(e.c)) alvo = leite;
    else if (destino.has(e.c)) alvo = destino.get(e.c);
    else {
      const l = linhaDaConta(e.c, contas);
      const ch = chave(l);
      if (porChave.has(ch)) alvo = porChave.get(ch);
      else {
        if (!fora.has(ch)) {
          const c = nomes.get(l.codigo) || nomes.get(e.c) || {};
          fora.set(ch, { ...l, nome: c.nome || l.codigo, tipo: c.tipo || (String(e.c).startsWith("1") ? "receita" : "despesa"),
            plan: zeros(), exec: zeros(), pend: zeros(), noPlano: false });
        }
        alvo = fora.get(ch);
      }
    }
    alvo.exec[k] = r2(alvo.exec[k] + v);
    alvo.pend[k] = r2(alvo.pend[k] + p);
  }

  const todas = [...linhas, ...[...fora.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }))];
  for (const l of todas) l.cmp = compararLinha(l.plan, l.exec, l.tipo, corte);
  const comSemConta = soma(semConta.exec) > 0;
  if (comSemConta) semConta.cmp = compararLinha(zeros(), semConta.exec, "receita", corte);

  // leite: receita (R$) e litros vendidos
  const pl = plano.leite || [];
  const leitePlan = Array.from({ length: 12 }, (_, i) => Number(pl[i]?.receita || 0));
  const litrosPlan = Array.from({ length: 12 }, (_, i) => Number(pl[i]?.vendidos || 0));
  const litrosExec = zeros();
  for (const x of base.leite || []) {
    const s = String(x.m || "");
    if (Number(s.slice(0, 4)) === ano) litrosExec[Number(s.slice(5, 7)) - 1] += Number(x.litros || 0);
  }
  const leiteCmp = { plan: leitePlan, exec: leite.exec, pend: leite.pend, cmp: compararLinha(leitePlan, leite.exec, "receita", corte) };
  const litrosCmp = { plan: litrosPlan, exec: litrosExec, cmp: compararLinha(litrosPlan, litrosExec, "receita", corte) };

  // totais por mês
  const somaMes = (lista, campo, tipo) => Array.from({ length: 12 }, (_, k) =>
    r2(lista.filter((l) => l.tipo === tipo).reduce((t, l) => t + Number(l[campo][k] || 0), 0)));
  const recPlan = somaMes(todas, "plan", "receita").map((v, k) => r2(v + leitePlan[k]));
  const recExec = somaMes(todas, "exec", "receita").map((v, k) => r2(v + leite.exec[k]));
  const despPlan = somaMes(todas, "plan", "despesa");
  const despExec = somaMes(todas, "exec", "despesa").map((v, k) => r2(v + semConta.exec[k]));
  const resPlan = recPlan.map((v, k) => r2(v - despPlan[k]));
  const resExec = recExec.map((v, k) => r2(v - despExec[k]));
  // resultado: abaixo do planejado é o que preocupa (igual a uma receita)
  const totais = {
    receitas: { plan: recPlan, exec: recExec, cmp: compararLinha(recPlan, recExec, "receita", corte) },
    despesas: { plan: despPlan, exec: despExec, cmp: compararLinha(despPlan, despExec, "despesa", corte) },
    resultado: { plan: resPlan, exec: resExec, cmp: compararResultado(resPlan, resExec, corte) },
  };
  // diferença acumulada do resultado mês a mês (executado − planejado), até o mês atual
  const ate = corte.atual >= 0 ? corte.atual + 1 : corte.fechados;
  let acc = 0;
  const difAcumulada = Array.from({ length: ate }, (_, k) => { acc += resExec[k] - resPlan[k]; return r2(acc); });

  return { ano, versao: plano.versao, modo, ...corte, linhas: todas, semConta: comSemConta ? semConta : null,
    leite: leiteCmp, litros: litrosCmp, totais, difAcumulada,
    alertas: [...todas.filter((l) => l.cmp.alerta).map((l) => ({ nome: l.nome, ...l.cmp.alerta })),
      ...(litrosCmp.cmp.alerta ? [{ nome: "Litros de leite vendidos", ...litrosCmp.cmp.alerta }] : []),
      ...(leiteCmp.cmp.alerta ? [{ nome: "Receita do leite", ...leiteCmp.cmp.alerta }] : [])] };
}

// resultado pode ser negativo: compara pela diferença, não pela porcentagem
function compararResultado(plan, exec, corte) {
  const base = compararLinha(plan, exec, "resultado", corte);
  base.alerta = null;
  base.pct = null;
  if (corte.fechados > 0 && base.dif < -TOLERANCIA)
    base.alerta = { nivel: "⚠️", texto: "resultado abaixo do planejado até o mês passado" };
  return base;
}
