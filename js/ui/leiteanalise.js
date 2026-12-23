// 📈 Análise do leite (H6): números e gráficos do controle leiteiro, a partir da cópia do aparelho
// (funciona sem internet: é a "foto" da última sincronização). Mesma tela no celular e no computador.
import { $, escapar } from "./comum.js";
import { controlesDoLeite, resumoLeite, litrosPorDel, mediaPorFaixa, quedas, somarDias, FAIXAS_DEL } from "../fazenda/leiteanalise.js";
import { graficoLinha, graficoColunas, graficoPontos } from "./graficos.js";

const CHAVE_PERIODO = "minha-fazenda:analise-leite-meses";
let ctx = null;
let ultimo = null; // { historico, rebanho }
let selecao = null; // filtro cruzado: {tipo: "dia", d} | {tipo: "vaca", a} | {tipo: "faixa", i}

export function ligarAnaliseLeite(contexto) {
  ctx = contexto;
  try {
    const guardado = localStorage.getItem(CHAVE_PERIODO);
    if (guardado) $("analiseLeitePeriodo").value = guardado;
  } catch {
    // só não lembra
  }
  $("btnAnaliseLeiteLimpar").addEventListener("click", () => {
    selecao = null;
    desenhar();
  });
  $("analiseLeitePeriodo").addEventListener("change", () => {
    try {
      localStorage.setItem(CHAVE_PERIODO, $("analiseLeitePeriodo").value);
    } catch {
      // só não lembra
    }
    desenhar();
  });
  // o gráfico é desenhado na largura do cartão: mudou a largura (janela, aba, cartão aberto), desenha de novo
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("fazendaLeiteAnalise").clientWidth;
    if (w && Math.abs(w - largura) > 20) {
      largura = w;
      desenhar();
    }
  }).observe($("fazendaLeiteAnalise"));
}

export function desenharAnaliseLeite(historico, rebanho) {
  ultimo = { historico, rebanho };
  $("fazendaLeiteAnalise").hidden = false;
  desenhar();
}

export function esconderAnaliseLeite() {
  ultimo = null;
  selecao = null;
  $("fazendaLeiteAnalise").hidden = true;
}

const L = (v) => `${ctx.numBr(v)} L`;

function desenhar() {
  if (!ultimo || !ctx) return;
  const { historico, rebanho } = ultimo;
  const ids = ["analiseLeiteNumeros", "graficoMediaVaca", "graficoTotalDia", "graficoDel", "graficoFaixas", "analiseLeiteQuedas", "analiseLeiteTabela"];
  if (!historico) {
    $("analiseLeiteSituacao").textContent = navigator.onLine ? "Baixando o histórico..." : "📴 O histórico ainda não foi baixado neste aparelho.";
    for (const id of ids) $(id).replaceChildren();
    return;
  }
  const hoje = ctx.hoje();
  const meses = Number($("analiseLeitePeriodo").value);
  const desde = somarDias(hoje, -Math.round(meses * 30.4));
  const todo = historico.valor.leite || [];
  const leite = todo.filter((x) => x.d >= desde);
  const nomes = new Map((rebanho?.valor.animais || []).map((a) => [a.animal_id, ctx.rotulo(a)]));
  const nome = (id) => nomes.get(id) || `animal nº ${id}`;
  const primeira = leite.reduce((m, x) => (!m || x.d < m ? x.d : m), null);
  $("analiseLeiteSituacao").textContent = `Período de ${ctx.dataBr(desde)} até hoje: ${leite.length} pesagem(ns)` +
    (primeira ? `, a primeira em ${ctx.dataBr(primeira)}` : "") +
    `. Cópia de ${ctx.quando(historico.em)}; o que ainda está na fila entra depois de sincronizar.`;


  // FILTRO CRUZADO (como nos BIs): clicar num dia, numa vaca ou numa faixa de DEL filtra o resto do cartão.
  // O gráfico onde se clicou continua mostrando tudo, com o escolhido em destaque.
  const eventos = historico.valor.eventos || [];
  const controlesTodos = controlesDoLeite(leite);
  const porDelTodos = litrosPorDel(todo, eventos, desde);
  if (selecao?.tipo === "dia" && !controlesTodos.some((c) => c.d === selecao.d)) selecao = null; // mudou o período
  // dia de referência do DEL: o dia escolhido (ou o dia em que a faixa foi escolhida); sem dia = última pesagem de cada vaca
  const diaRef = selecao?.tipo === "dia" || selecao?.tipo === "faixa" ? selecao.d || null : null;
  const porDelBase = diaRef ? litrosPorDel(leite.filter((x) => x.d === diaRef), eventos, diaRef) : porDelTodos;
  const filtrado = !selecao ? leite
    : selecao.tipo === "dia" ? leite.filter((x) => x.d === selecao.d)
    : selecao.tipo === "vaca" ? leite.filter((x) => x.a === selecao.a)
    : leite.filter((x) => selecao.vacas.has(x.a) && (!selecao.d || x.d === selecao.d));
  const textoFiltro = !selecao ? ""
    : selecao.tipo === "dia" ? `controle de ${ctx.dataBr(selecao.d)}`
    : selecao.tipo === "vaca" ? `vaca ${nome(selecao.a)}`
    : `vacas com DEL ${FAIXAS_DEL[selecao.i][2]}${selecao.d ? ` no controle de ${ctx.dataBr(selecao.d)}` : ""} (${selecao.vacas.size})`;
  $("analiseLeiteFiltro").hidden = !selecao;
  $("analiseLeiteFiltroTexto").textContent = selecao ? `🔎 Mostrando só: ${textoFiltro}` : "";

  // números do alto: seguem o filtro, como num BI (as pesagens do ano inteiro da vaca, do dia ou da faixa)
  const naSelecao = !selecao ? () => true
    : selecao.tipo === "dia" ? (x) => x.d === selecao.d
    : selecao.tipo === "vaca" ? (x) => x.a === selecao.a
    : (x) => selecao.vacas.has(x.a) && (!selecao.d || x.d === selecao.d);
  const r = resumoLeite(todo.filter(naSelecao), hoje);
  const var30 = r.variacao == null ? "sem os 30 dias antes para comparar" : `${r.variacao >= 0 ? "▲" : "▼"} ${ctx.numBr(Math.abs(r.variacao))}% sobre os 30 dias antes`;
  const ctl = selecao?.tipo === "dia" ? "controle" : "último controle";
  const caixas = [
    [r.ultimo ? ctx.dataBr(r.ultimo.d) : "-", r.ultimo ? `${ctl} · ${r.ultimo.vacas} vaca(s)` : "nenhum controle ainda"],
    [r.ultimo ? L(r.ultimo.total) : "-", `total do ${ctl}`],
    [r.ultimo ? L(r.ultimo.media) : "-", `por vaca no ${ctl}`],
    [r.atual == null ? "-" : L(r.atual), `por vaca, média 30 dias · ${var30}`],
  ];
  $("analiseLeiteNumeros").innerHTML = `<p class="animal-cat">${selecao ? `Números de: ${escapar(textoFiltro)}.` : "Último controle e últimos 30 dias do rebanho (não dependem do período)."}</p><div class="rebanho-numeros">${caixas.map(([n, t]) => `<div><b>${escapar(n)}</b><span>${escapar(t)}</span></div>`).join("")}</div>`;
  const escolher = (nova) => {
    const igual = selecao && nova && selecao.tipo === nova.tipo && (selecao.d || null) === (nova.d || null) && selecao.a === nova.a && selecao.i === nova.i;
    selecao = igual ? null : nova; // clicar de novo no mesmo = tira o filtro
    desenhar();
  };

  // evolução: média por vaca (linha) e total do dia (colunas): dois gráficos, nunca dois eixos
  const controles = selecao?.tipo === "dia" ? controlesTodos : controlesDoLeite(filtrado);
  graficoLinha($("graficoMediaVaca"), {
    rotulo: "Média de litros por vaca em cada controle",
    fmtY: (v) => ctx.numBr(v),
    aoClicar: (p) => escolher({ tipo: "dia", d: p.x }),
    pontos: controles.map((c) => ({ x: c.d, y: c.media, destaque: selecao?.tipo === "dia" && c.d === selecao.d,
      dica: [`${L(c.media)} por vaca`, ctx.dataBr(c.d), `${c.vacas} vaca(s) pesada(s)`, "clique para filtrar este dia"] })),
  });
  graficoColunas($("graficoTotalDia"), {
    rotulo: "Total de litros em cada controle",
    datas: true,
    fmtY: (v) => ctx.numBr(v, 0),
    aoClicar: (p) => escolher({ tipo: "dia", d: p.rotulo }),
    pontos: controles.map((c) => ({ rotulo: c.d, y: c.total, destaque: selecao?.tipo === "dia" && c.d === selecao.d,
      dica: [L(c.total), ctx.dataBr(c.d), `${c.vacas} vaca(s) pesada(s)`, "clique para filtrar este dia"] })),
  });

  // litros × DEL: a última pesagem de cada vaca (no dia escolhido, as pesagens daquele dia)
  const porDel = selecao?.tipo === "faixa" ? porDelBase.filter((p) => selecao.vacas.has(p.a)) : selecao?.tipo === "vaca" ? porDelTodos : porDelBase;
  graficoPontos($("graficoDel"), {
    rotulo: "Litros por dia de cada vaca pelos dias em lactação",
    nomeX: "DEL (dias)",
    maxX: Math.max(305, ...porDel.map((p) => p.del)),
    fmtX: (v) => String(v),
    fmtY: (v) => ctx.numBr(v),
    aoClicar: (p) => escolher({ tipo: "vaca", a: p.a }),
    pontos: porDel.map((p) => ({ x: p.del, y: p.t, a: p.a, destaque: selecao?.tipo === "vaca" && p.a === selecao.a,
      dica: [`${L(p.t)} por dia`, nome(p.a), `DEL ${p.del} · ${ctx.dataBr(p.d)}`, "clique para filtrar esta vaca"] })),
  });
  // as faixas: com uma vaca escolhida, só ela; com uma faixa escolhida, todas as do dia de referência (a escolhida em destaque)
  const fonteFaixas = selecao?.tipo === "vaca" ? porDelTodos.filter((p) => p.a === selecao.a) : porDelBase;
  const faixas = mediaPorFaixa(fonteFaixas);
  graficoColunas($("graficoFaixas"), {
    rotulo: "Média de litros por faixa de dias em lactação",
    fmtY: (v) => ctx.numBr(v),
    aoClicar: (p) => {
      if (p.y == null) return;
      const [de, ate] = FAIXAS_DEL[p.i];
      const vacas = new Set(fonteFaixas.filter((x) => x.del >= de && x.del <= ate).map((x) => x.a));
      escolher({ tipo: "faixa", i: p.i, d: diaRef, vacas });
    },
    pontos: faixas.map((f, i) => ({
      rotulo: f.nome,
      y: f.media,
      i,
      destaque: selecao?.tipo === "faixa" && selecao.i === i,
      dica: f.media == null ? ["sem vaca", `DEL ${f.nome}`] : [`${L(f.media)} por vaca`, `DEL ${f.nome}`, `${f.vacas} vaca(s)`, "clique para filtrar esta faixa"],
    })),
  });

  // quem caiu: no dia escolhido, ou no último controle (só das vacas do filtro)
  const dia = selecao?.tipo === "dia" ? selecao.d : controles.at(-1)?.d;
  const vacasDoFiltro = new Set(filtrado.map((x) => x.a));
  const caiu = dia ? quedas(todo, dia).filter((q) => !selecao || vacasDoFiltro.has(q.a)) : [];
  $("analiseLeiteQuedas").innerHTML = !dia
    ? ""
    : `<h4 class="analise-titulo">▼ Caíram 20% ou mais no controle de ${ctx.dataBr(dia)}</h4>` +
      (caiu.length
        ? `<div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Vaca</th><th class="num">No dia</th><th class="num">Média 30 dias antes</th><th class="num">Variação</th></tr></thead><tbody>
          ${caiu.map((q) => `<tr><td>${escapar(nome(q.a))}</td><td class="num">${L(q.t)}</td><td class="num">${L(q.media)}</td><td class="num">▼ ${ctx.numBr(Math.abs(q.pct))}%</td></tr>`).join("")}
          </tbody></table></div>`
        : `<p class="animal-cat">Nenhuma vaca caiu 20% ou mais 🎉</p>`);

  // os mesmos números dos gráficos, em tabela (para quem não enxerga bem as cores ou quer copiar)
  $("analiseLeiteTabela").innerHTML = `
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Controle</th><th class="num">Vacas</th><th class="num">Total (L)</th><th class="num">Por vaca (L)</th></tr></thead><tbody>
      ${[...controlesDoLeite(filtrado)].reverse().map((c) => `<tr><td>${ctx.dataBr(c.d)}</td><td class="num">${c.vacas}</td><td class="num">${ctx.numBr(c.total)}</td><td class="num">${ctx.numBr(c.media)}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Vaca</th><th>Última pesagem</th><th class="num">DEL</th><th class="num">Litros/dia</th></tr></thead><tbody>
      ${[...porDel].sort((a, b) => a.del - b.del).map((p) => `<tr><td>${escapar(nome(p.a))}</td><td>${ctx.dataBr(p.d)}</td><td class="num">${p.del}</td><td class="num">${ctx.numBr(p.t)}</td></tr>`).join("")}
    </tbody></table></div>`;
}
