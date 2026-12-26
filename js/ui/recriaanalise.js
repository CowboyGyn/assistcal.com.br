// 📊 Análise do rebanho e da recria (H6): composição do rebanho, nascimentos, curva de crescimento
// das novilhas (% do peso adulto pela idade, com a meta de 55%) e GMD por categoria, a partir da
// cópia do aparelho (funciona sem internet). Filtro cruzado igual ao das outras análises:
// clicar numa categoria, num mês de nascimento ou num animal filtra o resto do cartão.
import { $, escapar } from "./comum.js";
import { ultimosMeses } from "../fazenda/reproanalise.js";
import { pesagensDoHistorico, ultimoPeso, idadeMeses, porCategoria, nascimentosPorMes, curvaRecria, gmdPorCategoria, abaixoDaMeta, numerosRecria,
  CRESCENDO, META_COBERTURA, MESES_META, MESES_1PARTO, META_PARTO, foraDoPadrao } from "../fazenda/recriaanalise.js";
import { graficoColunas, graficoPontos } from "./graficos.js";

let ctx = null;
let ultimo = null; // { historico, rebanho }
let selecao = null; // {tipo: "categoria", c} | {tipo: "mes", m} | {tipo: "animal", a}

export function ligarAnaliseRecria(contexto) {
  ctx = contexto;
  $("btnRecriaLimpar").addEventListener("click", () => {
    selecao = null;
    desenhar();
  });
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("fazendaRecriaAnalise").clientWidth;
    if (w && Math.abs(w - largura) > 20) {
      largura = w;
      desenhar();
    }
  }).observe($("fazendaRecriaAnalise"));
}

export function desenharAnaliseRecria(historico, rebanho) {
  ultimo = { historico, rebanho };
  $("fazendaRecriaAnalise").hidden = false;
  desenhar();
}

export function esconderAnaliseRecria() {
  ultimo = null;
  selecao = null;
  $("fazendaRecriaAnalise").hidden = true;
}

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (m) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
// nome curto em duas linhas embaixo das colunas (o nome inteiro fica na dica)
const CURTO = {
  bezerra_aleitamento: "bezerra\naleit.", bezerra_desmamada: "bezerra\ndesm.", novilha_recria: "novilha\nrecria",
  novilha_apta: "novilha\napta", novilha_prenhe: "novilha\nprenhe", vaca_lactacao: "vaca\nlactação", vaca_seca: "vaca\nseca",
  bezerro_aleitamento: "bezerro\naleit.", bezerro_desmamado: "bezerro\ndesm.", macho_adulto: "macho\nadulto",
};
const GRAFICOS = ["graficoRecriaCategorias", "graficoRecriaNascimentos", "graficoRecriaCurva", "graficoRecriaGmd"];

function desenhar() {
  if (!ultimo || !ctx) return;
  const { historico, rebanho } = ultimo;
  if (!historico || !rebanho) {
    $("recriaSituacao").textContent = navigator.onLine ? "Baixando o histórico..." : "📴 O histórico ainda não foi baixado neste aparelho.";
    for (const id of ["recriaNumeros", ...GRAFICOS, "recriaTabela"]) $(id).replaceChildren();
    return;
  }
  const hoje = ctx.hoje();
  const animais = rebanho.valor.animais || [];
  const pesagens = pesagensDoHistorico(historico.valor.eventos || []);
  const ultimos = ultimoPeso(pesagens);
  const nomes = new Map(animais.map((a) => [a.animal_id, ctx.rotulo(a)]));
  const nome = (id) => nomes.get(id) || `animal nº ${id}`;
  const cat = (c) => ctx.categorias[c] || c;
  $("recriaSituacao").textContent = `Cópia de ${ctx.quando(historico.em)}. Animais ativos hoje; o que ainda está na fila entra depois de sincronizar.`;


  // o filtro escolhe um grupo de ANIMAIS
  const meses = ultimosMeses(hoje, 12);
  let ids = null; // null = todos
  if (selecao?.tipo === "categoria") ids = new Set(animais.filter((a) => a.categoria === selecao.c).map((a) => a.animal_id));
  if (selecao?.tipo === "mes") ids = new Set(animais.filter((a) => a.data_nascimento?.slice(0, 7) === selecao.m).map((a) => a.animal_id));
  if (selecao?.tipo === "animal") ids = new Set([selecao.a]);
  const animaisF = ids ? animais.filter((a) => ids.has(a.animal_id)) : animais;

  const texto = !selecao ? ""
    : selecao.tipo === "categoria" ? cat(selecao.c)
    : selecao.tipo === "mes" ? `nascidos em ${mesCurto(selecao.m)}`
    : nome(selecao.a);
  $("recriaFiltro").hidden = !selecao;
  $("recriaFiltroTexto").textContent = selecao ? `🔎 Mostrando só: ${texto}` : "";

  // números do alto: sem filtro, os do painel do banco; com filtro, calculados no aparelho para os animais escolhidos
  const p = rebanho.valor.painel || {};
  const rb = p.rebanho || {}, rc = p.recria || {}, rp = p.reproducao || {}, sd = p.saidas_12m || {};
  const saidas = Object.values(sd.por_situacao || {}).reduce((s, n) => s + n, 0);
  const caixas = [
    [rb.ativos ?? "-", "animais ativos"],
    [rc.bezerros_sem_desmama ?? "-", "bezerros passando da idade da desmama"],
    [rc.novilhas_abaixo_meta ?? "-", `novilhas abaixo da meta de ${META_COBERTURA}% do adulto (${rc.novilhas_pesadas ?? 0} pesadas)`],
    [rc.gmd_medio_90d == null ? "-" : `${ctx.numBr(rc.gmd_medio_90d, 3)} kg`, `ganho por dia (GMD), 90 dias (${rc.animais_gmd ?? 0} animais)`],
    [rp.idade_1o_parto_meses == null ? "-" : `${ctx.numBr(rp.idade_1o_parto_meses)} meses`, `idade ao 1º parto (${rp.primeiros_partos ?? 0} partos; meta 24)`],
    [saidas, "saídas em 12 meses"],
    [sd.mortes_menos_12m ?? 0, "mortes de animais com menos de 12 meses (12 meses)"],
  ];
  if (selecao) {
    const n = numerosRecria(animaisF, pesagens, hoje);
    caixas.length = 0;
    caixas.push(
      [n.animais, "animais"],
      [n.idadeMedia == null ? "-" : `${ctx.numBr(n.idadeMedia)} meses`, "idade média"],
      [`${n.comPeso} de ${n.animais}`, "com peso registrado"],
      [n.pctAdulto == null ? "-" : `${n.pctAdulto}%`, `do peso adulto, média da recria (${n.recria} fêmea(s) na recria)`],
      [n.gmd == null ? "-" : `${ctx.numBr(n.gmd, 3)} kg`, `ganho por dia (GMD), 90 dias (${n.pesagensGmd} pesagem(ns))`],
      [n.abaixoMeta, `novilhas abaixo da meta de ${META_COBERTURA}% do adulto`],
    );
  }
  $("recriaNumeros").innerHTML = `<p class="animal-cat">${selecao ? `Números de: ${escapar(texto)}.` : "Números do painel do rebanho (todos os animais)."}</p><div class="rebanho-numeros">${caixas.map(([n, t]) => `<div><b>${escapar(n)}</b><span>${escapar(t)}</span></div>`).join("")}</div>`;
  const escolher = (nova) => {
    const igual = selecao && selecao.tipo === nova.tipo && selecao.c === nova.c && selecao.m === nova.m && selecao.a === nova.a;
    selecao = igual ? null : nova;
    desenhar();
  };
  const dicaFiltro = "clique para filtrar";
  // o gráfico onde se clicou mostra tudo (o escolhido em destaque); os outros, só o filtrado

  // A. animais por categoria hoje
  const fonteCat = selecao?.tipo === "categoria" ? animais : animaisF;
  graficoColunas($("graficoRecriaCategorias"), {
    rotulo: "Animais ativos por categoria hoje",
    fmtY: (v) => ctx.numBr(v, 0),
    inteiro: true,
    aoClicar: (q) => escolher({ tipo: "categoria", c: q.c }),
    pontos: porCategoria(fonteCat, ctx.ordem).map((x) => ({ rotulo: CURTO[x.categoria] || cat(x.categoria), y: x.n, c: x.categoria,
      destaque: selecao?.tipo === "categoria" && selecao.c === x.categoria, dica: [`${x.n} animal(is)`, cat(x.categoria), dicaFiltro] })),
  });

  // B. nascimentos por mês (animais ativos)
  const fonteNasc = selecao?.tipo === "mes" ? animais : animaisF;
  graficoColunas($("graficoRecriaNascimentos"), {
    rotulo: "Nascimentos por mês, animais ativos",
    fmtY: (v) => ctx.numBr(v, 0),
    inteiro: true,
    aoClicar: (q) => (q.y ? escolher({ tipo: "mes", m: q.m }) : null),
    pontos: nascimentosPorMes(fonteNasc, meses).map((x) => ({ rotulo: mesCurto(x.mes), y: x.n, m: x.mes,
      destaque: selecao?.tipo === "mes" && selecao.m === x.mes,
      dica: [`${x.n} nascimento(s)`, mesCurto(x.mes), `${x.femeas} fêmea(s) · ${x.machos} macho(s)`, dicaFiltro] })),
  });

  // C. curva da recria: cada pesagem das fêmeas da recria (% do peso adulto pela idade)
  const curva = curvaRecria(selecao?.tipo === "animal" ? animais : animaisF, pesagens);
  graficoPontos($("graficoRecriaCurva"), {
    rotulo: "Peso das fêmeas da recria em % do peso adulto, pela idade",
    nomeX: "idade (meses)",
    maxX: Math.max(MESES_1PARTO + 2, ...curva.map((c) => c.idade)),
    fmtX: (v) => String(v),
    fmtY: (v) => `${ctx.numBr(v, 0)}%`,
    topoMinimo: 100,
    linhasY: [{ y: META_COBERTURA, texto: `meta para cobrir: ${META_COBERTURA}%` }, { y: META_PARTO, texto: `meta no parto: ${META_PARTO}%` }],
    linhasX: [{ x: MESES_META, texto: `cobrir: ${MESES_META} m` }, { x: MESES_1PARTO, texto: `1º parto: ${MESES_1PARTO} m` }],
    aoClicar: (q) => escolher({ tipo: "animal", a: q.a }),
    pontos: curva.map((c) => {
      const fora = foraDoPadrao(c.idade, c.pct);
      return { x: c.idade, y: c.pct, a: c.a, fora: Boolean(fora), destaque: selecao?.tipo === "animal" && selecao.a === c.a,
        dica: [`${ctx.numBr(c.pct, 0)}% do adulto`, nome(c.a), `${ctx.numBr(c.kg, 0)} kg · ${c.aproximada ? "≈ " : ""}${ctx.numBr(c.idade)} meses · ${ctx.dataBr(c.d)}`,
          ...(fora ? [`⚠️ ${fora}`] : []), "clique para filtrar este animal"] };
    }),
  });

  // D. GMD médio por categoria (pesagens dos últimos 90 dias)
  const fonteGmd = selecao?.tipo === "categoria" ? animais : animaisF;
  graficoColunas($("graficoRecriaGmd"), {
    rotulo: "Ganho de peso por dia (GMD) médio por categoria, últimos 90 dias",
    fmtY: (v) => ctx.numBr(v, 2),
    aoClicar: (q) => escolher({ tipo: "categoria", c: q.c }),
    pontos: gmdPorCategoria(fonteGmd, pesagens, hoje, 90).map((x) => ({ rotulo: CURTO[x.categoria] || cat(x.categoria), y: x.media, c: x.categoria,
      destaque: selecao?.tipo === "categoria" && selecao.c === x.categoria,
      dica: [`${ctx.numBr(x.media, 3)} kg/dia`, cat(x.categoria), `${x.pesagens} pesagem(ns) de ${x.animais} animal(is)`, dicaFiltro] })),
  });

  // tabela (segue o filtro): quem ainda cresce primeiro, depois os adultos
  const ordemCat = new Map(ctx.ordem.map((c, i) => [c, i]));
  const lista = [...animaisF].sort((p1, p2) =>
    (CRESCENDO.includes(p2.categoria) - CRESCENDO.includes(p1.categoria)) || ordemCat.get(p1.categoria) - ordemCat.get(p2.categoria)
    || (p1.data_nascimento || "").localeCompare(p2.data_nascimento || ""));
  $("recriaTabela").innerHTML = `
    <h4 class="analise-titulo">Animais (${lista.length})</h4>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Animal</th><th>Categoria</th><th class="num">Idade (meses)</th>
      <th class="num">Último peso (kg)</th><th>Pesado em</th><th class="num">% do adulto</th><th class="num">GMD (kg/dia)</th><th class="num">ECC</th></tr></thead><tbody>
      ${lista.map((a) => {
        const u = ultimos.get(a.animal_id);
        const alerta = abaixoDaMeta(a, u, hoje) ? ` ⚠️ abaixo de ${META_COBERTURA}%` : "";
        return `<tr><td>${escapar(nome(a.animal_id))}</td><td>${escapar(cat(a.categoria))}</td>
          <td class="num">${a.nascimento_aproximado ? "≈ " : ""}${ctx.numBr(idadeMeses(a.data_nascimento, hoje))}</td>
          <td class="num">${u ? ctx.numBr(u.kg, 1) + (u.fita ? " (fita)" : "") : ""}</td><td>${u ? ctx.dataBr(u.d) : ""}</td>
          <td class="num">${u?.pct != null ? ctx.numBr(u.pct, 0) + "%" : ""}${alerta}</td>
          <td class="num">${u?.gmd != null ? ctx.numBr(u.gmd, 3) : ""}</td><td class="num">${u?.ecc != null ? ctx.numBr(u.ecc, 2) : ""}</td></tr>`;
      }).join("")}
    </tbody></table></div>`;
}
