// Minha Fazenda: dietas (script 83).
// D1 (esta parte): 🌾 Alimentos da fazenda — a lista da fazenda (da tabela NASEM ou com análise
// própria), corrigir, inativar e o preço por kg de matéria natural com "vale desde".
// Quem vê o cartão: quem registra dietas (dono, gerente, técnico zootécnico, admin) e quem vê custo
// (+ técnico financeiro). O funcionário NÃO vê este cartão (ele vê só os kg da dieta, na D3).
// Tudo entra na fila e sobe pelo executar_app: funciona sem internet.
// Quem chama: fazenda.js (ligarDietas uma vez; desenharDietas a cada redesenho).
import { $, escapar, numero } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { sessao } from "../fazenda/api.js";
import { ALIMENTOS_NASEM, TIPOS } from "../calc/formulacao.js";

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
}

export function esconderDietas() {
  $("fazendaAlimentos").hidden = true;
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
