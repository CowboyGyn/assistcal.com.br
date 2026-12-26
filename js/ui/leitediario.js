// 🥛 Leite do dia (script 111): o total do dia por DESTINO — vendido (tanque), bezerras,
// consumo da casa e descarte. Um lançamento por dia; errou = anula e lança de novo.
// Entra pela fila (funciona sem internet), operação 'rebanho' tipo 'leite_dia'.
// O 📅 Planejamento usa estes números para o % de leite não vendido (mês com 15+ dias anotados).
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { naoVendidoDoDiario, DIAS_MINIMOS_DIARIO } from "../fazenda/planejamento.js";
import { graficoColunas } from "./graficos.js";

let h = null;
let copia = [];       // leite_diario_app: [{id, d, v, b, c, x, t, obs, alertas, quem}]
let anulando = null;  // id do dia sendo anulado

const num = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const lerLitros = (t) => {
  const s = String(t ?? "").trim();
  if (!s) return 0;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
};
const CAMPOS = [["vendido", "Vendido (tanque)"], ["bezerras", "Bezerras"], ["consumo", "Consumo da casa"], ["descarte", "Descarte"]];

// erro: logo embaixo do campo ou do botão que deu o problema; deu certo: a mensagem verde de sempre
function erro(texto, el) {
  $("okLeiteDia").hidden = true;
  avisoPerto(el, texto, { area: $("fazendaLeiteDia") });
}
function certo(texto) {
  limparAvisos($("fazendaLeiteDia"));
  $("okLeiteDia").textContent = texto;
  $("okLeiteDia").hidden = false;
}

function totalDoFormulario() {
  const f = $("formLeiteDia").elements;
  return CAMPOS.reduce((s, [k]) => s + (lerLitros(f[k].value) || 0), 0);
}

export async function desenharLeiteDiario(diario) {
  if (!h) return;
  const cartao = $("fazendaLeiteDia");
  cartao.hidden = h.fazenda() == null;
  if (cartao.hidden) return;
  copia = Array.isArray(diario?.valor) ? diario.valor : [];
  $("formLeiteDia").hidden = !h.podeLancar();
  const f = $("formLeiteDia").elements;
  if (!f.data.value) f.data.value = h.hoje();
  f.data.max = h.hoje();

  // o que ainda está na fila (lançado sem internet)
  const fila = (await lerFila()).filter((i) => i.fazenda === h.fazenda() && i.operacao === "rebanho" && i.dados?.tipo === "leite_dia");
  const naFila = new Set(fila.map((i) => i.dados.data));
  const todas = [
    ...fila.map((i) => ({ d: i.dados.data, v: i.dados.vendido, b: i.dados.bezerras, c: i.dados.consumo, x: i.dados.descarte, fila: true })),
    ...copia.filter((x) => !naFila.has(x.d)),
  ].sort((a, b) => (a.d < b.d ? 1 : -1));
  const linhas = todas.slice(0, 31);
  desenharGraficos(todas);

  // este mês: somas e % não vendido
  const mes = h.hoje().slice(0, 7);
  const doMes = linhas.filter((x) => x.d.slice(0, 7) === mes);
  const soma = (k) => doMes.reduce((s, x) => s + Number(x[k] || 0), 0);
  const total = soma("v") + soma("b") + soma("c") + soma("x");
  $("leiteDiaMes").innerHTML = doMes.length
    ? `<p class="login-texto"><b>Este mês (${doMes.length} dia${doMes.length === 1 ? "" : "s"}):</b> vendido ${num(soma("v"))} L · bezerras ${num(soma("b"))} · consumo ${num(soma("c"))} · descarte ${num(soma("x"))} · <b>não vendido ${total ? num((100 * (total - soma("v"))) / total) : 0}%</b>.</p>`
    : `<p class="login-texto">Nenhum dia anotado neste mês.</p>`;

  $("leiteDiaLista").innerHTML = linhas.length ? `<div class="tabela-rolagem"><table class="tabela-dre">
      <tr><td>Dia</td><td class="num">Vendido</td><td class="num">Bezerras</td><td class="num">Consumo</td><td class="num">Descarte</td><td class="num">Total</td><td></td></tr>
      ${linhas.map((x) => {
        const t = Number(x.v || 0) + Number(x.b || 0) + Number(x.c || 0) + Number(x.x || 0);
        const avisos = (x.alertas || []).map((a) => `<div class="animal-cat">${escapar(a)}</div>`).join("");
        return `<tr><td>${dataBr(x.d)}${x.fila ? " ⏳" : ""}${x.obs ? `<div class="animal-cat">${escapar(x.obs)}</div>` : ""}${avisos}</td>
          <td class="num">${num(x.v || 0)}</td><td class="num">${num(x.b || 0)}</td><td class="num">${num(x.c || 0)}</td><td class="num">${num(x.x || 0)}</td>
          <td class="num"><b>${num(t)}</b></td>
          <td>${!x.fila && h.podeLancar() ? `<button type="button" class="link" data-leite-dia-anular="${x.id}" data-dia="${x.d}">Anular</button>` : ""}</td></tr>`;
      }).join("")}
    </table></div>` : "";
}

// 📉 acompanhamento: % do leite que NÃO foi vendido, dia a dia (30 dias) e mês a mês (12 meses).
// O gráfico mostra o não vendido (bezerras + consumo + descarte): é ele que varia e pede atenção;
// a dica mostra também o % vendido.
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const pct = (parte, total) => (total ? Math.round((1000 * parte) / total) / 10 : null);
function desenharGraficos(todas) {
  const alvo = $("leiteDiaGraficos");
  if (!todas.length) { alvo.innerHTML = ""; return; }
  alvo.innerHTML = `<section><h4 class="analise-titulo">📉 Acompanhamento do leite vendido</h4>
      <p class="animal-cat">As colunas são o % do leite produzido que <b>não</b> foi vendido (bezerras + consumo + descarte). Passe o mouse ou toque para ver o % vendido.</p>
      <div class="analise-grade"><div id="graficoLeiteDiaDias"></div><div id="graficoLeiteDiaMeses"></div></div></section>`;
  const tot = (x) => Number(x.v || 0) + Number(x.b || 0) + Number(x.c || 0) + Number(x.x || 0);
  // dia a dia: os últimos 30 dias que têm anotação
  const hoje = new Date(`${h.hoje()}T00:00:00Z`);
  const desde = new Date(hoje.getTime() - 29 * 86400000).toISOString().slice(0, 10);
  const dias = todas.filter((x) => x.d >= desde).sort((a, b) => (a.d < b.d ? -1 : 1));
  graficoColunas($("graficoLeiteDiaDias"), {
    rotulo: "% não vendido por dia (últimos 30 dias)", fmtY: (v) => `${num(v)}%`, datas: true, topoMinimo: 10,
    pontos: dias.map((x) => {
      const t = tot(x);
      const nv = pct(t - Number(x.v || 0), t);
      return { rotulo: x.d, y: nv, dica: [`${num(nv ?? 0)}% não vendido`, dataBr(x.d) + (x.fila ? " ⏳" : ""),
        `vendido ${num(x.v || 0)} L de ${num(t)} L (${num(pct(Number(x.v || 0), t) ?? 0)}%)`,
        `bezerras ${num(x.b || 0)} · consumo ${num(x.c || 0)} · descarte ${num(x.x || 0)}`] };
    }),
  });
  // mês a mês: 12 meses
  const meses = naoVendidoDoDiario(todas).slice(-12);
  const mesCurto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
  graficoColunas($("graficoLeiteDiaMeses"), {
    rotulo: "% não vendido por mês", fmtY: (v) => `${num(v)}%`, topoMinimo: 10,
    pontos: meses.map((x) => ({ rotulo: mesCurto(x.m), y: x.pctNaoVendido,
      dica: [`${num(x.pctNaoVendido ?? 0)}% não vendido`, `${mesCurto(x.m)} · ${x.dias} dia${x.dias === 1 ? "" : "s"} anotado${x.dias === 1 ? "" : "s"}`,
        `vendido ${num(x.vendido)} L de ${num(x.produzido)} L (${num(x.pctVendido ?? 0)}%)`,
        `bezerras ${num(x.bezerras)} · consumo ${num(x.consumo)} · descarte ${num(x.descarte)}`,
        ...(x.dias < DIAS_MINIMOS_DIARIO ? [`menos de ${DIAS_MINIMOS_DIARIO} dias: o 📅 Planejamento ainda não usa este mês`] : [])] })),
  });
}

export function ligarLeiteDiario(ajudantes) {
  h = ajudantes;
  const f = $("formLeiteDia");
  f.addEventListener("input", () => {
    limparAvisos(f);
    const t = totalDoFormulario();
    $("leiteDiaTotal").textContent = Number.isNaN(t) ? "Total: confira os números" : `Total do dia: ${num(t)} L`;
  });
  f.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = f.elements;
    const dados = { tipo: "leite_dia", data: e.data.value, observacoes: e.observacoes.value.trim() };
    for (const [k, nome] of CAMPOS) {
      const v = lerLitros(e[k].value);
      if (Number.isNaN(v) || v < 0 || v > 100000) return erro(`${nome}: use um número de litros (ex.: 850 ou 12,5).`, e[k]);
      dados[k] = Math.round(v * 10) / 10;
    }
    if (!dados.data) return erro("Informe a data.", e.data);
    if (dados.data > h.hoje()) return erro("A data não pode ser no futuro.", e.data);
    if (dados.vendido + dados.bezerras + dados.consumo + dados.descarte <= 0) return erro("Informe pelo menos um destino do leite.", e.vendido);
    if (copia.some((x) => x.d === dados.data)) return erro(`O leite de ${dataBr(dados.data)} já foi lançado. Para trocar, anule e lance de novo.`, e.data);
    const t = dados.vendido + dados.bezerras + dados.consumo + dados.descarte;
    try {
      await lancar(h.fazenda(), "rebanho", dados, `🥛 Leite do dia ${dataBr(dados.data)}: ${num(t)} L (vendido ${num(dados.vendido)})`);
    } catch (falha) {
      return erro(falha.message, f.querySelector("button[type=submit]"));
    }
    for (const [k] of CAMPOS) e[k].value = "";
    e.observacoes.value = "";
    $("leiteDiaTotal").textContent = "";
    certo(navigator.onLine ? "✅ Lançado." : "⏳ Guardado no aparelho: sobe quando a internet voltar.");
    await h.depoisDeLancar();
  }));

  // anular (com motivo)
  $("leiteDiaLista").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-leite-dia-anular]");
    if (!b) return;
    anulando = Number(b.dataset.leiteDiaAnular);
    $("formLeiteDiaAnular").hidden = false;
    $("tituloLeiteDiaAnular").textContent = `Anular o leite de ${dataBr(b.dataset.dia)}`;
    $("formLeiteDiaAnular").elements.motivo.value = "";
    limparAvisos($("fazendaLeiteDia"));
    $("formLeiteDiaAnular").elements.motivo.focus();
  });
  $("btnLeiteDiaAnularCancelar").addEventListener("click", () => { $("formLeiteDiaAnular").hidden = true; });
  $("formLeiteDiaAnular").addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const motivo = ev.target.elements.motivo.value.trim();
    if (motivo.length < 3) return erro("Escreva o motivo da anulação (3 letras ou mais).", ev.target.elements.motivo);
    try {
      await lancar(h.fazenda(), "rebanho", { tipo: "leite_dia_anular", id: anulando, motivo }, "🥛 Leite do dia anulado");
    } catch (falha) {
      return erro(falha.message, ev.target.querySelector("button[type=submit]"));
    }
    $("formLeiteDiaAnular").hidden = true;
    certo("✅ Anulação na fila.");
    await h.depoisDeLancar();
  }));
}
