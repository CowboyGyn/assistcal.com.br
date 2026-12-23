// 📈 Análise financeira (H6): DRE mês a mês, custo (COE) por grupo e por centro e custo por litro,
// a partir da cópia do gerencial (funciona sem internet; só o financeiro recebe os números).
// Competência e só o que foi aprovado, igual ao 📊 Gerencial. Filtro cruzado igual ao das outras
// análises: clicar num mês, num grupo de custo ou num centro filtra o resto do cartão.
import { $, escapar } from "./comum.js";
import { ultimosMeses } from "../fazenda/reproanalise.js";
import { dreMensal, totaisDoPeriodo, coePorMes, coePorGrupo, coePorCentro, indicadores } from "../fazenda/financeanalise.js";
import { graficoColunas } from "./graficos.js";

const CHAVE_PERIODO = "minha-fazenda:analise-fin-meses";
let ctx = null;
let ultimo = null; // cópia do gerencial
let selecao = null; // {tipo: "mes", m} | {tipo: "grupo", g} | {tipo: "centro", c}

export function ligarAnaliseFinanceira(contexto) {
  ctx = contexto;
  try {
    const guardado = localStorage.getItem(CHAVE_PERIODO);
    if (guardado) $("finPeriodo").value = guardado;
  } catch {
    // só não lembra
  }
  $("finPeriodo").addEventListener("change", () => {
    try {
      localStorage.setItem(CHAVE_PERIODO, $("finPeriodo").value);
    } catch {
      // só não lembra
    }
    selecao = null;
    desenhar();
  });
  $("btnFinLimpar").addEventListener("click", () => {
    selecao = null;
    desenhar();
  });
  let largura = 0;
  new ResizeObserver(() => {
    const w = $("fazendaFinAnalise").clientWidth;
    if (w && Math.abs(w - largura) > 20) {
      largura = w;
      desenhar();
    }
  }).observe($("fazendaFinAnalise"));
}

export function desenharAnaliseFinanceira(gerencial) {
  ultimo = gerencial || null;
  // quem não é do financeiro recebe tudo vazio: o cartão nem aparece
  $("fazendaFinAnalise").hidden = !!gerencial && !gerencial.valor.dre.length && !gerencial.valor.saldos.length;
  desenhar();
}

export function esconderAnaliseFinanceira() {
  ultimo = null;
  selecao = null;
  $("fazendaFinAnalise").hidden = true;
}

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (m) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
// nome curto do grupo embaixo da coluna, pelo número da linha do DRE (o nome inteiro fica na dica)
const GRUPO_CURTO = { 21: "Alimentação", 22: "Sanidade\nreprodução", 23: "Agricultura\nvolumosos", 24: "Mão de\nobra", 25: "Máquinas\nserviços", 26: "Admin.\nimpostos" };
const GRAFICOS = ["graficoFinResultado", "graficoFinReceita", "graficoFinCoe", "graficoFinLitro", "graficoFinGrupo", "graficoFinCentro"];

function desenhar() {
  if (!ctx) return;
  const copia = ultimo;
  if (!copia) {
    $("finSituacao").textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixado neste aparelho.";
    for (const id of ["finNumeros", ...GRAFICOS, "finTabela"]) $(id).replaceChildren();
    $("finFiltro").hidden = true;
    return;
  }
  const brl = (v) => `R$ ${ctx.brl(v)}`;
  const pctTxt = (v) => (v == null ? "-" : `${ctx.numBr(v)}%`);
  const porLitro = (v) => (v == null ? "-" : `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`);
  // eixo curto: "12 mil" (o valor exato fica na dica e na tabela)
  const eixo = (v) => (Math.abs(v) >= 1000 ? `${ctx.numBr(v / 1000, 1)} mil` : ctx.numBr(v, 0));

  const { dre, litros, concentrado = null } = copia.valor; // concentrado: cópia antiga não tem (até sincronizar)
  const meses = ultimosMeses(ctx.hoje(), Number($("finPeriodo").value) || 12);
  $("finSituacao").textContent = `Cópia de ${ctx.quando(copia.em)}. Competência (leite pelo mês de referência, despesa pela data da nota), só o que foi APROVADO; `
    + `de ${mesCurto(meses[0])} a ${mesCurto(meses.at(-1))}. Financiamento, investimento e Particular ficam fora, como no DRE.`;


  const mensal = dreMensal(dre, litros, meses, concentrado);

  // filtro cruzado
  const texto = !selecao ? ""
    : selecao.tipo === "mes" ? mesCurto(selecao.m)
    : selecao.tipo === "grupo" ? `custo com ${selecao.g.replace(/^\d+\s*/, "").toLowerCase()}`
    : `centro ${selecao.c}`;
  $("finFiltro").hidden = !selecao;
  $("finFiltroTexto").textContent = selecao ? `🔎 Mostrando só: ${texto}` : "";
  const escolher = (nova) => {
    const igual = selecao && selecao.tipo === nova.tipo && selecao.m === nova.m && selecao.g === nova.g && selecao.c === nova.c;
    selecao = igual ? null : nova;
    desenhar();
  };
  const dicaFiltro = "clique para filtrar";
  const mesesF = selecao?.tipo === "mes" ? [selecao.m] : meses;
  const filtroCusto = { grupo: selecao?.tipo === "grupo" ? selecao.g : null, centro: selecao?.tipo === "centro" ? selecao.c : null };

  // números do alto: seguem o filtro, como num BI. Mês = tudo daquele mês; grupo/centro = o COE
  // e o COE por litro só daquele custo (receita, margem e resultado ficam do período)
  const mensalF = mensal.filter((x) => mesesF.includes(x.mes));
  const t = totaisDoPeriodo(mensalF, dre, mesesF);
  if (filtroCusto.grupo || filtroCusto.centro) {
    t.coe = coePorMes(dre, mesesF, filtroCusto).reduce((s, x) => s + x.valor, 0);
    t.coeLitro = t.litros ? t.coe / t.litros : null;
  }
  const soCusto = filtroCusto.grupo || filtroCusto.centro ? ` (só ${texto})` : "";
  const caixas = [
    [brl(t.receitaLiquida), "receita líquida"],
    [brl(t.coe), `custo operacional efetivo (COE)${soCusto}`],
    [brl(t.margemBruta), `margem bruta${t.pctMargem == null ? "" : ` (${ctx.numBr(t.pctMargem)}% da receita bruta)`}`],
    [brl(t.resultado), "resultado (margem + financeiro)"],
    [ctx.numBr(t.litros, 0) + " L", "litros vendidos"],
    [porLitro(t.receitaLitro), "receita líquida por litro"],
    [porLitro(t.coeLitro), `COE por litro${soCusto}`],
    [t.pctAlimentacao == null ? "-" : `${ctx.numBr(t.pctAlimentacao)}%`, "alimentação no COE"],
    [pctTxt(t.pctConcentrado), concentrado ? "concentrado na receita do leite (ref. até 30 a 35%)" : "concentrado: sincronize para calcular"],
    [pctTxt(t.pctMaoDeObra), "mão de obra na receita do leite (ref. 10 a 15%)"],
    [brl(t.rmca), `RMCA (receita do leite − alimentação)${t.rmcaLitro == null ? "" : `: ${porLitro(t.rmcaLitro)}/L`}`],
  ];
  // explicação completa na dica (passar o mouse ou tocar e segurar)
  const DICA = {
    9: "Concentrado protéico + energético + minerais e aditivos (contas 2.01.01.01, 2.01.01.02 e 2.01.01.03) ÷ receita bruta do leite.",
    10: "Mão de obra (linha 24 do DRE) ÷ receita bruta do leite.",
    11: "Receita bruta do leite − alimentação total: alimentação comprada (linha 21: concentrado, minerais, volumoso, leite) + agricultura e volumosos (linha 23, o volumoso produzido na fazenda).",
  };
  $("finNumeros").innerHTML = `<p class="animal-cat">${selecao ? `Números de: ${escapar(texto)}.` : `Números do período inteiro (${mesCurto(meses[0])} a ${mesCurto(meses.at(-1))}).`}</p><div class="rebanho-numeros">${caixas.map(([n, x], i) => `<div${DICA[i] ? ` title="${escapar(DICA[i])}"` : ""}><b>${escapar(n)}</b><span>${escapar(x)}</span></div>`).join("")}</div>`;
  const destaqueMes = (m) => selecao?.tipo === "mes" && selecao.m === m;
  const clicarMes = (p) => escolher({ tipo: "mes", m: p.m });

  // A. resultado e B. receita líquida por mês (não dependem de grupo/centro de custo)
  graficoColunas($("graficoFinResultado"), {
    rotulo: "Resultado por mês", fmtY: eixo, aoClicar: clicarMes,
    pontos: mensal.map((x) => ({ rotulo: mesCurto(x.mes), y: x.resultado, m: x.mes, destaque: destaqueMes(x.mes),
      dica: [brl(x.resultado), mesCurto(x.mes), `margem bruta ${brl(x.margemBruta)} · financeiro ${brl(x.financeiro)}`, dicaFiltro] })),
  });
  graficoColunas($("graficoFinReceita"), {
    rotulo: "Receita líquida por mês", fmtY: eixo, aoClicar: clicarMes,
    pontos: mensal.map((x) => ({ rotulo: mesCurto(x.mes), y: x.receitaLiquida, m: x.mes, destaque: destaqueMes(x.mes),
      dica: [brl(x.receitaLiquida), mesCurto(x.mes), `${ctx.numBr(x.litros, 0)} L · ${porLitro(x.receitaLitro)} por litro`, dicaFiltro] })),
  });

  // C. COE por mês e D. COE por litro (seguem o grupo/centro escolhido)
  const coeMes = coePorMes(dre, meses, filtroCusto);
  graficoColunas($("graficoFinCoe"), {
    rotulo: "Custo operacional efetivo (COE) por mês", fmtY: eixo, aoClicar: clicarMes,
    pontos: coeMes.map((x) => ({ rotulo: mesCurto(x.mes), y: x.valor, m: x.mes, destaque: destaqueMes(x.mes), dica: [brl(x.valor), mesCurto(x.mes), dicaFiltro] })),
  });
  graficoColunas($("graficoFinLitro"), {
    rotulo: "COE por litro vendido, por mês",
    fmtY: (v) => ctx.numBr(v, 2),
    aoClicar: clicarMes,
    pontos: coeMes.map((x, i) => {
      const l = mensal[i].litros;
      const v = l ? x.valor / l : null;
      return { rotulo: mesCurto(x.mes), y: v, m: x.mes, destaque: destaqueMes(x.mes),
        dica: v == null ? ["sem litros vendidos", mesCurto(x.mes), "(sem demonstrativo do leite aprovado)"] : [`${porLitro(v)} por litro`, mesCurto(x.mes), `${brl(x.valor)} ÷ ${ctx.numBr(l, 0)} L`, dicaFiltro] };
    }),
  });

  // E. COE por grupo e F. por centro (seguem o mês; o gráfico clicado mostra todos, com o escolhido em destaque)
  graficoColunas($("graficoFinGrupo"), {
    rotulo: "COE por grupo de despesa", fmtY: eixo,
    aoClicar: (p) => escolher({ tipo: "grupo", g: p.g }),
    pontos: coePorGrupo(dre, mesesF, selecao?.tipo === "grupo" ? {} : filtroCusto).map((x) => ({ rotulo: GRUPO_CURTO[x.linha.slice(0, 2)] || x.nome, y: x.valor, g: x.linha,
      destaque: selecao?.tipo === "grupo" && selecao.g === x.linha, dica: [brl(x.valor), x.nome, dicaFiltro] })),
  });
  graficoColunas($("graficoFinCentro"), {
    rotulo: "COE por centro de custo", fmtY: eixo,
    aoClicar: (p) => escolher({ tipo: "centro", c: p.c }),
    pontos: coePorCentro(dre, mesesF, selecao?.tipo === "centro" ? {} : filtroCusto).map((x) => ({ rotulo: x.centro, y: x.valor, c: x.centro,
      destaque: selecao?.tipo === "centro" && selecao.c === x.centro, dica: [brl(x.valor), x.centro, dicaFiltro] })),
  });

  // tabela: DRE mês a mês (segue o mês escolhido; o COE segue o grupo/centro)
  const linhas = mensal.filter((x) => mesesF.includes(x.mes)).reverse();
  const coeDe = new Map(coeMes.map((x) => [x.mes, x.valor]));
  const filtrandoCusto = filtroCusto.grupo || filtroCusto.centro;
  const v = (n) => `<span class="${n < 0 ? "negativo" : ""}">${ctx.brl(n)}</span>`;
  $("finTabela").innerHTML = `
    <h4 class="analise-titulo">DRE mês a mês${filtrandoCusto ? ` (COE só de: ${escapar(texto)})` : ""}</h4>
    <div class="relat-rolar"><table class="tabela-relat"><thead><tr><th>Mês</th><th class="num">Receita bruta</th><th class="num">Impostos</th>
      <th class="num">Receita líquida</th><th class="num">COE</th><th class="num">Margem bruta</th><th class="num">Financeiro</th><th class="num">Resultado</th>
      <th class="num">Litros</th><th class="num">COE/L</th><th class="num">% concentrado</th><th class="num">% mão de obra</th><th class="num">RMCA</th></tr></thead><tbody>
      ${linhas.map((x) => {
        const coe = filtrandoCusto ? coeDe.get(x.mes) : x.coe;
        const ind = indicadores(x);
        return `<tr><td>${mesCurto(x.mes)}</td><td class="num">${v(x.receitaBruta)}</td><td class="num">${v(x.impostos)}</td><td class="num">${v(x.receitaLiquida)}</td>
        <td class="num">${v(coe)}</td><td class="num">${v(x.margemBruta)}</td><td class="num">${v(x.financeiro)}</td><td class="num">${v(x.resultado)}</td>
        <td class="num">${ctx.numBr(x.litros, 0)}</td><td class="num">${x.litros ? porLitro(coe / x.litros) : "-"}</td>
        <td class="num">${pctTxt(ind.pctConcentrado)}</td><td class="num">${pctTxt(ind.pctMaoDeObra)}</td><td class="num">${v(x.rmca)}</td></tr>`;
      }).join("")}
    </tbody></table></div>`;
}
