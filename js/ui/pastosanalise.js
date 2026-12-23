// 🌿 Análise dos pastos (H6): situação dos piquetes, taxa de lotação por mês, dias de ocupação e de
// descanso por piquete, nitrogênio aplicado e alturas de entrada/saída na meta, a partir da cópia do
// aparelho (funciona sem internet). Filtro cruzado igual ao das outras análises: clicar numa situação,
// num mês ou num piquete filtra o resto do cartão, inclusive os números do alto (como num BI).
import { $, escapar } from "./comum.js";
import { ultimosMeses } from "../fazenda/reproanalise.js";
import { ESTADOS, estadoPiquete, pastejosComDias, lotacaoPorMes, porPiquete, noMes, numerosPastos } from "../fazenda/pastosanalise.js";
import { graficoColunas } from "./graficos.js";

let ctx = null;
let ultimo = null; // cópia dos pastos
let selecao = null; // {tipo: "estado", e} | {tipo: "mes", m} | {tipo: "piquete", id}

export function ligarAnalisePastos(contexto) {
  ctx = contexto;
  $("btnPastosAnLimpar").addEventListener("click", () => {
    selecao = null;
    desenhar();
  });
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("fazendaPastosAnalise").clientWidth;
    if (w && Math.abs(w - largura) > 20) {
      largura = w;
      desenhar();
    }
  }).observe($("fazendaPastosAnalise"));
}

export function desenharAnalisePastos(pastos) {
  ultimo = pastos || null;
  // fazenda sem nenhum piquete: o cartão não aparece
  $("fazendaPastosAnalise").hidden = !!pastos && !(pastos.valor.piquetes || []).length;
  desenhar();
}

export function esconderAnalisePastos() {
  ultimo = null;
  selecao = null;
  $("fazendaPastosAnalise").hidden = true;
}

const NOME_ESTADO = Object.fromEntries(ESTADOS);
const ESTADO_CURTO = { ocupado: "Ocupados", pronto: "Prontos", descanso: "Em\ndescanso", sem: "Sem\nmedição" };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (m) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const GRAFICOS = ["graficoPastosEstado", "graficoPastosLotacao", "graficoPastosOcupacao", "graficoPastosDescanso", "graficoPastosN"];

function desenhar() {
  if (!ctx) return;
  if (!ultimo) {
    $("pastosAnSituacao").textContent = navigator.onLine ? "Baixando os pastos..." : "📴 Os pastos ainda não foram baixados neste aparelho.";
    for (const id of ["pastosAnNumeros", ...GRAFICOS, "pastosAnTabela"]) $(id).replaceChildren();
    $("pastosAnFiltro").hidden = true;
    return;
  }
  const v = ultimo.valor;
  const hoje = ctx.hoje();
  const piquetes = v.piquetes || [];
  const situacao = v.situacao || [];
  const adubacao = v.adubacao || [];
  const meses = ultimosMeses(hoje, 6);
  const estados = new Map(situacao.map((s) => [s.piquete_id, estadoPiquete(s)]));
  const nomePiq = new Map(piquetes.map((q) => [q.id, q.nome]));
  const nomeLote = new Map((v.lotes || []).map((l) => [l.id, l.nome]));
  const metas = new Map(situacao.map((s) => [s.piquete_id, s]));
  const todos = pastejosComDias(v.pastejos || [], piquetes, situacao, hoje);
  $("pastosAnSituacao").textContent = `Cópia de ${ctx.quando(ultimo.em)}. Pastejos dos últimos 6 meses; o que ainda está na fila entra depois de sincronizar.`
    + (v.aguas ? " Época das águas." : " Época da seca.");

  // filtro cruzado: um grupo de PIQUETES e, se escolheu um mês, só os pastejos daquele mês
  let ids = null; // null = todos
  if (selecao?.tipo === "estado") ids = new Set(piquetes.filter((q) => (estados.get(q.id) || "sem") === selecao.e).map((q) => q.id));
  if (selecao?.tipo === "piquete") ids = new Set([selecao.id]);
  const piquetesF = ids ? piquetes.filter((q) => ids.has(q.id)) : piquetes;
  const daSelecao = (p) => (!ids || ids.has(p.piquete_id)) && (selecao?.tipo !== "mes" || noMes(p, selecao.m, hoje));
  const pastejosF = todos.filter(daSelecao);
  const areaF = piquetesF.reduce((s, q) => s + (Number(q.area_ha) || 0), 0);

  const texto = !selecao ? ""
    : selecao.tipo === "estado" ? `piquetes ${NOME_ESTADO[selecao.e].toLowerCase()}`
    : selecao.tipo === "mes" ? mesCurto(selecao.m)
    : nomePiq.get(selecao.id) || `piquete nº ${selecao.id}`;
  $("pastosAnFiltro").hidden = !selecao;
  $("pastosAnFiltroTexto").textContent = selecao ? `🔎 Mostrando só: ${texto}` : "";
  const escolher = (nova) => {
    const igual = selecao && selecao.tipo === nova.tipo && selecao.e === nova.e && selecao.m === nova.m && selecao.id === nova.id;
    selecao = igual ? null : nova;
    desenhar();
  };
  const dicaFiltro = "clique para filtrar";
  const n1 = (x, casas = 1) => (x == null ? "-" : ctx.numBr(x, casas));

  // lotação por mês dos piquetes escolhidos (sobre a área deles)
  const pastejosPiq = todos.filter((p) => !ids || ids.has(p.piquete_id));
  const lotMeses = lotacaoPorMes(pastejosPiq, areaF, meses, hoje);

  // números do alto: seguem o filtro (piquetes escolhidos; com um mês, a lotação e os pastejos daquele mês)
  const n = numerosPastos(piquetesF, situacao, pastejosF, adubacao, selecao?.tipo === "mes" ? lotMeses.filter((m) => m.mes === selecao.m) : lotMeses);
  const caixas = [
    [`${n.piquetes} · ${n1(n.areaHa, 2)} ha`, "piquetes e área"],
    [`${n.ocupados} / ${n.prontos}`, "ocupados agora / prontos para entrar"],
    [n.lotacao == null ? "-" : `${n1(n.lotacao, 2)} UA/ha`, selecao?.tipo === "mes" ? "taxa de lotação no mês" : "taxa de lotação média (meses com pastejo lançado)"],
    [n.pastejos, "pastejos"],
    [n.ocupacao == null ? "-" : `${n1(n.ocupacao)} dias`, "ocupação média por pastejo (rotacionado: até 3)"],
    [n.descanso == null ? "-" : `${n1(n.descanso)} dias`, "descanso médio entre pastejos"],
    [n.entradaNaMeta == null ? "-" : `${n.entradaNaMeta}%`, "entradas com a altura na meta (90 a 120%)"],
    [n.saidaNaMeta == null ? "-" : `${n.saidaNaMeta}%`, "saídas com o resíduo na meta (90 a 130%)"],
    [n.nKgHa == null ? "-" : `${n1(n.nKgHa)} kg/ha`, "nitrogênio em 12 meses (média dos piquetes)"],
  ];
  $("pastosAnNumeros").innerHTML = `<p class="animal-cat">${selecao ? `Números de: ${escapar(texto)}.` : "Números de todos os piquetes."}</p><div class="rebanho-numeros">${caixas.map(([a, b]) => `<div><b>${escapar(a)}</b><span>${escapar(b)}</span></div>`).join("")}</div>`;

  // A. piquetes por situação hoje
  const fonteEst = selecao?.tipo === "estado" ? piquetes : piquetesF;
  graficoColunas($("graficoPastosEstado"), {
    rotulo: "Piquetes por situação hoje",
    fmtY: (x) => ctx.numBr(x, 0),
    inteiro: true,
    aoClicar: (p) => (p.y ? escolher({ tipo: "estado", e: p.e }) : null),
    pontos: ESTADOS.map(([e, nome]) => {
      const q = fonteEst.filter((x) => (estados.get(x.id) || "sem") === e).length;
      return { rotulo: ESTADO_CURTO[e], y: q, e, destaque: selecao?.tipo === "estado" && selecao.e === e, dica: [`${q} piquete(s)`, nome, dicaFiltro] };
    }),
  });

  // B. taxa de lotação por mês
  graficoColunas($("graficoPastosLotacao"), {
    rotulo: "Taxa de lotação média por mês (UA/ha)",
    fmtY: (x) => ctx.numBr(x, 2),
    aoClicar: (p) => escolher({ tipo: "mes", m: p.m }),
    pontos: lotMeses.map((x) => ({ rotulo: mesCurto(x.mes), y: x.lotacao, m: x.mes, destaque: selecao?.tipo === "mes" && selecao.m === x.mes,
      dica: x.lotacao == null ? ["sem pastejo lançado", mesCurto(x.mes)] : [`${n1(x.lotacao, 2)} UA/ha`, mesCurto(x.mes), `${n1(x.uaDias)} UA·dia em ${n1(areaF, 2)} ha`, dicaFiltro] })),
  });

  // C, D, E. por piquete (o gráfico clicado mostra todos, com o escolhido em destaque)
  const fontePiq = selecao?.tipo === "piquete" ? piquetes : piquetesF;
  const pastejosPorPiq = selecao?.tipo === "piquete" ? todos : pastejosF;
  const pp = porPiquete(pastejosPorPiq, fontePiq);
  const dest = (id) => selecao?.tipo === "piquete" && selecao.id === id;
  const clicarPiq = (p) => escolher({ tipo: "piquete", id: p.id });
  graficoColunas($("graficoPastosOcupacao"), {
    rotulo: "Dias de ocupação por pastejo, média por piquete",
    fmtY: (x) => ctx.numBr(x, 1),
    aoClicar: clicarPiq,
    pontos: pp.map((x) => ({ rotulo: x.nome, y: x.ocupacao, id: x.id, destaque: dest(x.id),
      dica: x.ocupacao == null ? ["sem pastejo fechado", x.nome] : [`${n1(x.ocupacao)} dia(s)`, x.nome, `${x.pastejos} pastejo(s) · lotação ${n1(x.uaHa, 2)} UA/ha`, "rotacionado: até 3 dias", dicaFiltro] })),
  });
  graficoColunas($("graficoPastosDescanso"), {
    rotulo: "Dias de descanso entre pastejos, média por piquete",
    fmtY: (x) => ctx.numBr(x, 0),
    aoClicar: clicarPiq,
    pontos: pp.map((x) => {
      const sug = metas.get(x.id)?.descanso_dias;
      return { rotulo: x.nome, y: x.descanso, id: x.id, destaque: dest(x.id),
        dica: x.descanso == null ? ["sem dois pastejos seguidos ainda", x.nome] : [`${n1(x.descanso)} dia(s)`, x.nome, sug ? `sugerido nas águas: ${sug} dias` : "sem descanso sugerido para este capim", dicaFiltro] };
    }),
  });
  const adub = new Map(adubacao.map((a) => [a.piquete_id, a]));
  graficoColunas($("graficoPastosN"), {
    rotulo: "Nitrogênio aplicado em 12 meses por piquete (kg/ha)",
    fmtY: (x) => ctx.numBr(x, 0),
    aoClicar: clicarPiq,
    pontos: fontePiq.map((q) => {
      const a = adub.get(q.id);
      const nn = Number(a?.n_kg_ha_12m) || 0;
      return { rotulo: q.nome, y: nn, id: q.id, destaque: dest(q.id),
        dica: [`${n1(nn)} kg/ha de N`, q.nome, a?.ultima_adubacao_em ? `última adubação ${ctx.dataBr(a.ultima_adubacao_em)} (${a.ultimo_produto || ""})` : "sem adubação em 12 meses", dicaFiltro] };
    }),
  });

  // tabela dos pastejos (segue o filtro)
  const sim = (b) => (b == null ? "" : b ? " ✓" : " ⚠️");
  $("pastosAnTabela").innerHTML = `
    <h4 class="analise-titulo">Pastejos (${pastejosF.length})</h4>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Piquete</th><th>Lote</th><th>Entrada</th><th>Saída</th>
      <th class="num">Dias</th><th class="num">UA</th><th class="num">UA/ha</th><th class="num">Altura entrada (cm)</th><th class="num">Resíduo (cm)</th><th class="num">Descanso antes (dias)</th></tr></thead><tbody>
      ${[...pastejosF].reverse().map((p) => `<tr><td>${escapar(nomePiq.get(p.piquete_id) || "")}</td><td>${escapar(nomeLote.get(p.lote_id) || "")}</td>
        <td>${ctx.dataBr(p.entrada)}</td><td>${p.saida ? ctx.dataBr(p.saida) : "🐄 ainda lá"}</td><td class="num">${p.dias}</td>
        <td class="num">${n1(p.ua, 2)}</td><td class="num">${n1(p.uaHa, 2)}</td>
        <td class="num">${p.altura_entrada_cm == null ? "" : n1(p.altura_entrada_cm, 0) + sim(p.entradaNaMeta)}</td>
        <td class="num">${p.altura_saida_cm == null ? "" : n1(p.altura_saida_cm, 0) + sim(p.saidaNaMeta)}</td>
        <td class="num">${p.descansoAntes ?? ""}</td></tr>`).join("")}
    </tbody></table></div>`;
}
