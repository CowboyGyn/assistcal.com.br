// 🤰 Análise da reprodução (H6): números do painel e gráficos das coberturas, DG e partos previstos,
// a partir da cópia do aparelho (funciona sem internet). Filtro cruzado igual ao da análise do leite:
// clicar numa situação, mês, tipo de cobertura ou mês de parto filtra o resto do cartão.
import { $, escapar } from "./comum.js";
import { coberturasComResultado, porMes, porTipo, ultimosMeses, situacaoFemeas, partosPorMes, numerosRepro, SITUACOES } from "../fazenda/reproanalise.js";
import { graficoColunas } from "./graficos.js";

let ctx = null;
let ultimo = null; // { historico, rebanho }
let selecao = null; // {tipo: "situacao", s} | {tipo: "mes", m} | {tipo: "tipoCob", k} | {tipo: "parto", m}

export function ligarAnaliseRepro(contexto) {
  ctx = contexto;
  $("btnReproLimpar").addEventListener("click", () => {
    selecao = null;
    desenhar();
  });
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("fazendaReproAnalise").clientWidth;
    if (w && Math.abs(w - largura) > 20) {
      largura = w;
      desenhar();
    }
  }).observe($("fazendaReproAnalise"));
}

export function desenharAnaliseRepro(historico, rebanho) {
  ultimo = { historico, rebanho };
  $("fazendaReproAnalise").hidden = false;
  desenhar();
}

export function esconderAnaliseRepro() {
  ultimo = null;
  selecao = null;
  $("fazendaReproAnalise").hidden = true;
}

const NOME_SITUACAO = Object.fromEntries(SITUACOES);
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (m) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const pct = (v) => (v == null ? "-" : `${ctx.numBr(v)}%`);

function desenhar() {
  if (!ultimo || !ctx) return;
  const { historico, rebanho } = ultimo;
  if (!historico || !rebanho) {
    $("reproSituacao").textContent = navigator.onLine ? "Baixando o histórico..." : "📴 O histórico ainda não foi baixado neste aparelho.";
    for (const id of ["reproNumeros", "graficoReproSituacao", "graficoReproCoberturas", "graficoReproTaxaMes", "graficoReproTipo", "graficoReproPartos", "reproTabelas"]) $(id).replaceChildren();
    return;
  }
  const hoje = ctx.hoje();
  const animais = rebanho.valor.animais || [];
  const eventos = historico.valor.eventos || [];
  const nomes = new Map(animais.map((a) => [a.animal_id, ctx.rotulo(a)]));
  const nome = (id) => nomes.get(id) || `animal nº ${id}`;
  $("reproSituacao").textContent = `Cópia de ${ctx.quando(historico.em)}. Coberturas dos últimos 12 meses; o que ainda está na fila entra depois de sincronizar.`;


  // bases
  const meses = ultimosMeses(hoje, 12);
  const todasCob = coberturasComResultado(eventos).filter((c) => c.mes >= meses[0]);
  const femeas = situacaoFemeas(animais, eventos, hoje);

  // o que o filtro escolhe: um grupo de COBERTURAS e um grupo de ANIMAIS
  let cob = todasCob;
  let vacas = null; // null = todas
  if (selecao?.tipo === "situacao") vacas = new Set(femeas.filter((f) => f.situacao === selecao.s).map((f) => f.a));
  if (selecao?.tipo === "parto") vacas = new Set(animais.filter((a) => a.prenhe && a.previsao_parto?.slice(0, 7) === selecao.m).map((a) => a.animal_id));
  if (vacas) cob = cob.filter((c) => vacas.has(c.a));
  if (selecao?.tipo === "mes") cob = cob.filter((c) => c.mes === selecao.m);
  if (selecao?.tipo === "tipoCob") cob = cob.filter((c) => c.tipo === selecao.k);
  if (selecao?.tipo === "mes" || selecao?.tipo === "tipoCob") vacas = new Set(cob.map((c) => c.a));
  const femeasF = vacas ? femeas.filter((f) => vacas.has(f.a)) : femeas;
  const animaisF = vacas ? animais.filter((a) => vacas.has(a.animal_id)) : animais;

  const texto = !selecao ? ""
    : selecao.tipo === "situacao" ? `${NOME_SITUACAO[selecao.s].toLowerCase()} hoje`
    : selecao.tipo === "mes" ? `coberturas de ${mesCurto(selecao.m)}`
    : selecao.tipo === "tipoCob" ? `coberturas por ${selecao.k}`
    : `partos previstos em ${mesCurto(selecao.m)}`;
  $("reproFiltro").hidden = !selecao;
  $("reproFiltroTexto").textContent = selecao ? `🔎 Mostrando só: ${texto}` : "";

  // números do alto: sem filtro, os do painel do banco (os mesmos do 🐄 Rebanho); com filtro, calculados
  // no aparelho para as fêmeas e coberturas escolhidas (como num BI)
  const r = rebanho.valor.painel?.reproducao || {};
  const caixas = [
    [r.vacas_prenhes ?? "-", `vacas prenhes${r.pct_vacas_prenhes != null ? ` (${ctx.numBr(r.pct_vacas_prenhes)}% das vacas)` : ""}`],
    [r.novilhas_prenhes ?? "-", "novilhas prenhes"],
    [pct(r.taxa_concepcao), `concepção no 1º DG, 12 meses (${r.diagnosticos_12m ?? 0} DG)`],
    [r.iep_medio_dias == null ? "-" : `${r.iep_medio_dias} dias`, `intervalo entre partos (${r.iep_partos ?? 0} partos; meta 365 a 395)`],
    [r.dg_pendente ?? "-", "cobertas sem DG há mais de 30 dias"],
    [r.vazias_del_alto ?? "-", "vazias com DEL alto"],
    [r.repetidoras ?? "-", "repetidoras (3+ coberturas)"],
    [r.partos_30d ?? "-", "partos nos próximos 30 dias"],
  ];
  if (selecao) {
    const n = numerosRepro(femeasF, cob, hoje);
    caixas.length = 0;
    caixas.push(
      [n.femeas, "fêmeas em idade de reprodução"],
      [n.prenhes, "prenhes 🤰"],
      [n.aguardando, "cobertas, sem DG"],
      [n.vazias, "vazias"],
      [n.coberturas, "coberturas (12 meses)"],
      [pct(n.taxa), `concepção (${n.positivas} de ${n.comResultado} com resultado)`],
      [n.partos30, "partos nos próximos 30 dias"],
      [n.repetidoras, "repetidoras (3+ coberturas no ciclo)"],
    );
  }
  $("reproNumeros").innerHTML = `<p class="animal-cat">${selecao ? `Números de: ${escapar(texto)}.` : "Números do painel do rebanho (todas as fêmeas)."}</p><div class="rebanho-numeros">${caixas.map(([n, t]) => `<div><b>${escapar(n)}</b><span>${escapar(t)}</span></div>`).join("")}</div>`;
  const escolher = (nova) => {
    const igual = selecao && selecao.tipo === nova.tipo && selecao.s === nova.s && selecao.m === nova.m && selecao.k === nova.k;
    selecao = igual ? null : nova;
    desenhar();
  };
  const dicaFiltro = "clique para filtrar";

  // A. situação das fêmeas hoje
  const fonteSit = selecao?.tipo === "situacao" ? femeas : femeasF;
  graficoColunas($("graficoReproSituacao"), {
    rotulo: "Fêmeas em idade de reprodução por situação hoje",
    fmtY: (v) => ctx.numBr(v, 0),
    inteiro: true,
    aoClicar: (p) => escolher({ tipo: "situacao", s: p.s }),
    pontos: SITUACOES.map(([s, n]) => {
      const q = fonteSit.filter((f) => f.situacao === s).length;
      return { rotulo: n, y: q, s, destaque: selecao?.tipo === "situacao" && selecao.s === s, dica: [`${q} fêmea(s)`, n, dicaFiltro] };
    }),
  });

  // B. coberturas por mês e C. concepção por mês (dois gráficos: quantidade e % não dividem eixo)
  // o gráfico onde se clicou mostra tudo (o escolhido em destaque); os outros, só o filtrado
  const pm = porMes(selecao?.tipo === "mes" ? todasCob : cob, meses);
  graficoColunas($("graficoReproCoberturas"), {
    rotulo: "Coberturas por mês",
    fmtY: (v) => ctx.numBr(v, 0),
    inteiro: true,
    aoClicar: (p) => escolher({ tipo: "mes", m: p.m }),
    pontos: pm.map((x) => ({ rotulo: mesCurto(x.mes), y: x.coberturas, m: x.mes, destaque: selecao?.tipo === "mes" && selecao.m === x.mes,
      dica: [`${x.coberturas} cobertura(s)`, mesCurto(x.mes), `${x.comResultado} com resultado · ${x.positivas} positiva(s)`, dicaFiltro] })),
  });
  graficoColunas($("graficoReproTaxaMes"), {
    rotulo: "Taxa de concepção por mês da cobertura",
    fmtY: (v) => `${ctx.numBr(v, 0)}%`,
    topoMinimo: 100, // taxa: o eixo vai sempre até 100%
    aoClicar: (p) => escolher({ tipo: "mes", m: p.m }),
    pontos: pm.map((x) => ({ rotulo: mesCurto(x.mes), y: x.taxa, m: x.mes, destaque: selecao?.tipo === "mes" && selecao.m === x.mes,
      dica: x.taxa == null ? ["sem resultado ainda", mesCurto(x.mes), `${x.coberturas} cobertura(s)`] : [pct(x.taxa), mesCurto(x.mes), `${x.positivas} de ${x.comResultado} com resultado`, dicaFiltro] })),
  });

  // D. concepção por tipo de cobertura
  graficoColunas($("graficoReproTipo"), {
    rotulo: "Taxa de concepção por tipo de cobertura",
    fmtY: (v) => `${ctx.numBr(v, 0)}%`,
    topoMinimo: 100, // taxa: o eixo vai sempre até 100%
    aoClicar: (p) => (p.n ? escolher({ tipo: "tipoCob", k: p.rotulo }) : null),
    pontos: porTipo(selecao?.tipo === "tipoCob" ? todasCob : cob).map((x) => ({ rotulo: x.tipo, y: x.taxa, n: x.coberturas,
      destaque: selecao?.tipo === "tipoCob" && selecao.k === x.tipo,
      dica: x.coberturas ? [pct(x.taxa), x.tipo, `${x.coberturas} cobertura(s) · ${x.positivas} de ${x.comResultado} positiva(s)`, dicaFiltro] : ["nenhuma cobertura", x.tipo] })),
  });

  // E. partos previstos por mês
  const pp = partosPorMes(selecao?.tipo === "parto" ? animais : animaisF, hoje, 10);
  graficoColunas($("graficoReproPartos"), {
    rotulo: "Partos previstos por mês",
    fmtY: (v) => ctx.numBr(v, 0),
    inteiro: true,
    aoClicar: (p) => (p.y ? escolher({ tipo: "parto", m: p.m }) : null),
    pontos: pp.map((x) => ({ rotulo: mesCurto(x.mes), y: x.partos, m: x.mes, destaque: selecao?.tipo === "parto" && selecao.m === x.mes,
      dica: [`${x.partos} parto(s)`, mesCurto(x.mes), dicaFiltro] })),
  });

  // tabelas (seguem o filtro)
  const ordemSit = { prenhe: 0, aguardando: 1, vazia: 2 };
  const femeasOrd = [...femeasF].sort((p, q) => ordemSit[p.situacao] - ordemSit[q.situacao] || (q.del ?? -1) - (p.del ?? -1));
  $("reproTabelas").innerHTML = `
    <div><h4 class="analise-titulo">Fêmeas (${femeasOrd.length})</h4>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Animal</th><th>Categoria</th><th>Situação</th><th class="num">DEL</th><th class="num">Coberturas no ciclo</th><th>Última cobertura</th><th>Parto previsto</th></tr></thead><tbody>
      ${femeasOrd.map((f) => `<tr><td>${escapar(nome(f.a))}</td><td>${escapar(ctx.categorias[f.categoria] || f.categoria)}</td><td>${escapar(NOME_SITUACAO[f.situacao])}</td>
        <td class="num">${f.del ?? ""}</td><td class="num">${f.coberturas}</td><td>${ctx.dataBr(f.ultima)}</td><td>${ctx.dataBr(f.previsao)}</td></tr>`).join("")}
    </tbody></table></div></div>
    <div><h4 class="analise-titulo">Coberturas (${cob.length})</h4>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Data</th><th>Animal</th><th>Tipo</th><th>Resultado</th></tr></thead><tbody>
      ${[...cob].reverse().map((c) => `<tr><td>${ctx.dataBr(c.d)}</td><td>${escapar(nome(c.a))}</td><td>${escapar(c.tipo)}</td><td>${c.resultado === "positivo" ? "🤰 positivo" : c.resultado === "negativo" ? "negativo" : "sem resultado"}</td></tr>`).join("")}
    </tbody></table></div></div>`;
}
