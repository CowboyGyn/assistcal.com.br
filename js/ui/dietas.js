// Minha Fazenda: dietas (script 83).
// D1: 🌾 Alimentos da fazenda — a lista da fazenda (da tabela NASEM ou com análise
// própria), corrigir, inativar e o preço por kg de matéria natural com "vale desde".
// Quem vê o cartão: quem registra dietas (dono, gerente, técnico zootécnico, admin) e quem vê custo
// (+ técnico financeiro). O funcionário NÃO vê este cartão (ele vê só os kg da dieta, na D3).
// D2: 🥗 Nova dieta — escolhe o lote (peso, leite, DEL e primíparas vêm do rebanho), formula (a conta
// da calculadora, js/calc/formulacao.js) ou informa a dieta que já usa (o app confere) e salva.
// D3: 📋 Dietas em uso — quanto dar de cada alimento (kg por animal e do lote HOJE), para todos;
// custo só para quem vê custo (o funcionário vê só os kg); dietas anteriores; anular a mais recente.
// Tudo entra na fila e sobe pelo executar_app: funciona sem internet.
// Quem chama: fazenda.js (ligarDietas uma vez; desenharDietas a cada redesenho).
import { $, escapar, numero } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { sessao } from "../fazenda/api.js";
import { ALIMENTOS_NASEM, TIPOS, LIMITES_PADRAO, KG_POR_LITRO, formular, avaliarDieta } from "../calc/formulacao.js";
import { calcularExigencia, REFERENCIAS } from "../calc/exigencia.js";

const OPERACOES = new Set(["alimento_salvar", "alimento_inativar", "alimento_preco", "dieta_salvar", "dieta_anular"]);
// campos da composição: nome na tela, faixa (mesmas do banco), casas
const CAMPOS = {
  ms_pct: { nome: "MS (% da MN)", min: 1, max: 100 },
  pb_pct: { nome: "PB", min: 0, max: 300 },
  ndt_pct: { nome: "NDT", min: 0, max: 200 },
  fdn_pct: { nome: "FDN", min: 0, max: 100 },
  ee_pct: { nome: "Extrato etéreo", min: 0, max: 100 },
  amido_pct: { nome: "Amido", min: 0, max: 100, opcional: true },
  ca_pct: { nome: "Cálcio", min: 0, max: 50 },
  p_pct: { nome: "Fósforo", min: 0, max: 30 },
  min_pct: { nome: "Inclusão mínima", min: 0, max: 100, opcional: true },
  max_pct: { nome: "Inclusão máxima", min: 0, max: 100, opcional: true },
};
// do jeito do app (js/calc/formulacao.js) para o jeito do banco
const DO_NASEM = { msPct: "ms_pct", pbPct: "pb_pct", ndtPct: "ndt_pct", fdnPct: "fdn_pct", eePct: "ee_pct",
  amidoPct: "amido_pct", caPct: "ca_pct", pPct: "p_pct", minPct: "min_pct", maxPct: "max_pct" };

let ctx = null; // { fazenda(), depoisDeLancar() }
let copia = null; // dietas_app
let copiaEm = null;
let pendentes = [];

const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const n = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const reais = (v, casas = 2) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas }));
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const alimento = (id) => copia?.alimentos.find((a) => a.id === id);
const paraCampo = (v) => (v == null ? "" : String(v).replace(".", ","));

export function ligarDietas(opcoes) {
  ctx = opcoes;
}

// Chamado pelo fazenda.js sempre que desenha a fazenda (cópias do aparelho).
export async function desenharDietas(dietas) {
  copia = dietas?.valor?.pode_ver ? dietas.valor : null;
  copiaEm = dietas?.em || null;
  const eu = sessao()?.usuario.id;
  const fazenda = ctx.fazenda();
  pendentes = (await lerFila().catch(() => [])).filter(
    (i) => i.usuario === eu && i.fazenda === fazenda && i.situacao === "pendente" && OPERACOES.has(i.operacao));
  desenharAlimentos();
  desenharNovaDieta();
  desenharDietasUso();
}

export function esconderDietas() {
  $("fazendaAlimentos").hidden = true;
  $("fazendaDieta").hidden = true;
  $("fazendaDietasUso").hidden = true;
}

async function depois(idOk) {
  const ok = $(idOk);
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await desenharDietas({ valor: copia, em: copiaEm });
  await ctx.depoisDeLancar();
  if (navigator.onLine) ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
}

// ---------- 🌾 Alimentos da fazenda ----------

function desenharAlimentos() {
  const cartao = $("fazendaAlimentos");
  cartao.hidden = !copia || !(copia.pode_registrar || copia.ve_custo);
  if (cartao.hidden) return;
  const pode = !!copia.pode_registrar;
  $("btnNovoAlimento").hidden = !pode || !$("formAlimento").hidden;
  const lista = copia.alimentos || [];
  const novos = pendentes.filter((i) => i.operacao === "alimento_salvar" && !i.dados.id);
  if (!lista.length && !novos.length) {
    $("alimentosLista").innerHTML = `<p class="animal-cat">Nenhum alimento ainda. ${pode ? "Comece pelos que a fazenda usa: silagem, milho, farelo de soja, núcleo..." : ""}</p>`;
  } else {
    const porTipo = Object.keys(TIPOS).map((t) => {
      const doTipo = lista.filter((a) => a.tipo === t);
      if (!doTipo.length) return "";
      return `<p class="animal-cat"><b>${TIPOS[t].nome}</b></p>${doTipo.map(linhaAlimento).join("")}`;
    }).join("");
    $("alimentosLista").innerHTML = porTipo + (novos.length
      ? `<p class="animal-cat">⏳ Esperando subir: ${novos.map((i) => escapar(i.dados.nome)).join(", ")}.</p>` : "");
  }
  $("alimentosCopia").textContent = copiaEm ? `Cópia de ${new Date(copiaEm).toLocaleString("pt-BR")}.` : "";
}

function linhaAlimento(a) {
  const pode = copia.pode_registrar;
  const daFila = pendentes.filter((i) => i.dados.id === a.id || i.dados.alimento_id === a.id);
  const comp = `MS ${n(a.ms_pct)}% · PB ${n(a.pb_pct)} · NDT ${n(a.ndt_pct)} · FDN ${n(a.fdn_pct)} · EE ${n(a.ee_pct)} · Ca ${n(a.ca_pct, 2)} · P ${n(a.p_pct, 2)} (% da MS)`;
  const limites = [a.min_pct != null ? `mín. ${n(a.min_pct)}%` : "", a.max_pct != null ? `máx. ${n(a.max_pct)}%` : ""].filter(Boolean).join(" · ");
  const origem = a.analise ? `🧪 ${escapar(a.analise)}` : a.base_nasem ? "📘 tabela NASEM" : "";
  let preco = "";
  if (copia.ve_custo) {
    preco = a.preco_kg_mn != null
      ? `<p class="animal-cat">💲 ${reais(a.preco_kg_mn, 2)}/kg de matéria natural desde ${dataBr(a.preco_desde)} · ${reais(a.preco_kg_mn / (a.ms_pct / 100), 2)}/kg de MS</p>`
      : `<p class="animal-alerta">💲 Sem preço: a dieta com ele fica sem custo.</p>`;
    const historico = (copia.precos || []).filter((p) => p.alimento_id === a.id);
    if (historico.length > 1) {
      preco += `<details class="pastos-mais"><summary>📜 Preços anteriores</summary><p class="animal-cat">${historico
        .map((p) => `${dataBr(p.vale_desde)}: ${reais(p.preco_kg_mn, 2)}`).join(" · ")}</p></details>`;
    }
  }
  const botoes = daFila.length
    ? `<p class="animal-cat">⏳ ${daFila.map((i) => escapar(i.resumo)).join("; ")}</p>`
    : pode ? `<div class="san-botoes"><button type="button" class="link" data-alimento-corrigir="${a.id}">Corrigir</button>` +
      `<button type="button" class="link" data-alimento-preco="${a.id}">💲 Preço</button>` +
      `<button type="button" class="link" data-alimento-inativar="${a.id}">Tirar da lista</button></div>` : "";
  return `<div class="animal"><p><b>${escapar(a.nome)}</b> ${origem ? `<span class="animal-cat">${origem}</span>` : ""}</p>
    <p class="animal-cat">${comp}${limites ? ` · ${limites}` : ""}</p>${preco}${botoes}</div>`;
}

$("alimentosLista").addEventListener("click", umDeCadaVez(async (e) => {
  const d = e.target.dataset || {};
  if (d.alimentoCorrigir) abrirAlimento(Number(d.alimentoCorrigir));
  else if (d.alimentoPreco) abrirPreco(Number(d.alimentoPreco));
  else if (d.alimentoInativar) {
    const a = alimento(Number(d.alimentoInativar));
    const motivo = prompt(`Tirar "${a.nome}" da lista? Ele continua nas dietas antigas.\n\nMotivo:`);
    if (motivo == null) return;
    if (!motivo.trim()) {
      alert("Diga o motivo.");
      return;
    }
    await lancar(ctx.fazenda(), "alimento_inativar", { id: a.id, motivo: motivo.trim() }, `🗑️ Tirar ${a.nome} da lista`);
    await depois("okAlimentos");
  }
}));

// ---------- formulário do alimento (novo ou corrigir) ----------

const formAlimento = $("formAlimento");

function abrirAlimento(id = null) {
  fecharPreco();
  formAlimento.reset();
  const f = formAlimento.elements;
  const usados = new Set((copia.alimentos || []).map((a) => a.base_nasem).filter(Boolean));
  f.base.innerHTML = `<option value="">— análise própria (digito os números) —</option>` +
    Object.keys(TIPOS).map((t) => `<optgroup label="${TIPOS[t].nome}">${ALIMENTOS_NASEM.filter((x) => x.tipo === t)
      .map((x) => `<option value="${x.id}"${usados.has(x.id) && id == null ? " disabled" : ""}>${escapar(x.nome)}${usados.has(x.id) ? " (já está na lista)" : ""}</option>`)
      .join("")}</optgroup>`).join("");
  f.id.value = id ?? "";
  const a = id != null ? alimento(id) : null;
  formAlimento.querySelector("strong").textContent = a ? `✏️ Corrigir ${a.nome}` : "➕ Novo alimento";
  if (a) {
    f.base.value = a.base_nasem || "";
    f.nome.value = a.nome;
    f.tipo.value = a.tipo;
    for (const c of Object.keys(CAMPOS)) f[c].value = paraCampo(a[c]);
    f.analise.value = a.analise || "";
  } else {
    f.base.value = "";
  }
  // preço: só no alimento novo (o de um alimento que já existe muda pelo 💲 Preço)
  $("alimentoPrecoNovo").hidden = !!a || !copia.ve_custo;
  f.preco_desde.value = hojeIso();
  f.preco_desde.max = hojeIso();
  $("erroAlimento").hidden = true;
  formAlimento.hidden = false;
  $("btnNovoAlimento").hidden = true;
  formAlimento.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharAlimento() {
  formAlimento.hidden = true;
  $("btnNovoAlimento").hidden = !copia?.pode_registrar;
}

// escolheu da tabela: preenche nome, tipo e composição (dá para trocar)
formAlimento.elements.base.addEventListener("change", () => {
  const f = formAlimento.elements;
  const x = ALIMENTOS_NASEM.find((y) => y.id === f.base.value);
  if (!x) return;
  f.nome.value = x.nome;
  f.tipo.value = x.tipo;
  for (const [deles, nosso] of Object.entries(DO_NASEM)) f[nosso].value = paraCampo(x[deles]);
  $("alimentoNota").textContent = x.nota || "";
});

$("btnNovoAlimento").addEventListener("click", () => abrirAlimento());
$("btnCancelarAlimento").addEventListener("click", fecharAlimento);

formAlimento.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formAlimento.elements;
  const id = f.id.value ? Number(f.id.value) : null;
  const nome = f.nome.value.trim();
  const valores = Object.fromEntries(Object.keys(CAMPOS).map((c) => [c, numero(f[c].value)]));
  const preco = numero(f.preco.value);
  const novosNaFila = pendentes.filter((i) => i.operacao === "alimento_salvar" && !i.dados.id).map((i) => semAcento(i.dados.nome));
  let problema = "";
  if (!nome) problema = "Dê o nome do alimento.";
  else if ((copia.alimentos || []).some((a) => a.id !== id && semAcento(a.nome) === semAcento(nome))) problema = `Já existe "${nome}" na lista.`;
  else if (id == null && novosNaFila.includes(semAcento(nome))) problema = `"${nome}" ainda está esperando subir: sincronize antes.`;
  else {
    for (const [c, def] of Object.entries(CAMPOS)) {
      const v = valores[c];
      if (v == null) {
        if (!def.opcional) {
          problema = `Informe ${def.nome}.`;
          break;
        }
      } else if (Number.isNaN(v) || v < def.min || v > def.max) {
        problema = `${def.nome}: de ${def.min} a ${def.max}.`;
        break;
      }
    }
  }
  if (!problema && valores.min_pct != null && valores.max_pct != null && valores.min_pct > valores.max_pct) {
    problema = "A inclusão mínima passa da máxima.";
  }
  if (!problema && id == null && preco != null && (Number.isNaN(preco) || preco <= 0 || preco > 1000)) {
    problema = "Preço: R$ por kg de matéria natural (ex.: 0,35 para silagem; 1,80 para ração).";
  }
  if (!problema && id == null && preco != null && (!f.preco_desde.value || f.preco_desde.value > hojeIso())) {
    problema = "A data do preço não pode ser no futuro.";
  }
  if (problema) {
    $("erroAlimento").textContent = problema;
    $("erroAlimento").hidden = false;
    return;
  }
  const dados = { id, nome, tipo: f.tipo.value, base_nasem: f.base.value || null, ...valores, analise: f.analise.value.trim() || null };
  if (id == null && preco != null) Object.assign(dados, { preco_kg_mn: preco, preco_desde: f.preco_desde.value });
  await lancar(ctx.fazenda(), "alimento_salvar", dados, id == null ? `🌾 Novo alimento: ${nome}` : `✏️ Corrigir ${nome}`);
  fecharAlimento();
  await depois("okAlimentos");
}));

// ---------- preço de um alimento que já existe ----------

const formPreco = $("formPrecoAlimento");

function abrirPreco(id) {
  fecharAlimento();
  const a = alimento(id);
  formPreco.reset();
  const f = formPreco.elements;
  f.alimento_id.value = id;
  formPreco.querySelector("strong").textContent = `💲 Preço de ${a.nome}`;
  f.preco.value = paraCampo(a.preco_kg_mn);
  f.vale_desde.value = hojeIso();
  f.vale_desde.max = hojeIso();
  $("precoAtual").textContent = a.preco_kg_mn != null
    ? `Hoje: ${reais(a.preco_kg_mn, 2)}/kg desde ${dataBr(a.preco_desde)}. Mesma data = corrige o preço daquele dia.` : "Ainda sem preço.";
  $("erroPrecoAlimento").hidden = true;
  formPreco.hidden = false;
  $("btnNovoAlimento").hidden = true;
  formPreco.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharPreco() {
  formPreco.hidden = true;
  $("btnNovoAlimento").hidden = !copia?.pode_registrar;
}

$("btnCancelarPreco").addEventListener("click", fecharPreco);

formPreco.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formPreco.elements;
  const a = alimento(Number(f.alimento_id.value));
  const preco = numero(f.preco.value);
  let problema = "";
  if (preco == null || Number.isNaN(preco) || preco <= 0 || preco > 1000) problema = "Preço: R$ por kg de matéria natural (ex.: 0,35).";
  else if (!f.vale_desde.value || f.vale_desde.value > hojeIso()) problema = "A data não pode ser no futuro.";
  if (problema) {
    $("erroPrecoAlimento").textContent = problema;
    $("erroPrecoAlimento").hidden = false;
    return;
  }
  await lancar(ctx.fazenda(), "alimento_preco", { alimento_id: a.id, preco_kg_mn: preco, vale_desde: f.vale_desde.value },
    `💲 ${a.nome}: ${reais(preco, 2)}/kg desde ${dataBr(f.vale_desde.value)}`);
  fecharPreco();
  await depois("okAlimentos");
}));

// ---------- 🥗 Nova dieta (D2) ----------

const formDieta = $("formDieta");
const CAMPOS_ANIMAL = ["pesoKg", "leiteKg", "gorduraPct", "proteinaLeitePct", "del", "ecc", "ganhoKg", "pesoAdultoKg",
  "variacaoPesoKg", "diasGestacao", "caminhadaKm", "cmsKg"];
const CAMPOS_LIMITES = ["fdnMinPct", "fdnForragemMinPct", "concentradoMaxPct", "eeMaxPct", "fdnMaxPctPv"];
// da exigência calculada, o que fica guardado na dieta (o resto se recalcula)
const GUARDAR_EXIGENCIA = ["nome", "pesoKg", "leiteKg", "gorduraPct", "proteinaLeitePct", "del", "ecc", "primipara", "diasGestacao",
  "ganhoKg", "pesoAdultoKg", "cmsKg", "cmsPrevistoKg", "ndtKg", "pbG", "caDietaG", "pDietaG"];
let calculo = null; // o último Calcular: { dados (para salvar), d (dieta avaliada), ... }

const lote = (id) => copia?.lotes.find((l) => l.lote_id === id);
// preço do alimento numa data (o último "vale desde" até a data), da cópia do aparelho
const precoEm = (id, data) => {
  const p = (copia?.precos || []).filter((x) => x.alimento_id === id && x.vale_desde <= data)
    .sort((a, b) => b.vale_desde.localeCompare(a.vale_desde))[0];
  return p ? Number(p.preco_kg_mn) : null;
};
const loteAtual = () => (formDieta.elements.lote.value ? lote(Number(formDieta.elements.lote.value)) : null);
const modoAtual = () => formDieta.elements.modo.value;
const categoriaAtual = () => formDieta.elements.categoria.value;

function desenharNovaDieta() {
  const cartao = $("fazendaDieta");
  cartao.hidden = !copia?.pode_registrar;
  if (cartao.hidden) return;
  const naFila = pendentes.filter((i) => i.operacao === "dieta_salvar");
  $("btnNovaDieta").hidden = !formDieta.hidden;
  if (naFila.length) {
    $("okDieta").textContent = `⏳ Esperando subir: ${naFila.map((i) => i.resumo).join("; ")}.`;
    $("okDieta").hidden = false;
  } else if ($("okDieta").textContent.startsWith("⏳")) {
    $("okDieta").hidden = true; // já subiu
  }
}

// a categoria que mais combina com o lote
function categoriaDoLote(l) {
  const c = l?.categorias || {};
  const soma = (pref) => Object.entries(c).filter(([k]) => k.startsWith(pref)).reduce((s, [, v]) => s + v, 0);
  const contas = { lactacao: c.vaca_lactacao || 0, seca: c.vaca_seca || 0, novilha: soma("novilha") };
  const melhor = Object.entries(contas).sort((a, b) => b[1] - a[1])[0];
  return melhor[1] > 0 ? melhor[0] : null;
}

function abrirDieta() {
  formDieta.reset();
  calculo = null;
  $("dietaResultado").hidden = true;
  $("dietaResultado").innerHTML = "";
  const f = formDieta.elements;
  f.lote.innerHTML = (copia.lotes || []).map((l) => `<option value="${l.lote_id}">${escapar(l.nome)} (${l.animais} animais)</option>`).join("") +
    `<option value="">— sem lote: vale para a categoria inteira —</option>`;
  f.vale_desde.value = hojeIso();
  f.vale_desde.max = hojeIso();
  for (const c of CAMPOS_LIMITES) f[c].placeholder = paraCampo(LIMITES_PADRAO[c]);
  const pl = copia.preco_leite;
  $("dietaPrecoLeite").textContent = pl
    ? `Preço bruto do leite no demonstrativo de ${pl.referencia ? pl.referencia.split("-").reverse().join("/") : "?"}${pl.cliente ? ` (${pl.cliente})` : ""}: ${reais(pl.valor, 4)}/L, sem os descontos. Pode trocar.`
    : "Sem demonstrativo de leite na fazenda: informe o preço por litro.";
  preencherDoLote();
  desenharListaDieta();
  formDieta.hidden = false;
  $("btnNovaDieta").hidden = true;
  $("erroDieta").hidden = true;
  formDieta.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharDieta() {
  formDieta.hidden = true;
  calculo = null;
  $("btnNovaDieta").hidden = !copia?.pode_registrar;
}

// lote escolhido: preenche o que o rebanho sabe (tudo pode ser trocado)
// sem lote: os mesmos números da categoria inteira (script 84, 'grupos')
const grupoAtual = () => copia?.grupos?.[categoriaAtual()] || null;
const NOME_GRUPO = { lactacao: "vacas em lactação", seca: "vacas secas", novilha: "novilhas (recria, aptas e prenhes)" };

function preencherDoLote() {
  const f = formDieta.elements;
  const lote = loteAtual();
  const cat = categoriaDoLote(lote);
  if (cat) f.categoria.value = cat;
  const l = lote || grupoAtual(); // os números: do lote ou da categoria
  f.pesoKg.value = l?.peso_medio_kg != null ? paraCampo(Math.round(l.peso_medio_kg)) : "";
  f.leiteKg.value = l?.leite_medio_30d != null ? paraCampo(Math.round(l.leite_medio_30d * KG_POR_LITRO * 2) / 2) : "";
  f.del.value = l?.del_medio != null ? String(l.del_medio) : "";
  f.primipara.value = l && l.vacas_lactacao && l.primiparas > l.vacas_lactacao / 2 ? "sim" : "";
  f.precoLeite.value = copia.preco_leite ? paraCampo(copia.preco_leite.valor) : f.precoLeite.value;
  const partes = [];
  if (l) {
    partes.push(`${l.animais} animais`);
    if (l.peso_medio_kg != null) partes.push(`peso médio ${n(l.peso_medio_kg, 0)} kg${l.pesos_estimados ? ` (${l.pesos_estimados} estimado${l.pesos_estimados > 1 ? "s" : ""} pela categoria)` : ""}`);
    if (l.vacas_lactacao) partes.push(`${l.vacas_lactacao} em lactação, DEL ${n(l.del_medio, 0)}, ${l.primiparas} primípara${l.primiparas === 1 ? "" : "s"}`);
    if (l.leite_medio_30d != null) partes.push(`leite ${n(l.leite_medio_30d, 1)} L/vaca (média 30 dias) = ${n(l.leite_medio_30d * KG_POR_LITRO, 1)} kg`);
    if (lote?.dieta_em_uso) partes.push(`dieta em uso: nº ${lote.dieta_em_uso} (a nova fecha ela)`);
    const emUso = !lote && copia.categorias?.[categoriaAtual()];
    if (emUso) partes.push(`dieta em uso: nº ${emUso} (a nova fecha ela)`);
  }
  $("dietaLoteInfo").textContent = l
    ? `${lote ? "Do lote" : `Todas as ${NOME_GRUPO[categoriaAtual()]} da fazenda`}: ${partes.join(" · ")}.`
    : `Sem lote e sem ${NOME_GRUPO[categoriaAtual()]} no rebanho: informe o animal médio.`;
  if (l?.leite_medio_30d != null) {
    $("dietaLoteInfo").textContent += " Leite potencial: coloque o que as vacas podem dar, se for mais que a média de hoje.";
  }
  mostrarCampos();
}

function mostrarCampos() {
  const cat = categoriaAtual();
  for (const el of formDieta.querySelectorAll("[data-cat]")) el.hidden = !el.dataset.cat.split(" ").includes(cat);
  const ref = REFERENCIAS[cat];
  for (const c of CAMPOS_ANIMAL) {
    if (c in ref && formDieta.elements[c]) formDieta.elements[c].placeholder = paraCampo(ref[c]);
  }
  formDieta.elements.cmsKg.placeholder = "previsto";
  for (const el of formDieta.querySelectorAll(".so-informada")) el.hidden = modoAtual() !== "informada";
}

// a lista de alimentos para marcar (com o preço de hoje, que pode ser trocado)
function desenharListaDieta(marcados = null, kgMn = {}) {
  const lista = copia.alimentos || [];
  if (!lista.length) {
    $("dietaAlimentos").innerHTML = `<p class="animal-alerta">Cadastre os alimentos primeiro (cartão 🌾 acima).</p>`;
    return;
  }
  const data = formDieta.elements.vale_desde.value || hojeIso();
  $("dietaAlimentos").innerHTML = lista.map((a) => {
    const marcado = marcados ? marcados.includes(a.id) : false;
    const preco = precoEm(a.id, data);
    // o preço NÃO se troca aqui (muda pelo 💲 Preço do cartão 🌾); só quem não tem preço ganha o campo
    return `<div class="dieta-alimento" data-id="${a.id}">
      <label class="marcar"><input type="checkbox" name="usar" value="${a.id}"${marcado ? " checked" : ""}>
        <span><b>${escapar(a.nome)}</b> <span class="animal-cat">MS ${n(a.ms_pct)}% · ${preco != null ? `${reais(preco)}/kg` : "sem preço"}</span></span></label>
      <label class="campo so-informada"><span>Quantos kg de ${escapar(a.nome)} por animal por dia (como vai ao cocho)</span>
        <input data-kg="${a.id}" type="text" inputmode="decimal" autocomplete="off" value="${kgMn[a.id] != null ? paraCampo(kgMn[a.id]) : ""}" placeholder="kg"></label>
      ${preco == null ? `<label class="campo"><span>Preço de ${escapar(a.nome)} (R$ por kg, opcional: vira o preço cadastrado)</span>
        <input data-preco="${a.id}" type="text" inputmode="decimal" autocomplete="off" placeholder="ex.: 0,35"></label>` : ""}
      </div>`;
  }).join("");
  mostrarCampos();
}

$("btnNovaDieta").addEventListener("click", abrirDieta);
$("btnCancelarDieta").addEventListener("click", fecharDieta);
formDieta.addEventListener("change", (e) => {
  if (e.target.name === "lote") preencherDoLote();
  if (e.target.name === "vale_desde") {
    const marcados = [...formDieta.querySelectorAll("input[name=usar]:checked")].map((c) => Number(c.value));
    const kg = Object.fromEntries([...formDieta.querySelectorAll("[data-kg]")].map((i) => [Number(i.dataset.kg), numero(i.value)]));
    desenharListaDieta(marcados, kg);
  }
  if (e.target.name === "categoria" && !loteAtual()) preencherDoLote(); // sem lote: os números mudam com a categoria
  if (e.target.name === "categoria" || e.target.name === "modo") mostrarCampos();
  // digitou os kg: marca o alimento
  if (e.target.dataset?.kg && numero(e.target.value)) {
    formDieta.querySelector(`input[name=usar][value="${e.target.dataset.kg}"]`).checked = true;
  }
  if (e.target.name !== "usar" && !e.target.dataset?.kg && !e.target.dataset?.preco) return;
  invalidar();
});
formDieta.addEventListener("input", (e) => {
  if (e.target.closest("#dietaResultado")) return;
  invalidar();
});
// mudou alguma coisa depois de calcular: o resultado não vale mais
function invalidar() {
  if (!calculo) return;
  calculo = null;
  $("dietaResultado").innerHTML = `<p class="animal-cat">Mudou algo: toque em <b>Calcular</b> de novo.</p>`;
}

function lerAnimal() {
  const f = formDieta.elements;
  const entrada = { categoria: categoriaAtual(), primipara: f.primipara.value === "sim" };
  for (const c of CAMPOS_ANIMAL) entrada[c] = numero(f[c].value);
  if (entrada.categoria === "novilha" && entrada.ganhoKg == null) entrada.ganhoKg = REFERENCIAS.novilha.ganhoKg;
  return entrada;
}

function lerLimites() {
  const l = {};
  for (const c of CAMPOS_LIMITES) {
    const v = numero(formDieta.elements[c].value);
    l[c] = v == null ? LIMITES_PADRAO[c] : v;
  }
  return l;
}

// alimentos marcados, no formato da conta (js/calc/formulacao.js)
function lerAlimentos() {
  return [...formDieta.querySelectorAll("input[name=usar]:checked")].map((c) => {
    const a = alimento(Number(c.value));
    const digitado = numero(formDieta.querySelector(`[data-preco="${a.id}"]`)?.value);
    const cadastrado = precoEm(a.id, formDieta.elements.vale_desde.value || hojeIso());
    const preco = cadastrado ?? digitado;
    const kg = numero(formDieta.querySelector(`[data-kg="${a.id}"]`).value);
    return {
      banco: a, kgMn: kg, precoInformado: preco, precoDigitado: cadastrado == null ? digitado : null,
      calc: { id: String(a.id), nome: a.nome, tipo: a.tipo, msPct: Number(a.ms_pct), pbPct: Number(a.pb_pct),
        ndtPct: Number(a.ndt_pct), fdnPct: Number(a.fdn_pct), eePct: Number(a.ee_pct),
        amidoPct: a.amido_pct == null ? null : Number(a.amido_pct), caPct: Number(a.ca_pct), pPct: Number(a.p_pct),
        minPct: a.min_pct == null ? null : Number(a.min_pct), maxPct: a.max_pct == null ? null : Number(a.max_pct),
        precoKgMn: preco == null || Number.isNaN(preco) ? 0 : preco },
    };
  });
}

function erroDieta(texto) {
  $("erroDieta").textContent = texto;
  $("erroDieta").hidden = false;
  $("dietaResultado").hidden = true;
  calculo = null;
}

formDieta.addEventListener("submit", (e) => {
  e.preventDefault();
  $("erroDieta").hidden = true;
  const f = formDieta.elements;
  const entrada = lerAnimal();
  const limites = lerLimites();
  const escolhidos = lerAlimentos();
  const modo = modoAtual();
  const cat = entrada.categoria;
  const precoLeite = numero(f.precoLeite.value);
  const valorGanho = numero(f.valorGanho.value);
  if (!f.vale_desde.value || f.vale_desde.value > hojeIso()) return erroDieta("A data de começo não pode ser no futuro.");
  if (!escolhidos.length) return erroDieta("Marque pelo menos um alimento.");
  const precoRuim = escolhidos.find((x) => x.precoInformado != null && (Number.isNaN(x.precoInformado) || x.precoInformado <= 0 || x.precoInformado > 1000));
  if (precoRuim) return erroDieta(`${precoRuim.banco.nome}: preço em R$ por kg de matéria natural (ex.: 0,35).`);
  let d;
  let exigencia;
  let leitePrevisto = null;
  let ganhoPrevisto = null;
  try {
    if (modo === "formulada") {
      const semPreco = escolhidos.filter((x) => x.precoInformado == null);
      if (semPreco.length) return erroDieta(`Para formular, informe o preço de: ${semPreco.map((x) => x.banco.nome).join(", ")}.`);
      const r = formular({ entrada, precoLeite, valorGanho, alimentos: escolhidos.map((x) => x.calc), limites });
      if (!r.melhor) {
        const causas = r.potencial.dieta.causas || [];
        return erroDieta(`Não há dieta que atenda com estes alimentos e limites.${causas.length ? ` O que impede: ${causas.join("; ")}.` : ""} Acrescente alimentos ou mude os limites.`);
      }
      d = r.melhor.dieta;
      exigencia = r.melhor.exigencia;
      if (r.campo === "leiteKg") leitePrevisto = r.melhor.nivel;
      if (r.campo === "ganhoKg") ganhoPrevisto = r.melhor.nivel;
    } else {
      const faltaKg = escolhidos.find((x) => x.kgMn == null || Number.isNaN(x.kgMn) || x.kgMn <= 0 || x.kgMn > 200);
      if (faltaKg) return erroDieta(`${faltaKg.banco.nome}: informe os kg de matéria natural por animal por dia (de 0 a 200).`);
      exigencia = calcularExigencia(entrada);
      d = avaliarDieta({ exigencia, alimentos: escolhidos.map((x) => x.calc), kgMs: escolhidos.map((x) => x.kgMn * (x.calc.msPct / 100)), limites });
      if (cat === "lactacao") leitePrevisto = entrada.leiteKg;
      if (cat === "novilha") ganhoPrevisto = exigencia.ganhoKg ?? entrada.ganhoKg;
    }
  } catch (err) {
    return erroDieta(err.message);
  }
  const l = loteAtual();
  const itens = d.itens.filter((it) => it.kgMs > 0.0005).map((it) => {
    const x = escolhidos.find((y) => y.calc.id === it.alimento.id);
    return { alimento_id: x.banco.id, kg_mn: Math.round(it.kgMn * 1000) / 1000, preco_kg_mn: x.precoDigitado };
  });
  const semPreco = escolhidos.filter((x) => x.precoInformado == null).map((x) => x.banco.nome);
  const precoNovo = escolhidos.filter((x) => x.precoDigitado != null).map((x) => `${x.banco.nome} ${reais(x.precoDigitado)}/kg`);
  calculo = {
    d, exigencia, leitePrevisto, ganhoPrevisto, semPreco, precoNovo, lote: l, modo, cat, precoLeite, valorGanho,
    dados: {
      lote_id: l ? l.lote_id : null, animais: l ? null : grupoAtual()?.animais ?? null, categoria: cat, nome: f.nome.value.trim() || null, vale_desde: f.vale_desde.value, modo,
      animal: entrada, limites,
      exigencia: Object.fromEntries(GUARDAR_EXIGENCIA.filter((k) => exigencia[k] !== undefined).map((k) => [k, exigencia[k]])),
      oferta: d.oferta,
      conferencia: d.conferencia.map(({ nome, unidade, oferta, alvo, minimo, tipo, ok }) => ({ nome, unidade, oferta, alvo, minimo, tipo, ok })),
      atende: d.atende,
      leite_previsto_kg: leitePrevisto == null ? null : Math.round(leitePrevisto * 10) / 10,
      ganho_previsto_kg: ganhoPrevisto == null ? null : Math.round(ganhoPrevisto * 100) / 100,
      preco_leite: cat === "lactacao" ? precoLeite : null,
      valor_ganho: cat === "novilha" ? valorGanho : null,
      observacoes: f.observacoes.value.trim() || null,
      itens,
    },
  };
  desenharResultado();
});

function desenharResultado() {
  const { d, lote: l, leitePrevisto, ganhoPrevisto, semPreco, modo, cat, precoLeite, valorGanho } = calculo;
  const animais = l ? l.animais : null;
  const itens = d.itens.filter((it) => it.kgMs > 0.0005);
  const linhas = itens.map((it) => `<tr><td>${escapar(it.alimento.nome)}</td><td>${n(it.kgMn, 2)}</td><td>${n(it.kgMs, 2)}</td>
      <td>${n(it.pctMs, 1)}%</td>${animais ? `<td>${n(it.kgMn * animais, 1)}</td>` : ""}<td>${semPreco.includes(it.alimento.nome) ? "-" : n(it.custoDia, 2)}</td></tr>`).join("");
  const totalMn = itens.reduce((s, it) => s + it.kgMn, 0);
  const tabela = `<table><thead><tr><th>Alimento</th><th>kg MN</th><th>kg MS</th><th>% MS</th>${animais ? "<th>kg MN do lote</th>" : ""}<th>R$/dia</th></tr></thead>
    <tbody>${linhas}</tbody><tfoot><tr><td>Total</td><td>${n(totalMn, 2)}</td><td>${n(d.oferta.msKg, 2)}</td><td>100%</td>
    ${animais ? `<td>${n(totalMn * animais, 1)}</td>` : ""}<td>${semPreco.length ? "-" : n(d.custoDia, 2)}</td></tr></tfoot></table>`;
  const conf = `<table><thead><tr><th>Item</th><th>Exigência ou limite</th><th>Dieta</th><th></th></tr></thead><tbody>${d.conferencia.map((c) => {
    const alvo = c.tipo === "faixa" ? `${n(c.minimo, c.casas)} a ${n(c.alvo, c.casas)} ${c.unidade}`
      : `${c.tipo === "min" ? "mín." : "máx."} ${n(c.alvo, c.casas)} ${c.unidade}`;
    return `<tr><td>${escapar(c.nome)}</td><td>${alvo}</td><td>${n(c.oferta, c.casas)} ${c.unidade}</td><td>${c.ok ? "ok" : "<b class=\"negativo\">❌</b>"}</td></tr>`;
  }).join("")}</tbody></table>`;
  const nums = [];
  if (leitePrevisto != null) nums.push(`🥛 Leite ${modo === "formulada" ? "de maior sobra" : "informado"}: <b>${n(leitePrevisto, 1)} kg</b> (${n(leitePrevisto / KG_POR_LITRO, 1)} L)`);
  if (ganhoPrevisto != null) nums.push(`📈 Ganho: <b>${n(ganhoPrevisto, 2)} kg/dia</b>`);
  if (!semPreco.length) {
    nums.push(`💲 Custo: <b>${reais(d.custoDia)}</b> por animal/dia${animais ? ` · ${reais(d.custoDia * animais)} o lote` : ""}`);
    if (cat === "lactacao" && leitePrevisto) {
      const litros = leitePrevisto / KG_POR_LITRO;
      nums.push(`${reais(d.custoDia / litros, 3)} de alimento por litro`);
      if (precoLeite) nums.push(`sobra ${reais(litros * precoLeite - d.custoDia)} por vaca/dia (leite − dieta)`);
    }
    if (cat === "novilha" && ganhoPrevisto && valorGanho) nums.push(`sobra ${reais(ganhoPrevisto * valorGanho - d.custoDia)} por novilha/dia`);
  } else {
    nums.push(`<span class="animal-alerta">💲 Sem preço: ${semPreco.map(escapar).join(", ")} (a dieta fica sem custo).</span>`);
  }
  const falhas = d.conferencia.filter((c) => !c.ok).map((c) => c.nome);
  $("dietaResultado").innerHTML = `<div class="pastos-form">
      <strong>${d.atende ? "✅ Atende a exigência e os limites" : `⚠️ Não atende: ${falhas.map(escapar).join(", ")}`}</strong>
      <p class="animal-cat">${nums.join(" · ")}</p>
      <p class="animal-cat"><b>Dieta por animal por dia</b> (MN = como vai ao cocho)</p>
      <div class="tabela-rolar">${tabela}</div>
      <details class="pastos-mais"><summary>Conferência com a exigência</summary><div class="tabela-rolar">${conf}</div></details>
      ${calculo.precoNovo.length ? `<p class="animal-alerta">💲 Ao salvar, vira o preço cadastrado desde ${dataBr(calculo.dados.vale_desde)}: ${calculo.precoNovo.map(escapar).join(", ")}.</p>` : ""}
      ${l?.dieta_em_uso ? `<p class="animal-cat">A dieta nº ${l.dieta_em_uso} do lote fecha em ${dataBr(calculo.dados.vale_desde)}.</p>` : ""}
      <div class="san-botoes">
        <button type="button" class="primario" data-dieta="salvar">💾 Salvar esta dieta</button>
        ${modo === "formulada" ? `<button type="button" class="link" data-dieta="ajustar">Ajustar os kg à mão</button>` : ""}
      </div></div>`;
  $("dietaResultado").hidden = false;
  $("dietaResultado").scrollIntoView({ behavior: "smooth", block: "start" });
}

$("dietaResultado").addEventListener("click", umDeCadaVez(async (e) => {
  const acao = e.target.dataset?.dieta;
  if (!acao || !calculo) return;
  if (acao === "ajustar") {
    // passa para "informar" com os kg calculados, para mexer à mão
    const kg = Object.fromEntries(calculo.d.itens.filter((it) => it.kgMs > 0.0005).map((it) => [Number(it.alimento.id), Math.round(it.kgMn * 100) / 100]));
    const marcados = [...formDieta.querySelectorAll("input[name=usar]:checked")].map((c) => Number(c.value));
    const precos = Object.fromEntries([...formDieta.querySelectorAll("[data-preco]")].map((i) => [i.dataset.preco, i.value]));
    formDieta.querySelector("input[name=modo][value=informada]").checked = true;
    desenharListaDieta(marcados, kg);
    for (const [id, v] of Object.entries(precos)) {
      const campo = formDieta.querySelector(`[data-preco="${id}"]`);
      if (campo) campo.value = v;
    }
    invalidar();
    $("dietaAlimentos").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const { dados, lote: l } = calculo;
  const quem = l ? `lote ${l.nome}` : { lactacao: "vacas em lactação", seca: "vacas secas", novilha: "novilhas" }[dados.categoria];
  if (l?.dieta_em_uso && !confirm(`Salvar a dieta do ${quem}? A dieta nº ${l.dieta_em_uso} deixa de valer em ${dataBr(dados.vale_desde)}.`)) return;
  await lancar(ctx.fazenda(), "dieta_salvar", dados, `🥗 Dieta ${dados.nome ? `"${dados.nome}" ` : ""}do ${quem} desde ${dataBr(dados.vale_desde)}`);
  fecharDieta();
  await depois("okDieta");
}));

// ---------- 📋 Dietas em uso e histórico (D3) ----------

const NOME_CATEGORIA = { lactacao: "Vacas em lactação", seca: "Vacas secas", novilha: "Novilhas" };
const NOME_MODO = { formulada: "formulada pelo app", informada: "informada (a que a fazenda usa)" };

// para quem é a dieta e quantos animais tem HOJE (o lote muda; a dieta guarda os da data)
function paraQuem(d) {
  if (d.lote_id) {
    const l = lote(d.lote_id);
    return { titulo: `🐮 ${escapar(d.lote || l?.nome || `lote nº ${d.lote_id}`)}`, hoje: l ? l.animais : null, loteAtivo: !!l };
  }
  return { titulo: `🐄 ${NOME_CATEGORIA[d.categoria]} (sem lote)`, hoje: copia.grupos?.[d.categoria]?.animais ?? null, loteAtivo: true };
}

function tabelaItens(d, animais) {
  const itens = d.itens || [];
  const total = itens.reduce((s, i) => s + Number(i.kg_mn), 0);
  const totalMs = itens.reduce((s, i) => s + Number(i.kg_ms), 0);
  const lote = animais ? `<th>Lote (${animais})</th>` : "";
  return `<div class="tabela-rolar"><table><thead><tr><th>Alimento</th><th>kg/animal</th>${lote}<th>% MS</th></tr></thead><tbody>
    ${itens.map((i) => `<tr><td>${escapar(i.nome)}</td><td><b>${n(i.kg_mn, 2)}</b></td>${animais ? `<td>${n(i.kg_mn * animais, 1)}</td>` : ""}<td>${n(i.pct_ms, 1)}%</td></tr>`).join("")}
    </tbody><tfoot><tr><td>Total</td><td>${n(total, 2)}</td>${animais ? `<td>${n(total * animais, 1)}</td>` : ""}<td>${n(totalMs, 1)} kg MS</td></tr></tfoot></table></div>`;
}

function linhaCusto(d) {
  const c = d.custo;
  if (!c) return ""; // não vê custo (ou não veio)
  if (c.custo_animal_dia == null) return `<p class="animal-alerta">💲 Sem custo: algum alimento estava sem preço.</p>`;
  const partes = [`💲 ${reais(c.custo_animal_dia)} por animal/dia`];
  if (c.custo_lote_dia != null) partes.push(`${reais(c.custo_lote_dia)} o lote (${d.animais} animais na data)`);
  if (c.custo_litro != null) partes.push(`${reais(c.custo_litro, 3)} de alimento por litro`);
  if (c.preco_leite != null) partes.push(`leite a ${reais(c.preco_leite)}/L`);
  return `<p class="animal-cat">${partes.join(" · ")}</p>`;
}

function desenharDietasUso() {
  const cartao = $("fazendaDietasUso");
  cartao.hidden = !copia;
  if (!copia) return;
  const dietas = copia.dietas || [];
  const emUso = dietas.filter((d) => !d.vale_ate);
  const anulando = new Set(pendentes.filter((i) => i.operacao === "dieta_anular").map((i) => i.dados.id));
  const novas = pendentes.filter((i) => i.operacao === "dieta_salvar");
  const pode = !!copia.pode_registrar;
  let html = emUso.map((d) => {
    const q = paraQuem(d);
    const leite = d.leite_previsto_kg != null ? ` · leite previsto ${n(d.leite_previsto_kg, 1)} kg (${n(d.leite_previsto_kg / KG_POR_LITRO, 1)} L)` : "";
    const ganho = d.ganho_previsto_kg != null ? ` · ganho previsto ${n(d.ganho_previsto_kg, 2)} kg/dia` : "";
    const alertas = (d.alertas || []).map((t) => `<p class="animal-alerta">${escapar(t)}</p>`).join("");
    const acao = anulando.has(d.id) ? `<p class="animal-cat">⏳ anulação esperando subir</p>`
      : pode ? `<button type="button" class="link" data-dieta-anular="${d.id}">Anular esta dieta</button>` : "";
    return `<div class="animal">
      <p><b>${q.titulo}</b>${d.nome ? ` · ${escapar(d.nome)}` : ""}</p>
      <p class="animal-cat">Desde ${dataBr(d.vale_desde)} · nº ${d.id} · ${NOME_MODO[d.modo]} · ${d.atende ? "✅ atende" : "⚠️ não atende"}${leite}${ganho}</p>
      ${tabelaItens(d, q.hoje)}
      ${q.hoje != null && d.animais != null && q.hoje !== d.animais ? `<p class="animal-cat">O lote tinha ${d.animais} animais quando a dieta começou; hoje tem ${q.hoje}: a coluna do lote é pelos de hoje.</p>` : ""}
      ${linhaCusto(d)}${alertas}
      ${d.observacoes ? `<p class="animal-cat">📝 ${escapar(d.observacoes)}</p>` : ""}
      <p class="animal-cat">Feita por ${escapar(d.quem || "?")} em ${new Date(d.registrado_em).toLocaleDateString("pt-BR")}.</p>
      ${acao}</div>`;
  }).join("");
  if (novas.length) html += `<p class="animal-cat">⏳ Esperando subir: ${novas.map((i) => escapar(i.resumo)).join("; ")}.</p>`;
  if (!emUso.length && !novas.length) {
    html = `<p class="animal-cat">Nenhuma dieta registrada ainda.${pode ? " Use o cartão 🥗 Nova dieta acima." : ""}</p>`;
  }
  $("dietasUsoLista").innerHTML = html;

  const antigas = dietas.filter((d) => d.vale_ate);
  $("dietasHistorico").hidden = !antigas.length;
  $("dietasHistoricoLista").innerHTML = `<div class="solo-hist">${antigas.map((d) => {
    const q = paraQuem(d);
    const itens = (d.itens || []).map((i) => `${escapar(i.nome)} ${n(i.kg_mn, 1)} kg`).join(" + ");
    return `<div class="animal"><p><b>${dataBr(d.vale_desde)} a ${dataBr(d.vale_ate)}</b> · ${q.titulo}${d.nome ? ` · ${escapar(d.nome)}` : ""}</p>
      <p class="animal-cat">nº ${d.id} · ${NOME_MODO[d.modo]} · ${d.atende ? "✅ atendia" : "⚠️ não atendia"}${d.leite_previsto_kg != null ? ` · leite previsto ${n(d.leite_previsto_kg, 1)} kg` : ""} · ${d.animais ?? "?"} animais</p>
      <p class="animal-cat">${itens}</p>${linhaCusto(d)}
      <p class="animal-cat">Feita por ${escapar(d.quem || "?")}.</p></div>`;
  }).join("")}</div>`;
  $("dietasCopia").textContent = copiaEm ? `Cópia de ${new Date(copiaEm).toLocaleString("pt-BR")}.` : "";
}

$("dietasUsoLista").addEventListener("click", umDeCadaVez(async (e) => {
  const id = Number(e.target.dataset?.dietaAnular);
  if (!id) return;
  const d = copia.dietas.find((x) => x.id === id);
  const q = paraQuem(d);
  const volta = copia.dietas.find((x) => x.vale_ate === d.vale_desde && (d.lote_id ? x.lote_id === d.lote_id : !x.lote_id && x.categoria === d.categoria));
  const motivo = prompt(`Anular a dieta nº ${id} (${q.titulo.replace(/^\S+ /, "")}, desde ${dataBr(d.vale_desde)})?` +
    `${volta ? ` A dieta nº ${volta.id} (desde ${dataBr(volta.vale_desde)}) volta a valer.` : ""} Ela fica guardada como anulada.\n\nMotivo:`);
  if (motivo == null) return;
  if (!motivo.trim()) {
    alert("Diga o motivo.");
    return;
  }
  await lancar(ctx.fazenda(), "dieta_anular", { id, motivo: motivo.trim() }, `↩️ Anular a dieta nº ${id}`);
  await depois("okDietasUso");
}));
