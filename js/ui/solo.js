// Minha Fazenda: adubação e análise de solo dos piquetes (etapa F4d4, scripts 67, 68 e 70).
// - Resumo por piquete: N/P₂O₅/K₂O dos últimos 12 meses, última calagem e última análise.
// - Lançar adubação (produto da lista ou NOVO, um ou vários piquetes, kg/ha) com a prévia dos
//   nutrientes, do total em kg e dos mesmos alertas do banco.
// - Lançar análise de solo (uma amostra para um ou vários piquetes).
// - Histórico com Anular (a aplicação/amostra inteira) e a lista de produtos (corrigir).
// Tudo entra na fila e sobe pelo executar_app: funciona sem internet.
// Quem chama: pastos.js (ligarSolo uma vez; desenharSolo a cada redesenho).
import { $, escapar, numero } from "./comum.js";
import { lancar } from "../fazenda/sincronizar.js";
import { umDeCadaVez } from "../fazenda/trava.js";

const TIPO = { adubo: "Adubo", calcario: "Calcário", gesso: "Gesso", organico: "Orgânico", outro: "Outro" };
// mesmos números do banco (script 67)
const N_MAXIMO = 60; // kg/ha de N numa aplicação
const MESES_ANALISE = 12; // validade da análise para calcário/gesso
const V_MINIMO = 50; // V% mínimo para pasto

let ctx = null; // { fazenda(), depois(idOk) }
let copia = null;
let pendentes = [];

const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const n = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const menosMeses = (iso, meses) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setMonth(d.getMonth() - meses);
  return d.toISOString().slice(0, 10);
};
const piquete = (id) => copia?.piquetes.find((p) => p.id === id);
const insumo = (id) => copia?.insumos.find((i) => i.id === id);
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const garantia = (i) => (i.tipo === "calcario" || i.tipo === "gesso")
  ? (i.prnt_pct != null ? `PRNT ${n(i.prnt_pct, 0)}%` : "")
  : `${n(i.n_pct, 1)}-${n(i.p2o5_pct, 1)}-${n(i.k2o_pct, 1)}`;

export function ligarSolo(opcoes) {
  ctx = opcoes;
}

export function desenharSolo(dados, naFila) {
  copia = dados;
  pendentes = naFila.filter((i) => ["insumo_salvar", "adubacao", "analise_solo", "solo_anular"].includes(i.operacao));
  $("fazendaSolo").hidden = !copia;
  if (!copia) return;
  const pode = !!copia.pode_lancar && copia.piquetes.length > 0;
  $("btnNovaAdubacao").hidden = !pode || !$("formAdubacao").hidden;
  $("btnNovaAnalise").hidden = !pode || !$("formAnalise").hidden;
  desenharResumo();
  desenharHistorico();
  desenharProdutos();
}

export function esconderSolo() {
  $("fazendaSolo").hidden = true;
}

// ---------- resumo por piquete ----------

function desenharResumo() {
  const caixa = $("soloResumo");
  if (!copia.piquetes.length) {
    caixa.innerHTML = `<p class="animal-cat">Cadastre os piquetes primeiro (cartão 🌱 Pastos).</p>`;
    return;
  }
  caixa.innerHTML = copia.piquetes.map((p) => {
    const a = copia.adubacao.find((x) => x.piquete_id === p.id) || {};
    const nutr = Number(a.n_kg_ha_12m) || Number(a.p2o5_kg_ha_12m) || Number(a.k2o_kg_ha_12m)
      ? `N ${n(a.n_kg_ha_12m, 0)} · P₂O₅ ${n(a.p2o5_kg_ha_12m, 0)} · K₂O ${n(a.k2o_kg_ha_12m, 0)} kg/ha em 12 meses`
      : "sem adubação em 12 meses";
    const ultima = a.ultima_adubacao_em ? ` · última ${dataBr(a.ultima_adubacao_em)} (${escapar(a.ultimo_produto)})` : "";
    const calagem = a.ultima_calagem_em ? `🪨 Calagem em ${dataBr(a.ultima_calagem_em)}` : "🪨 Sem calagem registrada";
    let analise;
    if (!a.ultima_analise_em) {
      analise = `<p class="animal-alerta">🧪 Sem análise de solo: faça uma antes de calcário e adubo.</p>`;
    } else {
      const res = [a.ph_cacl2 != null ? `pH ${n(a.ph_cacl2, 1)}` : "", a.v_pct != null ? `V ${n(a.v_pct, 0)}%` : "",
        a.p_mg_dm3 != null ? `P ${n(a.p_mg_dm3, 1)}` : "", a.k_mg_dm3 != null ? `K ${n(a.k_mg_dm3, 0)}` : ""].filter(Boolean).join(" · ");
      const baixo = (a.v_pct != null && Number(a.v_pct) < V_MINIMO) || (a.ph_cacl2 != null && Number(a.ph_cacl2) < 5);
      analise = `<p class="${a.analise_vencida || baixo ? "animal-alerta" : "animal-cat"}">🧪 Análise de ${dataBr(a.ultima_analise_em)}: ${res}` +
        `${a.analise_vencida ? ` · ⚠️ mais de ${MESES_ANALISE} meses, faça outra` : ""}${baixo ? " · ⚠️ solo ácido: calagem recomendada" : ""}</p>`;
    }
    return `<div class="animal"><strong>${escapar(p.nome)}</strong> <span class="animal-cat">${n(p.area_ha, 2)} ha</span>
        <p class="animal-cat">🌿 ${nutr}${ultima}</p><p class="animal-cat">${calagem}</p>${analise}</div>`;
  }).join("");
  const espera = pendentes.filter((i) => i.operacao !== "solo_anular");
  if (espera.length) caixa.innerHTML += `<p class="animal-cat">⏳ Esperando subir: ${espera.map((i) => escapar(i.resumo)).join("; ")}. Os números mudam depois da sincronização.</p>`;
}

// ---------- histórico (uma linha por aplicação/amostra) ----------

function agrupar(lista) {
  const grupos = new Map();
  for (const x of lista) (grupos.get(x.lote) || grupos.set(x.lote, []).get(x.lote)).push(x);
  return [...grupos.values()];
}

function desenharHistorico() {
  const pode = copia.pode_lancar;
  const anulando = new Set(pendentes.filter((i) => i.operacao === "solo_anular").map((i) => `${i.dados.tabela}:${i.dados.id}`));
  const linhas = [];
  for (const g of agrupar(copia.adubacoes || [])) {
    const x = g[0];
    const nomes = g.map((a) => escapar(piquete(a.piquete_id)?.nome || `nº ${a.piquete_id}`)).join(", ");
    const total = g.reduce((s, a) => s + Number(a.total_kg), 0);
    const nutr = [Number(x.n_kg_ha) ? `N ${n(x.n_kg_ha, 1)}` : "", Number(x.p2o5_kg_ha) ? `P₂O₅ ${n(x.p2o5_kg_ha, 1)}` : "",
      Number(x.k2o_kg_ha) ? `K₂O ${n(x.k2o_kg_ha, 1)}` : ""].filter(Boolean).join(" · ");
    const alertas = [...new Set(g.flatMap((a) => a.alertas || []))].map((t) => `<p class="animal-alerta">⚠️ ${escapar(t)}</p>`).join("");
    const naFila = g.some((a) => anulando.has(`adubacoes:${a.id}`));
    linhas.push({ data: x.data_aplicacao, html: `<div class="animal"><p><b>🌿 ${dataBr(x.data_aplicacao)} · ${escapar(x.produto)}</b> ${n(x.kg_ha, 0)} kg/ha</p>
      <p class="animal-cat">${nomes} · total ${n(total, 0)} kg${nutr ? ` · ${nutr} kg/ha` : ""}</p>${alertas}
      ${naFila ? `<p class="animal-cat">⏳ anulação esperando subir</p>` : pode ? `<button type="button" class="link" data-solo-anular="adubacoes:${x.id}">Anular</button>` : ""}</div>` });
  }
  for (const g of agrupar(copia.analises || [])) {
    const x = g[0];
    const nomes = g.map((a) => escapar(piquete(a.piquete_id)?.nome || `nº ${a.piquete_id}`)).join(", ");
    const res = [x.ph_cacl2 != null ? `pH CaCl₂ ${n(x.ph_cacl2, 1)}` : "", x.ph_agua != null ? `pH água ${n(x.ph_agua, 1)}` : "",
      x.v_pct != null ? `V ${n(x.v_pct, 0)}%` : "", x.p_mg_dm3 != null ? `P ${n(x.p_mg_dm3, 1)}` : "", x.k_mg_dm3 != null ? `K ${n(x.k_mg_dm3, 0)}` : "",
      x.mo_g_dm3 != null ? `MO ${n(x.mo_g_dm3, 0)}` : "", x.ctc_cmolc_dm3 != null ? `CTC ${n(x.ctc_cmolc_dm3, 1)}` : ""].filter(Boolean).join(" · ");
    const alertas = (x.alertas || []).map((t) => `<p class="animal-alerta">⚠️ ${escapar(t)}</p>`).join("");
    const naFila = g.some((a) => anulando.has(`analises_solo:${a.id}`));
    linhas.push({ data: x.data_coleta, html: `<div class="animal"><p><b>🧪 ${dataBr(x.data_coleta)} · análise ${escapar(x.profundidade)} cm</b>${x.laboratorio ? ` <span class="animal-cat">${escapar(x.laboratorio)}</span>` : ""}</p>
      <p class="animal-cat">${nomes} · ${res}</p>${alertas}
      ${naFila ? `<p class="animal-cat">⏳ anulação esperando subir</p>` : pode ? `<button type="button" class="link" data-solo-anular="analises_solo:${x.id}">Anular</button>` : ""}</div>` });
  }
  linhas.sort((a, b) => b.data.localeCompare(a.data));
  $("soloHistorico").hidden = !linhas.length;
  $("soloHistoricoLista").innerHTML = `<div class="solo-hist">${linhas.map((l) => l.html).join("")}</div>`;
}

$("soloHistoricoLista").addEventListener("click", umDeCadaVez(async (e) => {
  const alvo = e.target.dataset?.soloAnular;
  if (!alvo) return;
  const [tabela, id] = alvo.split(":");
  const lista = tabela === "adubacoes" ? copia.adubacoes : copia.analises;
  const x = lista.find((a) => a.id === Number(id));
  const quantos = lista.filter((a) => a.lote === x.lote).length;
  const oque = tabela === "adubacoes" ? `a aplicação de ${x.produto} em ${dataBr(x.data_aplicacao)}` : `a análise de ${dataBr(x.data_coleta)}`;
  const motivo = prompt(`Anular ${oque}${quantos > 1 ? ` (nos ${quantos} piquetes)` : ""}? O registro fica guardado como anulado.\n\nMotivo:`);
  if (motivo == null) return;
  if (!motivo.trim()) {
    alert("Diga o motivo.");
    return;
  }
  await lancar(ctx.fazenda(), "solo_anular", { tabela, id: Number(id), motivo: motivo.trim() },
    `↩️ Anular ${tabela === "adubacoes" ? `adubação ${x.produto}` : "análise de solo"} de ${dataBr(x.data_aplicacao || x.data_coleta)}`);
  await ctx.depois("okSolo");
}));

// ---------- produtos ----------

function desenharProdutos() {
  const lista = copia.insumos || [];
  $("soloProdutos").hidden = !lista.length;
  const pode = copia.pode_lancar;
  const corrigindo = new Set(pendentes.filter((i) => i.operacao === "insumo_salvar" && i.dados.id).map((i) => i.dados.id));
  $("soloProdutosLista").innerHTML = `<div class="solo-hist">${lista.map((i) => `<div class="animal"><p><b>${escapar(i.nome)}</b>
      <span class="animal-cat">${TIPO[i.tipo] || i.tipo}${garantia(i) ? ` · ${garantia(i)}` : ""}</span></p>
      ${corrigindo.has(i.id) ? `<p class="animal-cat">⏳ correção esperando subir</p>`
        : pode ? `<button type="button" class="link" data-solo-produto="${i.id}">Corrigir</button>` : ""}</div>`).join("")}</div>`;
}

$("soloProdutosLista").addEventListener("click", (e) => {
  const id = e.target.dataset?.soloProduto;
  if (id) abrirAdubacao(Number(id));
});

// ---------- marcar piquetes ----------

function caixasPiquetes(idCaixa, marcados = []) {
  $(idCaixa).innerHTML = copia.piquetes.map((p) => `<label class="marcar"><input type="checkbox" name="piquete" value="${p.id}"${marcados.includes(p.id) ? " checked" : ""}>
      ${escapar(p.nome)} <span class="animal-cat">${n(p.area_ha, 2)} ha${p.modulo ? ` · ${escapar(p.modulo)}` : ""}</span></label>`).join("");
}
const marcadosEm = (form) => [...form.querySelectorAll("input[name=piquete]:checked")].map((c) => Number(c.value));

for (const id of ["formAdubacao", "formAnalise"]) {
  $(id).addEventListener("click", (e) => {
    const acao = e.target.dataset?.soloMarcar;
    if (!acao) return;
    for (const c of $(id).querySelectorAll("input[name=piquete]")) c.checked = acao === "todos";
    $(id).dispatchEvent(new Event("input"));
  });
}

// ---------- adubação ----------

const formAdubacao = $("formAdubacao");
// produtos novos que ainda estão na fila (só dá para usar de novo depois de subir)
const novosNaFila = () => pendentes.flatMap((i) => i.operacao === "adubacao" && i.dados.produto_novo ? [i.dados.produto_novo.nome]
  : i.operacao === "insumo_salvar" && !i.dados.id ? [i.dados.nome] : []);

// produtoId = corrigir só o produto (sem lançar adubação)
function abrirAdubacao(produtoId = null) {
  $("formAnalise").hidden = true;
  formAdubacao.reset();
  const f = formAdubacao.elements;
  f.insumo.innerHTML = (copia.insumos || []).map((i) => `<option value="${i.id}">${escapar(i.nome)} (${garantia(i) || TIPO[i.tipo]})</option>`).join("") +
    `<option value="__novo">➕ Produto novo...</option>`;
  f.insumo.value = copia.insumos?.length ? String(copia.insumos[0].id) : "__novo";
  f.insumo_id.value = "";
  const so = produtoId != null;
  formAdubacao.dataset.soProduto = so ? "1" : "";
  formAdubacao.querySelector("strong").textContent = so ? "✏️ Corrigir o produto" : "➕ Lançar adubação";
  if (so) {
    const i = insumo(produtoId);
    f.insumo.value = "__novo";
    f.insumo_id.value = i.id;
    f.nome.value = i.nome;
    f.tipo.value = i.tipo;
    for (const c of ["n_pct", "p2o5_pct", "k2o_pct", "prnt_pct"]) f[c].value = i[c] == null || (Number(i[c]) === 0 && c !== "prnt_pct") ? "" : String(i[c]).replace(".", ",");
  }
  f.insumo.closest("label").hidden = so;
  for (const el of formAdubacao.querySelectorAll(".campo")) {
    if (el.closest("#adubacaoProdutoNovo") || el === f.insumo.closest("label")) continue;
    el.hidden = so;
  }
  caixasPiquetes("adubacaoPiquetes");
  f.data.value = hojeIso();
  f.data.max = hojeIso();
  formAdubacao.querySelector("[type=submit]").textContent = so ? "Salvar produto" : "Salvar adubação";
  $("erroAdubacao").hidden = true;
  mostrarProdutoNovo();
  desenharPreviaAdubacao();
  formAdubacao.hidden = false;
  $("btnNovaAdubacao").hidden = true;
  $("btnNovaAnalise").hidden = !copia.pode_lancar;
  formAdubacao.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharAdubacao() {
  formAdubacao.hidden = true;
  $("btnNovaAdubacao").hidden = !copia?.pode_lancar;
}

function mostrarProdutoNovo() {
  const f = formAdubacao.elements;
  $("adubacaoProdutoNovo").hidden = f.insumo.value !== "__novo";
  const corretivo = f.tipo.value === "calcario" || f.tipo.value === "gesso";
  $("adubacaoGarantia").hidden = corretivo;
  $("adubacaoPrnt").hidden = !corretivo;
}

// o produto como vai ficar (da lista ou o novo digitado)
function produtoEscolhido() {
  const f = formAdubacao.elements;
  if (f.insumo.value !== "__novo") return insumo(Number(f.insumo.value));
  const num = (c) => numero(f[c].value);
  return { nome: f.nome.value.trim(), tipo: f.tipo.value, n_pct: num("n_pct") ?? 0, p2o5_pct: num("p2o5_pct") ?? 0,
    k2o_pct: num("k2o_pct") ?? 0, prnt_pct: num("prnt_pct") };
}

function desenharPreviaAdubacao() {
  if (formAdubacao.dataset.soProduto) {
    $("adubacaoPrevia").innerHTML = "";
    return;
  }
  const f = formAdubacao.elements;
  const prod = produtoEscolhido();
  const kg = numero(f.kg_ha.value);
  const ids = marcadosEm(formAdubacao);
  const linhas = [];
  const aviso = (t) => linhas.push(`<p class="animal-alerta">⚠️ ${t}</p>`);
  const info = (t) => linhas.push(`<p class="animal-cat">${t}</p>`);
  const area = ids.reduce((s, id) => s + Number(piquete(id)?.area_ha || 0), 0);
  if (prod && kg != null && !Number.isNaN(kg) && kg > 0) {
    const N = (kg * Number(prod.n_pct || 0)) / 100;
    const P = (kg * Number(prod.p2o5_pct || 0)) / 100;
    const K = (kg * Number(prod.k2o_pct || 0)) / 100;
    if (N || P || K) info(`Nutrientes: <b>N ${n(N, 1)} · P₂O₅ ${n(P, 1)} · K₂O ${n(K, 1)} kg/ha</b>`);
    if (ids.length) info(`Total: <b>${n(kg * area, 0)} kg</b> para ${n(area, 2)} ha${kg * area >= 50 ? ` (≈ ${n(Math.ceil((kg * area) / 50), 0)} sacos de 50 kg)` : ""}`);
    if (N > N_MAXIMO) aviso(`${n(N, 1)} kg/ha de N numa aplicação só: acima de ${N_MAXIMO}, melhor parcelar (perde mais N).`);
    if (prod.tipo === "adubo" && kg > 1000) aviso(`Dose de ${n(kg, 0)} kg/ha de adubo: confira se não é o total (kg) em vez de kg/ha.`);
    if (prod.tipo === "calcario" && kg > 5000) aviso(`Dose de ${n(kg / 1000, 1)} t/ha de calcário: confira (acima de 5 t/ha).`);
  }
  if (prod && /ur[eé]ia/i.test(prod.nome || "")) aviso("Ureia: aplique com o solo úmido ou logo antes de chuva/irrigação; no seco perde N para o ar.");
  if (prod && (prod.tipo === "calcario" || prod.tipo === "gesso") && f.data.value) {
    const desde = menosMeses(f.data.value, MESES_ANALISE);
    const analiseNaFila = new Set(pendentes.filter((i) => i.operacao === "analise_solo").flatMap((i) => i.dados.piquetes));
    const sem = ids.filter((id) => !analiseNaFila.has(id) &&
      !(copia.analises || []).some((a) => a.piquete_id === id && a.data_coleta >= desde && a.data_coleta <= f.data.value));
    if (sem.length) aviso(`${sem.map((id) => escapar(piquete(id).nome)).join(", ")}: ${prod.tipo === "calcario" ? "calcário" : "gesso"} sem análise de solo nos últimos ${MESES_ANALISE} meses.`);
  }
  $("adubacaoPrevia").innerHTML = linhas.join("");
}

$("btnNovaAdubacao").addEventListener("click", () => abrirAdubacao());
$("btnCancelarAdubacao").addEventListener("click", fecharAdubacao);
formAdubacao.addEventListener("change", (e) => {
  if (e.target.name === "insumo" || e.target.name === "tipo") mostrarProdutoNovo();
  desenharPreviaAdubacao();
});
formAdubacao.addEventListener("input", desenharPreviaAdubacao);

formAdubacao.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formAdubacao.elements;
  const so = !!formAdubacao.dataset.soProduto;
  const novo = f.insumo.value === "__novo";
  const prod = produtoEscolhido();
  const kg = numero(f.kg_ha.value);
  const ids = marcadosEm(formAdubacao);
  const pct = ["n_pct", "p2o5_pct", "k2o_pct", "prnt_pct"].map((c) => numero(f[c].value));
  const idProduto = f.insumo_id.value ? Number(f.insumo_id.value) : null;
  let problema = "";
  if (novo) {
    const nome = semAcento(prod.nome);
    if (!nome) problema = "Dê o nome do produto (ex.: Ureia, 20-05-20, Calcário dolomítico).";
    else if ((copia.insumos || []).some((i) => i.id !== idProduto && semAcento(i.nome) === nome)) problema = `Já existe o produto "${prod.nome}": escolha ele na lista.`;
    else if (novosNaFila().some((x) => semAcento(x) === nome)) problema = `O produto "${prod.nome}" ainda está esperando subir: sincronize antes de usar de novo.`;
    else if (pct.some((v) => v != null && (Number.isNaN(v) || v < 0 || v > 100))) problema = "Garantia e PRNT em %, de 0 a 100.";
    else if (prod.n_pct + prod.p2o5_pct + prod.k2o_pct > 100) problema = "N + P₂O₅ + K₂O passa de 100%: confira a garantia.";
    else if (prod.tipo === "adubo" && !(prod.n_pct || prod.p2o5_pct || prod.k2o_pct)) problema = "Adubo sem N, P₂O₅ nem K₂O: informe a garantia (ex.: 20-05-20).";
  }
  if (!problema && !so) {
    if (!ids.length) problema = "Marque pelo menos um piquete.";
    else if (!f.data.value) problema = "Informe a data.";
    else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";
    else if (kg == null) problema = "Informe a dose em kg/ha do produto.";
    else if (Number.isNaN(kg) || kg <= 0 || kg > 20000) problema = "Dose: kg do produto por hectare (ex.: 200).";
  }
  if (problema) {
    $("erroAdubacao").textContent = problema;
    $("erroAdubacao").hidden = false;
    return;
  }
  const corretivo = prod.tipo === "calcario" || prod.tipo === "gesso";
  const dadosProduto = { nome: prod.nome, tipo: prod.tipo, n_pct: corretivo ? 0 : prod.n_pct, p2o5_pct: corretivo ? 0 : prod.p2o5_pct,
    k2o_pct: corretivo ? 0 : prod.k2o_pct, prnt_pct: corretivo ? prod.prnt_pct : null };
  const faz = ctx.fazenda();
  if (so) {
    await lancar(faz, "insumo_salvar", { id: idProduto, ...dadosProduto }, `✏️ Corrigir o produto ${prod.nome}`);
  } else {
    const nomes = ids.length === 1 ? piquete(ids[0]).nome : `${ids.length} piquetes`;
    await lancar(faz, "adubacao", {
      ...(novo ? { produto_novo: dadosProduto } : { insumo_id: prod.id }),
      piquetes: ids, data: f.data.value, kg_ha: kg, observacoes: f.observacoes.value.trim() || null,
    }, `🌿 ${prod.nome} ${n(kg, 0)} kg/ha no ${nomes} em ${dataBr(f.data.value)}`);
  }
  fecharAdubacao();
  await ctx.depois("okSolo");
}));

// ---------- análise de solo ----------

const formAnalise = $("formAnalise");
const CAMPOS_ANALISE = ["ph_cacl2", "ph_agua", "v_pct", "p_mg_dm3", "k_mg_dm3", "mo_g_dm3", "ctc_cmolc_dm3"];
const FAIXA = { ph_cacl2: [3, 9], ph_agua: [3, 9], v_pct: [0, 100], p_mg_dm3: [0, 500], k_mg_dm3: [0, 2000], mo_g_dm3: [0, 300], ctc_cmolc_dm3: [0, 100] };

function abrirAnalise() {
  fecharAdubacao();
  formAnalise.reset();
  caixasPiquetes("analisePiquetes");
  formAnalise.elements.data.max = hojeIso();
  $("erroAnalise").hidden = true;
  $("analisePrevia").innerHTML = "";
  formAnalise.hidden = false;
  $("btnNovaAnalise").hidden = true;
  formAnalise.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharAnalise() {
  formAnalise.hidden = true;
  $("btnNovaAnalise").hidden = !copia?.pode_lancar;
}

$("btnNovaAnalise").addEventListener("click", abrirAnalise);
$("btnCancelarAnalise").addEventListener("click", fecharAnalise);
formAnalise.addEventListener("input", () => {
  const f = formAnalise.elements;
  const v = numero(f.v_pct.value);
  const ph = numero(f.ph_cacl2.value);
  const linhas = [];
  if (v != null && !Number.isNaN(v) && v < V_MINIMO) {
    linhas.push(`<p class="animal-alerta">⚠️ V% de ${n(v, 0)}: abaixo de ${V_MINIMO}, calagem recomendada (pastos intensivos de capins exigentes pedem V% de 60 a 70).</p>`);
  } else if (ph != null && !Number.isNaN(ph) && ph < 5) {
    linhas.push(`<p class="animal-alerta">⚠️ pH (CaCl₂) de ${n(ph, 1)}: solo ácido, calagem recomendada.</p>`);
  }
  $("analisePrevia").innerHTML = linhas.join("");
});

formAnalise.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formAnalise.elements;
  const ids = marcadosEm(formAnalise);
  const valores = Object.fromEntries(CAMPOS_ANALISE.map((c) => [c, numero(f[c].value)]));
  const fora = CAMPOS_ANALISE.find((c) => valores[c] != null && (Number.isNaN(valores[c]) || valores[c] < FAIXA[c][0] || valores[c] > FAIXA[c][1]));
  let problema = "";
  if (!ids.length) problema = "Marque pelo menos um piquete.";
  else if (!f.data.value) problema = "Informe a data da coleta.";
  else if (f.data.value > hojeIso()) problema = "A data da coleta não pode ser no futuro.";
  else if (fora) problema = `Confira o valor de ${f[fora].closest("label").querySelector("span").textContent} (de ${FAIXA[fora][0]} a ${FAIXA[fora][1]}).`;
  else if (["ph_cacl2", "v_pct", "p_mg_dm3", "k_mg_dm3"].every((c) => valores[c] == null)) problema = "Informe pelo menos um resultado: pH, V%, P ou K.";
  if (problema) {
    $("erroAnalise").textContent = problema;
    $("erroAnalise").hidden = false;
    return;
  }
  const nomes = ids.length === 1 ? piquete(ids[0]).nome : `${ids.length} piquetes`;
  await lancar(ctx.fazenda(), "analise_solo", {
    piquetes: ids, data: f.data.value, profundidade: f.profundidade.value, ...valores,
    laboratorio: f.laboratorio.value.trim() || null, observacoes: f.observacoes.value.trim() || null,
  }, `🧪 Análise de solo de ${dataBr(f.data.value)} (${nomes})`);
  fecharAnalise();
  await ctx.depois("okSolo");
}));
