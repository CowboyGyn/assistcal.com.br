// Planilha do leite (etapa H2): todas as vacas em lactação numa tabela, uma coluna por ordenha
// (ou o total do dia). Enter = vaca de baixo; Tab = para o lado. O que já foi lançado (cópia do
// aparelho + fila) aparece travado. O digitado fica guardado no aparelho até lançar (rascunho).
// Um toque lança tudo pela fila: um lançamento por ordenha. Serve no celular e no computador.
import { $, escapar } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { colunasDoModo, lerLitros, montarLotes, media30, LIMITE_LITROS, AVISO_ORDENHA } from "../fazenda/leitelote.js";

const CHAVE = "minha-fazenda:leite-rascunho";
const CHAVE_MODO = "minha-fazenda:leite-modo"; // como a fazenda anota (lembrado no aparelho)
let h = null; // ajudantes vindos do fazenda.js
let restauradoPara = null; // fazenda cuja data/modo já foram restaurados nesta abertura

// ao abrir: volta a data e o modo do rascunho (se há digitado esperando); senão, o último modo usado
function restaurarEscolhas() {
  if (restauradoPara === h.fazenda()) return;
  restauradoPara = h.fazenda();
  const r = lerRascunho();
  if (r?.fazenda === h.fazenda() && Object.keys(r.valores || {}).length && r.data <= h.hoje()) {
    $("loteLeiteData").value = r.data;
    $("loteLeiteModo").value = r.modo;
    return;
  }
  try {
    const modo = localStorage.getItem(CHAVE_MODO);
    if (modo) $("loteLeiteModo").value = modo;
  } catch {
    // sem armazenamento
  }
}

function lerRascunho() {
  try {
    const r = JSON.parse(localStorage.getItem(CHAVE));
    return r && typeof r === "object" ? r : null;
  } catch {
    return null;
  }
}

function guardarRascunho() {
  const valores = {};
  for (const i of $("loteLeiteTabela").querySelectorAll("input[data-vaca]")) if (i.value.trim()) valores[`${i.dataset.vaca}|${i.dataset.col}`] = i.value;
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ fazenda: h.fazenda(), data: $("loteLeiteData").value, modo: $("loteLeiteModo").value, valores }));
  } catch {
    // sem espaço: só não guarda
  }
}

function apagarRascunho() {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // ignora
  }
}

const nomeColuna = (c) => (c == null ? "Total do dia" : `${c}ª ordenha`);

export async function desenharPlanilhaLeite() {
  if (!h || $("fazendaLeiteLote").hidden) return;
  restaurarEscolhas();
  const data = $("loteLeiteData");
  if (!data.value) data.value = h.hoje();
  data.max = h.hoje();
  const rascunho = lerRascunho();
  const valores = rascunho?.fazenda === h.fazenda() && rascunho.data === data.value && rascunho.modo === $("loteLeiteModo").value
    ? rascunho.valores : {};

  // quem estava com o cursor numa célula continua nela depois de redesenhar
  const foco = document.activeElement?.dataset?.vaca ? `${document.activeElement.dataset.vaca}|${document.activeElement.dataset.col}` : null;

  const vacas = h.vacas();
  const leite = await h.leite();
  const doDia = new Map(leite.filter((x) => x.d === data.value).map((x) => [x.a, x]));
  const colunas = colunasDoModo($("loteLeiteModo").value);
  if (!vacas.length) {
    $("loteLeiteTabela").innerHTML = `<p class="animal-cat">Nenhuma vaca em lactação na cópia do aparelho.</p>`;
    $("btnLeiteLote").hidden = true;
    return;
  }
  $("btnLeiteLote").hidden = false;
  const celula = (vaca, c) => {
    const dia = doDia.get(vaca.animal_id);
    const ja = c == null ? dia?.total : dia?.[`o${c}`];
    if (ja != null) return `<td class="num"><span class="lote-ja" title="Já lançado${dia.pendente ? ", esperando subir" : ""}">${dia.pendente ? "⏳" : "✓"} ${h.numBr(ja)}</span></td>`;
    const chave = `${vaca.animal_id}|${c ?? "t"}`;
    return `<td class="num"><input class="lote-celula" data-vaca="${vaca.animal_id}" data-col="${c ?? "t"}" inputmode="decimal"
      autocomplete="off" aria-label="${escapar(h.rotulo(vaca))}, ${nomeColuna(c)}" value="${escapar(valores[chave] ?? "")}"></td>`;
  };
  $("loteLeiteTabela").innerHTML = `<table class="tabela-dre lote-leite">
    <thead><tr><th>Vaca</th>${colunas.map((c) => `<th class="num">${c == null ? "Litros" : `${c}ª`}</th>`).join("")}
      <th class="num">Total</th><th class="num">Média 30 d</th></tr></thead>
    <tbody>${vacas.map((v) => {
      const m = media30(leite, v.animal_id, data.value);
      const car = h.carencias().get(v.animal_id)?.leite;
      return `<tr data-linha="${v.animal_id}"><td>${escapar(h.rotulo(v))}${car ? ` <span class="animal-cat" title="Leite em carência até ${h.dataBr(car)}">💊</span>` : ""}</td>
        ${colunas.map((c) => celula(v, c)).join("")}
        <td class="num" data-total="${v.animal_id}"></td><td class="num">${m == null ? "" : h.numBr(m)}</td></tr>`;
    }).join("")}</tbody></table>`;
  somar();
  if (foco) $("loteLeiteTabela").querySelector(`input[data-vaca="${foco.split("|")[0]}"][data-col="${foco.split("|")[1]}"]`)?.focus();
}

// total de cada vaca (o já lançado + o digitado) e o total da planilha
function somar() {
  let total = 0;
  let digitadas = 0;
  let ruins = 0;
  for (const linha of $("loteLeiteTabela").querySelectorAll("tr[data-linha]")) {
    let soma = 0;
    for (const td of linha.querySelectorAll("td.num")) {
      const ja = td.querySelector(".lote-ja");
      const inp = td.querySelector("input");
      if (ja) soma += Number(ja.textContent.replace(/[^\d,]/g, "").replace(",", ".")) || 0;
      if (inp) {
        const l = lerLitros(inp.value);
        const ruim = Number.isNaN(l) || (l != null && (l < 0 || l > LIMITE_LITROS));
        inp.classList.toggle("lote-ruim", ruim);
        inp.classList.toggle("lote-alto", !ruim && l != null && inp.dataset.col !== "t" && l > AVISO_ORDENHA);
        if (ruim) ruins++;
        else if (l != null) {
          soma += l;
          digitadas++;
        }
      }
    }
    linha.querySelector("[data-total]").textContent = soma ? h.numBr(soma) : "";
    total += soma;
  }
  $("loteLeiteSoma").textContent = `${digitadas} valor(es) digitado(s) para lançar · total do dia na planilha: ${h.numBr(total)} L`
    + (ruins ? ` · ❌ ${ruins} valor(es) fora de 0 a ${LIMITE_LITROS}` : "");
  $("btnLeiteLote").textContent = digitadas ? `Lançar ${digitadas} valor(es)` : "Lançar";
}

// Enter = mesma coluna, vaca de baixo (no fim, a próxima coluna; depois, o botão)
function proximaCelula(atual) {
  const todas = [...$("loteLeiteTabela").querySelectorAll("input[data-vaca]")];
  const col = atual.dataset.col;
  const daColuna = todas.filter((i) => i.dataset.col === col);
  const seguinte = daColuna[daColuna.indexOf(atual) + 1];
  if (seguinte) return seguinte;
  const ordemCols = [...new Set(todas.map((i) => i.dataset.col))];
  const proxCol = ordemCols[ordemCols.indexOf(col) + 1];
  return proxCol ? todas.find((i) => i.dataset.col === proxCol) : $("btnLeiteLote");
}

export function ligarPlanilhaLeite(ajudantes) {
  h = ajudantes;
  const tabela = $("loteLeiteTabela");
  tabela.addEventListener("input", (e) => {
    if (!e.target.dataset.vaca) return;
    somar();
    guardarRascunho();
  });
  tabela.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.dataset.vaca) return;
    e.preventDefault();
    proximaCelula(e.target)?.focus();
  });
  $("loteLeiteData").addEventListener("change", () => desenharPlanilhaLeite());
  $("loteLeiteModo").addEventListener("change", () => {
    try {
      localStorage.setItem(CHAVE_MODO, $("loteLeiteModo").value);
    } catch {
      // sem armazenamento
    }
    desenharPlanilhaLeite();
  });

  $("btnLeiteLote").addEventListener("click", umDeCadaVez(async () => {
    const erro = $("erroLeiteLote");
    const ok = $("okLeiteLote");
    erro.hidden = true;
    ok.hidden = true;
    const data = $("loteLeiteData").value;
    const modo = $("loteLeiteModo").value;
    if (!data || data > h.hoje()) {
      erro.textContent = "Escolha a data (não pode ser no futuro).";
      erro.hidden = false;
      return;
    }
    const valores = new Map([...tabela.querySelectorAll("input[data-vaca]")].map((i) => [`${i.dataset.vaca}|${i.dataset.col}`, i.value]));
    const leite = await h.leite();
    const existentes = new Map(leite.filter((x) => x.d === data).map((x) => [x.a, x]));
    const vacas = h.vacas().map((v) => ({ id: v.animal_id, nome: h.rotulo(v) }));
    const { lotes, erros, avisos } = montarLotes({ modo, vacas, valores, existentes });
    if (erros.length) {
      erro.innerHTML = erros.map((x) => escapar(x.msg)).join("<br>");
      erro.hidden = false;
      return;
    }
    if (!lotes.length) {
      erro.textContent = "Digite os litros de pelo menos uma vaca.";
      erro.hidden = false;
      return;
    }
    const qtd = lotes.reduce((s, l) => s + l.pesagens.length, 0);
    const litros = lotes.reduce((s, l) => s + l.pesagens.reduce((t, p) => t + p.litros, 0), 0);
    const texto = `Lançar ${qtd} valor(es), ${h.numBr(litros)} L, em ${h.dataBr(data)}?`
      + (avisos.length ? `\n\n⚠️ ${avisos.join("\n⚠️ ")}` : "");
    if (!confirm(texto)) return;
    for (const l of lotes) {
      const soma = l.pesagens.reduce((t, p) => t + p.litros, 0);
      await lancar(h.fazenda(), "rebanho", { tipo: "pesagem_leite", data, ordenha: l.ordenha, pesagens: l.pesagens },
        `🥛 Planilha: ${l.pesagens.length} vaca(s), ${h.numBr(soma)} L (${nomeColuna(l.ordenha).toLowerCase()}) em ${h.dataBr(data)}`);
    }
    apagarRascunho();
    await desenharPlanilhaLeite(); // na hora: os valores lançados aparecem travados (⏳)
    ok.textContent = navigator.onLine ? "Na fila: enviando... O resultado aparece no 🔄 Sincronização."
      : "📴 Guardado no aparelho: sobe quando a internet voltar.";
    ok.hidden = false;
    await h.depoisDeLancar();
    await desenharPlanilhaLeite();
  }));
}
