// Minha Fazenda: pastos e piquetes (etapas F4d2 e F4d3, scripts 65 a 68).
// - 🌱 Pastos: mapa simples dos contornos (sem satélite, funciona sem internet), colorido pela
//   situação; lista dos piquetes; cadastro/correção do piquete, com a área digitada ou medida
//   ANDANDO A CERCA com o GPS.
// - 🐮 Lotes de manejo: lotes com os animais, UA e onde estão; criar, corrigir, inativar e
//   mover animais entre lotes.
// - Pastejo (F4d3): entrada do lote no piquete, saída, medir a altura do capim, histórico do
//   piquete (completar a altura de saída, anular o mais recente do lote). A prévia mostra a
//   lotação e os avisos na hora; o banco confere de novo e devolve os alertas.
// Tudo entra na fila (sincronizar.lancar) e sobe pelo executar_app: funciona sem internet.
// O que ainda está na fila aparece com ⏳ (piquete/lote novo só pode ser usado depois de subir).
import { irPara } from "./recolher.js";
import { $, escapar, numero } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { sessao } from "../fazenda/api.js";
import { areaHa, distanciaM, projetar, centro } from "../fazenda/geo.js";
import { ligarSolo, desenharSolo, esconderSolo } from "./solo.js";

const OPERACOES = new Set(["piquete_salvar", "piquete_inativar", "lote_salvar", "lote_inativar", "lote_mover",
  "pastejo_entrada", "pastejo_saida", "pastejo_anular", "altura_medir", "altura_anular",
  "insumo_salvar", "adubacao", "analise_solo", "solo_anular"]);
const PASTEJO = new Set(["pastejo_entrada", "pastejo_saida", "pastejo_anular", "altura_medir", "altura_anular"]);
const GRUPO = { panicum: "Panicum (colonião)", brachiaria: "Braquiária", cynodon: "Cynodon (tifton, estrela)", pennisetum: "Capim-elefante", outro: "Outro" };
const ESTADO = {
  ocupado: "🐄 ocupado",
  pronto: "✅ pronto para entrar",
  descanso: "🌱 em descanso",
  sem: "❔ sem medição de altura",
};
const PRECISAO_MAXIMA = 25; // m: ponto com o GPS pior que isso não entra no contorno
const PASSO_M = 5; // um ponto a cada 5 m andados

let ctx = null; // { fazenda(), depoisDeLancar(), rotulo(a), CATEGORIAS, ORDEM }
let copia = null; // pastos_app (script 68)
let copiaEm = null;
let animais = []; // animais ativos (cópia do rebanho)
let pendentes = []; // itens de pastos na fila, desta fazenda

const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const n = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const piquete = (id) => copia?.piquetes.find((p) => p.id === id);
const forrageira = (codigo) => copia?.forrageiras.find((f) => f.codigo === codigo);
const situacao = (id) => copia?.situacao.find((s) => s.piquete_id === id);
const adubacao = (id) => copia?.adubacao.find((a) => a.piquete_id === id);
const lote = (id) => copia?.lotes.find((l) => l.id === id);
const pastejo = (id) => copia?.pastejos.find((x) => x.id === id);
const medicao = (id) => (copia?.alturas || []).find((x) => x.id === id);
const abertosDo = (piqueteId) => (copia?.pastejos || []).filter((x) => x.piquete_id === piqueteId && !x.saida);
const diasEntre = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);
// lançamentos de pastejo na fila que mexem neste piquete
const esperaPastejo = (piqueteId) => pendentes.filter((i) => PASTEJO.has(i.operacao) &&
  (i.dados.piquete_id === piqueteId || pastejo(i.dados.pastejo_id)?.piquete_id === piqueteId ||
   (i.operacao === "altura_anular" && medicao(i.dados.id)?.piquete_id === piqueteId)));
// pastejo com saída/anulação ainda na fila: não oferece o botão de novo
const pastejoNaFila = (id) => pendentes.some((i) => (i.operacao === "pastejo_saida" || i.operacao === "pastejo_anular") && i.dados.pastejo_id === id);
// o mais recente do lote (só ele pode ser anulado)
const maisRecenteDoLote = (loteId) => (copia?.pastejos || []).find((x) => x.lote_id === loteId);
const historicoAberto = new Set(); // piquetes com o 📜 aberto

export function ligarPastos(opcoes) {
  ctx = opcoes;
  ligarSolo({ fazenda: () => ctx.fazenda(), depois });
}

// Chamado pelo fazenda.js sempre que desenha a fazenda (cópias do aparelho).
export async function desenharPastos(pastos, rebanho) {
  copia = pastos?.valor || null;
  copiaEm = pastos?.em || null;
  animais = rebanho?.valor.animais || [];
  await redesenhar();
}

export function esconderPastos() {
  pararCerca();
  $("fazendaPastos").hidden = true;
  $("fazendaLotes").hidden = true;
  esconderSolo();
}

async function redesenhar() {
  const eu = sessao()?.usuario.id;
  const fazenda = ctx.fazenda();
  pendentes = (await lerFila().catch(() => [])).filter(
    (i) => i.usuario === eu && i.fazenda === fazenda && i.situacao === "pendente" && OPERACOES.has(i.operacao));
  $("fazendaPastos").hidden = false;
  $("fazendaLotes").hidden = false;
  const pode = !!copia?.pode_lancar;
  $("btnNovoPiquete").hidden = !pode;
  $("btnNovoLote").hidden = !pode;
  $("btnMoverAnimais").hidden = !pode || !copia?.lotes.length;
  desenharSituacao();
  desenharMapa();
  desenharModulos();
  desenharLista();
  desenharLotes();
  preencherForrageiras();
  desenharSolo(copia, pendentes);
}

// ---------- 🌱 Pastos ----------

function desenharSituacao() {
  const linha = $("pastosSituacao");
  if (!copia) {
    linha.textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixado neste aparelho.";
    return;
  }
  const area = copia.piquetes.reduce((s, p) => s + Number(p.area_ha), 0);
  const novos = pendentes.filter((i) => i.operacao === "piquete_salvar" && !i.dados.id).length;
  linha.textContent = `${copia.piquetes.length} piquete(s), ${n(area, 2)} ha · época das ${copia.aguas ? "águas" : "seca"}` +
    ` · cópia de ${quando(copiaEm)}${novos ? ` · ⏳ ${novos} piquete(s) esperando subir` : ""}`;
}

function estado(id) {
  const s = situacao(id);
  if (!s) return "sem";
  if (s.lotes_no_piquete) return "ocupado";
  if (s.pronto) return "pronto";
  return s.ultima_altura_cm == null ? "sem" : "descanso";
}

// Mapa: os contornos andados com o GPS, coloridos pela situação. Toque = mostra o piquete na lista.
function desenharMapa() {
  const caixa = $("pastosMapa");
  const comDesenho = (copia?.piquetes || []).filter((p) => Array.isArray(p.contorno) && p.contorno.length >= 3);
  const novos = pendentes.filter((i) => i.operacao === "piquete_salvar" && !i.dados.id && i.dados.contorno?.length >= 3);
  if (!comDesenho.length && !novos.length) {
    caixa.innerHTML = copia?.piquetes.length
      ? `<p class="animal-cat" style="padding:8px">Nenhum piquete com o contorno andado no GPS: o mapa aparece quando houver.</p>`
      : "";
    caixa.hidden = !copia?.piquetes.length;
    return;
  }
  caixa.hidden = false;
  const L = 340;
  const A = 240;
  const { contornos } = projetar([...comDesenho.map((p) => p.contorno), ...novos.map((i) => i.dados.contorno)], L, A, 12);
  const poligono = (pts) => pts.map((p) => p.join(",")).join(" ");
  const partes = comDesenho.map((p, k) => {
    const [cx, cy] = centro(contornos[k]);
    return `<polygon class="pq pq-${estado(p.id)}" points="${poligono(contornos[k])}" data-piquete="${p.id}"><title>${escapar(p.nome)}</title></polygon>
      <text class="pq-nome" x="${cx}" y="${cy}">${escapar(p.nome)}</text>`;
  });
  novos.forEach((i, k) => {
    const pts = contornos[comDesenho.length + k];
    const [cx, cy] = centro(pts);
    partes.push(`<polygon class="pq pq-pendente" points="${poligono(pts)}"></polygon>
      <text class="pq-nome" x="${cx}" y="${cy}">⏳ ${escapar(i.dados.nome)}</text>`);
  });
  caixa.innerHTML = `<svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Mapa dos piquetes">${partes.join("")}</svg>
    <div class="pastos-legenda">${Object.entries(ESTADO).map(([k, t]) => `<span><i class="pq-${k}"></i>${t}</span>`).join("")}</div>`;
}

function desenharModulos() {
  const mods = copia?.modulos || [];
  $("pastosModulos").innerHTML = mods.map((m) => {
    const acima = m.capacidade_ua_ha != null && Number(m.lotacao_media) > Number(m.capacidade_ua_ha);
    const absurdo = Number(m.lotacao_media) > Number(m.lotacao_maxima_provavel);
    const cap = m.capacidade_ua_ha != null ? ` (capacidade ${n(m.capacidade_ua_ha, 2)} na ${m.epoca === "aguas" ? "época das águas" : "seca"})` : "";
    return `<p class="${acima || absurdo ? "animal-alerta" : "animal-cat"}">📦 <b>${escapar(m.modulo)}</b>: ${m.piquetes} piquete(s), ${n(m.area_ha, 2)} ha,
      ${n(m.ua_pastejando, 2)} UA pastejando = lotação média <b>${n(m.lotacao_media, 2)} UA/ha</b>${cap}${acima ? " ⚠️ acima da capacidade" : ""}${absurdo ? " ⚠️ acima de 10 UA/ha: confira os pesos e as áreas" : ""}</p>`;
  }).join("");
}

function desenharLista() {
  const lista = $("pastosLista");
  if (!copia) {
    lista.innerHTML = "";
    return;
  }
  const pode = copia.pode_lancar;
  const novos = pendentes.filter((i) => i.operacao === "piquete_salvar" && !i.dados.id);
  if (!copia.piquetes.length && !novos.length) {
    lista.innerHTML = `<p class="animal-cat">Nenhum piquete cadastrado.${pode ? " Toque em ➕ Novo piquete." : ""}</p>`;
    return;
  }
  const linhas = copia.piquetes.map((p) => {
    const s = situacao(p.id) || {};
    const f = forrageira(p.forrageira);
    const a = adubacao(p.id);
    const est = estado(p.id);
    const espera = pendentes.filter((i) => i.dados.id === p.id && i.operacao.startsWith("piquete_"));
    const esperaP = esperaPastejo(p.id);
    const saidas = abertosDo(p.id).filter((x) => !pastejoNaFila(x.id));
    const hist = (copia.pastejos || []).filter((x) => x.piquete_id === p.id);
    const medicoes = (copia.alturas || []).filter((x) => x.piquete_id === p.id);
    let agora;
    if (est === "ocupado") {
      agora = `🐄 <b>${escapar(s.lotes_no_piquete)}</b> há ${s.dias_ocupado} dia(s) (desde ${dataBr(s.ocupado_desde)}) · lotação ${n(s.lotacao_instantanea, 2)} UA/ha`;
    } else if (est === "pronto") {
      agora = `✅ Pronto: ${n(s.ultima_altura_cm, 0)} cm em ${dataBr(s.ultima_altura_em)} (meta ${n(s.meta_entrada_cm, 0)} cm)`;
    } else if (est === "descanso") {
      agora = `🌱 Descanso${s.dias_descanso != null ? ` há ${s.dias_descanso} dia(s)` : ""} · última altura ${n(s.ultima_altura_cm, 0)} cm em ${dataBr(s.ultima_altura_em)}`;
    } else {
      agora = `❔ Sem medição de altura${s.dias_descanso != null ? ` · descanso há ${s.dias_descanso} dia(s)` : ""}`;
    }
    const metas = s.meta_entrada_cm != null ? ` · entra ${n(s.meta_entrada_cm, 0)} / sai ${n(s.meta_saida_cm, 0)} cm` : "";
    const solo = a?.ultima_adubacao_em
      ? `🧪 Última adubação ${dataBr(a.ultima_adubacao_em)} (${escapar(a.ultimo_produto)}) · N em 12 meses: ${n(a.n_kg_ha_12m, 0)} kg/ha`
      : "";
    return `<div class="animal" id="pq-${p.id}">
        <div class="animal-linha"><strong>${escapar(p.nome)}</strong><span class="animal-cat">${escapar(p.modulo || "")}</span></div>
        <span class="animal-cat">${f ? escapar(f.nome) : "capim não informado"} · ${n(p.area_ha, 2)} ha${p.area_gps_ha != null ? " (GPS)" : ""}${metas}</span>
        <p class="pastos-agora pq-txt-${est}">${agora}</p>
        ${solo ? `<p class="animal-cat">${solo}</p>` : ""}
        ${espera.length || esperaP.length ? `<p class="animal-cat">⏳ ${[...espera, ...esperaP].map((i) => escapar(i.resumo)).join("; ")}</p>` : ""}
        ${pode ? `<div class="san-botoes">
          <button type="button" class="link" data-pastejo-entrada="${p.id}">🐄 Entrada de lote</button>
          ${saidas.length ? `<button type="button" class="link" data-pastejo-saida="${p.id}">🚪 Saída</button>` : ""}
          <button type="button" class="link" data-pastejo-altura="${p.id}">📏 Medir altura</button></div>` : ""}
        ${hist.length || medicoes.length ? `<button type="button" class="link" data-pastejo-historico="${p.id}">📜 Histórico (${hist.length + medicoes.length}) ${historicoAberto.has(p.id) ? "▲" : "▼"}</button>` : ""}
        ${historicoAberto.has(p.id) ? desenharHistorico(p, hist, medicoes) : ""}
        ${pode && !espera.length ? `<div class="san-botoes">
          <button type="button" class="link" data-piquete-corrigir="${p.id}">Corrigir</button>
          <button type="button" class="link" data-piquete-inativar="${p.id}">Inativar</button></div>` : ""}
      </div>`;
  });
  for (const i of novos) {
    linhas.push(`<div class="animal"><strong>⏳ ${escapar(i.dados.nome)}</strong>
      <span class="animal-cat">esperando subir: dá para usar depois da sincronização</span></div>`);
  }
  lista.innerHTML = linhas.join("");
}

$("pastosMapa").addEventListener("click", (e) => {
  const id = e.target.dataset?.piquete;
  if (!id) return;
  const item = $(`pq-${id}`);
  if (!item) return;
  irPara(item, { behavior: "smooth", block: "center" });
  item.classList.add("destaque");
  setTimeout(() => item.classList.remove("destaque"), 2000);
});

$("pastosLista").addEventListener("click", async (e) => {
  const d = e.target.dataset || {};
  if (d.pastejoEntrada) abrirPastejo("entrada", { piquete: Number(d.pastejoEntrada) });
  if (d.pastejoSaida) abrirPastejo("saida", { piquete: Number(d.pastejoSaida) });
  if (d.pastejoAltura) abrirPastejo("altura", { piquete: Number(d.pastejoAltura) });
  if (d.pastejoCompletar) abrirPastejo("completar", { pastejo: Number(d.pastejoCompletar) });
  if (d.pastejoHistorico) {
    const id = Number(d.pastejoHistorico);
    if (historicoAberto.has(id)) historicoAberto.delete(id); else historicoAberto.add(id);
    desenharLista();
  }
  if (d.pastejoAnular) await anularPastejo(Number(d.pastejoAnular));
  if (d.alturaAnular) await anularMedicao(Number(d.alturaAnular));
  const corrigir = e.target.dataset?.piqueteCorrigir;
  const inativar = e.target.dataset?.piqueteInativar;
  if (corrigir) abrirPiquete(piquete(Number(corrigir)));
  if (inativar) {
    const p = piquete(Number(inativar));
    if (situacao(p.id)?.lotes_no_piquete) {
      alert(`Há lote no ${p.nome}: registre a saída do pastejo antes de inativar.`);
      return;
    }
    const motivo = prompt(`Inativar o ${p.nome}? Ele sai da lista, mas o histórico fica guardado.\n\nMotivo (ex.: virou lavoura, juntou com outro piquete):`);
    if (motivo == null) return;
    if (!motivo.trim()) {
      alert("Diga o motivo.");
      return;
    }
    await lancar(ctx.fazenda(), "piquete_inativar", { id: p.id, motivo: motivo.trim() }, `🚫 Inativar o ${p.nome}`);
    await depois("okPastos");
  }
});

// ---------- Cadastro do piquete ----------

const formPiquete = $("formPiquete");
let cerca = []; // [[lat, lon], ...] do contorno sendo desenhado (ou o do piquete em correção)
let precisoes = []; // precisão (m) de cada ponto
let vigia = null; // número do watchPosition (pode ser 0: usar andando())
const andando = () => vigia !== null;
let ultimaBoa = null; // última posição boa do GPS (para "Marcar canto")
let travaTela = null; // wakeLock: a tela não apaga enquanto anda
let areaAutomatica = null; // área que o app pôs no campo (troca sozinha enquanto anda)

function preencherForrageiras() {
  const campo = formPiquete.elements.forrageira;
  const antes = campo.value;
  const grupos = {};
  for (const f of copia?.forrageiras || []) (grupos[f.grupo] ||= []).push(f);
  campo.innerHTML = `<option value="">— não sei / outro —</option>` + Object.entries(grupos).map(([g, fs]) =>
    `<optgroup label="${GRUPO[g] || g}">${fs.map((f) => `<option value="${f.codigo}">${escapar(f.nome)}${f.uso === "corte" ? " (corte)" : ""}</option>`).join("")}</optgroup>`).join("");
  campo.value = antes;
  preencherModulos(formPiquete.elements.modulo_lista.value);
  mostrarMetas();
}

// Módulo: lista dos que já existem + "sem módulo" + "novo" (abre o campo para digitar)
function preencherModulos(escolhido) {
  const campo = formPiquete.elements.modulo_lista;
  const mods = [...new Set((copia?.piquetes || []).map((p) => p.modulo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  campo.innerHTML = `<option value="">— sem módulo —</option>` +
    mods.map((m) => `<option value="${escapar(m)}">${escapar(m)}</option>`).join("") +
    `<option value="__novo">➕ Novo módulo...</option>`;
  campo.value = escolhido && (mods.includes(escolhido) || escolhido === "__novo") ? escolhido : "";
  $("campoModuloNovo").hidden = campo.value !== "__novo";
}

function mostrarMetas() {
  const f = forrageira(formPiquete.elements.forrageira.value);
  $("piqueteMetas").textContent = !f ? ""
    : f.altura_entrada_cm == null ? `${f.nome}: ainda sem meta de altura confirmada${f.uso === "corte" ? " (capim de corte)" : ""}.`
    : `${f.nome}: entrar com ${n(f.altura_entrada_cm, 0)} cm e tirar com ${n(f.altura_saida_cm, 0)} cm` +
      `${f.descanso_aguas_dias ? `; descanso de ~${f.descanso_aguas_dias} dias nas águas` : ""}${f.confirmada ? "" : " (valor de referência a confirmar)"}.`;
}

function abrirPiquete(p) {
  pararCerca();
  formPastejo.hidden = true;
  formPiquete.reset();
  const f = formPiquete.elements;
  f.id.value = p?.id ?? "";
  $("tituloPiquete").textContent = p ? `Corrigir o ${p.nome}` : "Novo piquete";
  if (p) {
    for (const campo of ["nome", "data_plantio", "observacoes"]) f[campo].value = p[campo] ?? "";
    f.forrageira.value = p.forrageira ?? "";
    for (const campo of ["area_ha", "altura_entrada_cm", "altura_saida_cm", "capacidade_aguas_ua_ha", "capacidade_seca_ua_ha"]) {
      f[campo].value = p[campo] == null ? "" : String(p[campo]).replace(".", ",");
    }
    if (p.area_gps_ha != null) f.area_ha.value = ""; // tinha GPS: vazio = a área do GPS
    formPiquete.querySelector(".pastos-mais").open = !!(p.data_plantio || p.altura_entrada_cm || p.capacidade_aguas_ua_ha || p.observacoes);
  }
  cerca = Array.isArray(p?.contorno) ? p.contorno.map((x) => [...x]) : [];
  precisoes = p?.precisao_gps_m != null ? cerca.map(() => Number(p.precisao_gps_m)) : [];
  areaAutomatica = null;
  preencherModulos(p?.modulo || "");
  f.data_plantio.max = hojeIso();
  $("erroPiquete").hidden = true;
  mostrarMetas();
  desenharCerca();
  formPiquete.hidden = false;
  $("btnNovoPiquete").hidden = true;
  irPara(formPiquete, { behavior: "smooth", block: "start" });
}

function fecharPiquete() {
  pararCerca();
  formPastejo.hidden = true;
  formPiquete.hidden = true;
  $("btnNovoPiquete").hidden = !copia?.pode_lancar;
}

$("btnNovoPiquete").addEventListener("click", () => abrirPiquete(null));
$("btnCancelarPiquete").addEventListener("click", () => {
  if (andando() || cerca.length) {
    if (!confirm("Sair sem salvar? O desenho da cerca será perdido.")) return;
  }
  fecharPiquete();
});
formPiquete.elements.forrageira.addEventListener("change", mostrarMetas);
formPiquete.elements.modulo_lista.addEventListener("change", (e) => {
  $("campoModuloNovo").hidden = e.target.value !== "__novo";
  if (e.target.value === "__novo") formPiquete.elements.modulo.focus();
});

function desenharCerca() {
  const area = areaHa(cerca);
  const media = precisoes.length ? precisoes.reduce((s, v) => s + v, 0) / precisoes.length : null;
  $("btnApagarCerca").hidden = !cerca.length || andando();
  $("btnMarcarCanto").hidden = !andando();
  $("btnAndarCerca").textContent = andando() ? "⏸ Parar" : cerca.length ? "🚶 Continuar andando" : "🚶 Andar a cerca";
  $("btnAndarCerca").classList.toggle("gravando", andando());
  if (!andando() && !cerca.length) {
    $("cercaSituacao").textContent = "";
    $("cercaDesenho").innerHTML = "";
    return;
  }
  $("cercaSituacao").textContent = `${cerca.length} ponto(s)` +
    (area != null ? ` · área ≈ ${n(area, 2)} ha` : " · faltam pontos para fechar a área") +
    (media != null ? ` · GPS ± ${n(media, 0)} m${media > 15 ? " ⚠️ impreciso: a área pode ter erro" : ""}` : "");
  if (cerca.length >= 2) {
    const L = 320;
    const A = 200;
    const [pts] = projetar([cerca], L, A, 10).contornos;
    const linha = pts.map((p) => p.join(",")).join(" ");
    const [ux, uy] = pts[pts.length - 1];
    $("cercaDesenho").innerHTML = `<svg viewBox="0 0 ${L} ${A}">
        ${cerca.length >= 3 ? `<polygon class="pq pq-pronto" points="${linha}"></polygon>` : `<polyline class="pq-linha" points="${linha}"></polyline>`}
        ${andando() ? `<circle class="pq-voce" cx="${ux}" cy="${uy}" r="5"></circle>` : ""}
      </svg>`;
  } else {
    $("cercaDesenho").innerHTML = "";
  }
  // a área do GPS vai para o campo enquanto a pessoa não digitar outra
  const campo = formPiquete.elements.area_ha;
  if (area != null && (campo.value === "" || campo.value === areaAutomatica)) {
    areaAutomatica = String(area).replace(".", ",");
    campo.value = areaAutomatica;
  }
}

function novoPonto(p, forcar = false) {
  const ponto = [Number(p.coords.latitude.toFixed(6)), Number(p.coords.longitude.toFixed(6))];
  const ultimo = cerca[cerca.length - 1];
  if (!forcar && ultimo && distanciaM(ultimo, ponto) < PASSO_M) return;
  if (forcar && ultimo && distanciaM(ultimo, ponto) < 1) return;
  cerca.push(ponto);
  precisoes.push(Math.round(p.coords.accuracy));
}

async function andarCerca() {
  if (andando()) {
    pararCerca();
    desenharCerca();
    return;
  }
  if (!("geolocation" in navigator)) {
    alert("Este navegador não tem GPS. Digite a área.");
    return;
  }
  try {
    travaTela = await navigator.wakeLock?.request("screen");
  } catch {
    travaTela = null; // sem trava: avisar para não deixar a tela apagar
  }
  $("cercaSituacao").textContent = "Esperando o GPS..." + (travaTela ? "" : " Não deixe a tela apagar.");
  vigia = navigator.geolocation.watchPosition(
    (p) => {
      if (!andando()) return;
      if (p.coords.accuracy > PRECISAO_MAXIMA) {
        ultimaBoa = null;
        $("cercaSituacao").textContent = `${cerca.length} ponto(s) · esperando o GPS melhorar (± ${Math.round(p.coords.accuracy)} m; precisa de ± ${PRECISAO_MAXIMA} m). Fique em lugar aberto.`;
        return;
      }
      ultimaBoa = p;
      novoPonto(p);
      desenharCerca();
    },
    (e) => {
      if (!andando()) return;
      if (e.code === 1) {
        // sem permissão: aí sim para
        pararCerca();
        desenharCerca();
        alert("O navegador não tem permissão para usar a localização.");
        return;
      }
      // sinal fraco (árvore, baixada) ou demora: continua esperando, não perde o que já marcou
      ultimaBoa = null;
      $("cercaSituacao").textContent = `${cerca.length} ponto(s) · 📡 GPS sem sinal agora: continue andando, ele volta sozinho.`;
    },
    { enableHighAccuracy: true, maximumAge: 0 }, // sem tempo-limite: parado num canto não é erro
  );
  desenharCerca();
}

function pararCerca() {
  if (andando()) navigator.geolocation.clearWatch(vigia);
  vigia = null;
  ultimaBoa = null;
  travaTela?.release?.().catch(() => {});
  travaTela = null;
}

$("btnAndarCerca").addEventListener("click", andarCerca);
$("btnMarcarCanto").addEventListener("click", () => {
  if (!ultimaBoa) {
    alert("O GPS ainda não está preciso aqui. Espere uns segundos.");
    return;
  }
  novoPonto(ultimaBoa, true);
  desenharCerca();
});
$("btnApagarCerca").addEventListener("click", () => {
  if (!confirm("Apagar o desenho da cerca?")) return;
  cerca = [];
  precisoes = [];
  if (formPiquete.elements.area_ha.value === areaAutomatica) formPiquete.elements.area_ha.value = "";
  areaAutomatica = null;
  desenharCerca();
});

formPiquete.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const erro = $("erroPiquete");
  const f = formPiquete.elements;
  const id = f.id.value ? Number(f.id.value) : null;
  const nome = f.nome.value.trim();
  const num = (campo) => numero(f[campo].value);
  const area = num("area_ha");
  const entrada = num("altura_entrada_cm");
  const saida = num("altura_saida_cm");
  const mesmoNome = (copia?.piquetes || []).some((p) => p.id !== id && p.nome.trim().toLowerCase() === nome.toLowerCase()) ||
    pendentes.some((i) => i.operacao === "piquete_salvar" && !i.dados.id && i.dados.nome.trim().toLowerCase() === nome.toLowerCase());
  const modulo = f.modulo_lista.value === "__novo" ? f.modulo.value.trim() : f.modulo_lista.value;
  let problema = "";
  if (andando()) problema = "Toque em ⏸ Parar antes de salvar.";
  else if (f.modulo_lista.value === "__novo" && !modulo) problema = "Digite o nome do módulo novo (ou escolha outro).";
  else if (!nome) problema = "Dê o nome do piquete.";
  else if (mesmoNome) problema = `Já existe um piquete chamado "${nome}".`;
  else if (cerca.length && cerca.length < 3) problema = "O desenho tem menos de 3 pontos: ande mais ou apague o desenho.";
  else if (area == null && cerca.length < 3) problema = "Digite a área (ha) ou ande a cerca com o GPS.";
  else if (area != null && (Number.isNaN(area) || area <= 0 || area > 5000)) problema = "Área: um número maior que 0 (em hectares).";
  else if ([entrada, saida].some((v) => v != null && (Number.isNaN(v) || v <= 0 || v > 300))) problema = "Alturas em cm, de 1 a 300.";
  else if (entrada != null && saida != null && saida >= entrada) problema = "A altura de saída precisa ser menor que a de entrada.";
  else if (f.data_plantio.value > hojeIso()) problema = "A data do plantio está no futuro.";
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const media = precisoes.length ? Math.round((precisoes.reduce((s, v) => s + v, 0) / precisoes.length) * 10) / 10 : null;
  const usarGps = cerca.length >= 3 && (area == null || f.area_ha.value === areaAutomatica);
  const dados = {
    ...(id ? { id } : {}),
    nome,
    modulo: modulo || null,
    forrageira: f.forrageira.value || null,
    data_plantio: f.data_plantio.value || null,
    area_ha: usarGps ? null : area, // vazio + contorno = o banco usa a área do GPS
    contorno: cerca.length >= 3 ? cerca : null,
    precisao_gps_m: cerca.length >= 3 ? media : null,
    altura_entrada_cm: entrada,
    altura_saida_cm: saida,
    capacidade_aguas_ua_ha: num("capacidade_aguas_ua_ha"),
    capacidade_seca_ua_ha: num("capacidade_seca_ua_ha"),
    observacoes: f.observacoes.value.trim() || null,
  };
  const ha = usarGps ? areaHa(cerca) : area;
  const resumo = `${id ? "✏️ Corrigir o" : "🌱 Novo piquete:"} ${nome} (${n(ha, 2)} ha${usarGps ? " pelo GPS" : ""})`;
  await lancar(ctx.fazenda(), "piquete_salvar", dados, resumo);
  cerca = [];
  precisoes = [];
  fecharPiquete();
  await depois("okPastos");
}));

// ---------- Pastejo (F4d3) ----------

function desenharHistorico(p, hist, medicoes) {
  const pode = copia.pode_lancar;
  const anulando = new Set(pendentes.filter((i) => i.operacao === "altura_anular").map((i) => i.dados.id));
  const alturas = medicoes.slice(0, 10).map((x) => `<div><p><b>📏 ${dataBr(x.data_medicao)}</b> · ${n(x.altura_cm, 0)} cm${x.pontos ? ` (média de ${x.pontos} pontos)` : ""}</p>
      ${x.observacoes ? `<p class="animal-cat">${escapar(x.observacoes)}</p>` : ""}
      ${anulando.has(x.id) ? `<p class="animal-cat">⏳ anulação esperando subir</p>`
        : pode ? `<div class="san-botoes"><button type="button" class="link" data-altura-anular="${x.id}">Anular medição</button></div>` : ""}</div>`);
  return `<div class="pastejo-hist">${alturas.join("")}${hist.slice(0, 10).map((x) => {
    const l = lote(x.lote_id);
    const dias = diasEntre(x.entrada, x.saida || copia.hoje);
    const periodo = x.saida ? `${dataBr(x.entrada)} → ${dataBr(x.saida)} (${dias} dia(s))` : `desde ${dataBr(x.entrada)} (${dias} dia(s), ainda lá)`;
    const alturas = [x.altura_entrada_cm != null ? `entrou ${n(x.altura_entrada_cm, 0)} cm` : "",
      x.altura_saida_cm != null ? `saiu ${n(x.altura_saida_cm, 0)} cm` : x.saida ? "saída sem altura" : ""].filter(Boolean).join(", ");
    const lot = Number(x.ua) / Number(p.area_ha);
    const alertas = (x.alertas || []).map((t) => `<p class="animal-alerta">⚠️ ${escapar(t)}</p>`).join("");
    const naFila = pastejoNaFila(x.id);
    const botoes = pode && !naFila ? [
      x.saida && x.altura_saida_cm == null ? `<button type="button" class="link" data-pastejo-completar="${x.id}">📏 Pôr a altura de saída</button>` : "",
      maisRecenteDoLote(x.lote_id)?.id === x.id ? `<button type="button" class="link" data-pastejo-anular="${x.id}">Anular</button>` : "",
    ].join("") : "";
    return `<div><p><b>${escapar(l?.nome || `lote nº ${x.lote_id}`)}</b> · ${periodo}</p>
      <p class="animal-cat">${x.animais} animal(is), ${n(x.ua, 2)} UA = ${n(lot, 2)} UA/ha${x.pesos_estimados ? ` (≈ ${x.pesos_estimados} peso(s) estimado(s))` : ""}${alturas ? ` · ${alturas}` : ""}${x.fechado_automatico ? " · fechado quando o lote foi para outro piquete" : ""}</p>
      ${alertas}${naFila ? `<p class="animal-cat">⏳ mudança esperando subir</p>` : ""}${botoes ? `<div class="san-botoes">${botoes}</div>` : ""}</div>`;
  }).join("")}</div>`;
}

const formPastejo = $("formPastejo");
const TITULO_PASTEJO = {
  entrada: "🐄 Entrada de lote no piquete",
  saida: "🚪 Saída do lote",
  completar: "📏 Altura de saída",
  altura: "📏 Medir a altura do capim",
};

function abrirPastejo(tipo, { piquete: piqueteId = null, lote: loteId = null, pastejo: pastejoId = null } = {}) {
  fecharPiquete();
  formPastejo.reset();
  const f = formPastejo.elements;
  f.tipo.value = tipo;
  $("tituloPastejo").textContent = TITULO_PASTEJO[tipo];
  $("campoPastejoPiquete").hidden = !(tipo === "entrada" || tipo === "altura");
  $("campoPastejoLote").hidden = tipo !== "entrada";
  $("campoPastejoAberto").hidden = !(tipo === "saida" || tipo === "completar");
  $("campoPastejoPontos").hidden = tipo !== "altura";
  $("campoPastejoObs").hidden = tipo !== "entrada";
  f.data.closest("label").hidden = tipo === "completar";
  $("rotuloAltura").textContent = {
    entrada: "Altura do capim na entrada (cm, opcional)",
    saida: "Altura que ficou, o resíduo (cm, opcional)",
    completar: "Altura que ficou, o resíduo (cm)",
    altura: "Altura média do capim (cm)",
  }[tipo];
  f.piquete.innerHTML = copia.piquetes.map((p) => `<option value="${p.id}">${escapar(p.nome)}</option>`).join("");
  if (piqueteId) f.piquete.value = String(piqueteId);
  // lotes com animais (o banco recusa lote vazio)
  const lotes = copia.lotes.filter((l) => l.animais || l.id === loteId);
  f.lote.innerHTML = `<option value="">— escolha o lote —</option>` +
    lotes.map((l) => `<option value="${l.id}">${escapar(l.nome)} (${l.animais || 0} animal(is))</option>`).join("");
  if (loteId) f.lote.value = String(loteId);
  // pastejos: abertos (saída) ou o escolhido (completar a altura)
  const opcoes = tipo === "completar" ? [pastejo(pastejoId)]
    : (copia.pastejos || []).filter((x) => !x.saida && !pastejoNaFila(x.id) && (!piqueteId || x.piquete_id === piqueteId));
  f.pastejo.innerHTML = opcoes.map((x) =>
    `<option value="${x.id}">${escapar(lote(x.lote_id)?.nome || `lote nº ${x.lote_id}`)} no ${escapar(piquete(x.piquete_id)?.nome || "?")} (desde ${dataBr(x.entrada)})</option>`).join("");
  f.data.value = hojeIso();
  f.data.max = hojeIso();
  $("erroPastejo").hidden = true;
  desenharPrevia();
  formPastejo.hidden = false;
  irPara(formPastejo, { behavior: "smooth", block: "start" });
}

function fecharPastejo() {
  formPastejo.hidden = true;
}

// lote com entrada em piquete ainda na fila: a "foto" do aparelho está velha
const loteComEntradaNaFila = (loteId) => pendentes.some((i) => i.operacao === "pastejo_entrada" && i.dados.lote_id === loteId);

// Prévia: o que o banco vai dizer, calculado com a cópia do aparelho.
function desenharPrevia() {
  const f = formPastejo.elements;
  const tipo = f.tipo.value;
  const altura = numero(f.altura_cm.value);
  const linhas = [];
  const aviso = (t) => linhas.push(`<p class="animal-alerta">⚠️ ${t}</p>`);
  const info = (t) => linhas.push(`<p class="animal-cat">${t}</p>`);
  $("pastejoAnterior").hidden = true;
  if (tipo === "entrada" || tipo === "altura") {
    const p = piquete(Number(f.piquete.value));
    const s = p && situacao(p.id);
    if (p && s?.meta_entrada_cm != null) info(`Meta do ${escapar(p.nome)}: entrar com ${n(s.meta_entrada_cm, 0)} cm e tirar com ${n(s.meta_saida_cm, 0)} cm.`);
    if (p && altura != null && !Number.isNaN(altura) && s?.meta_entrada_cm != null) {
      const meta = Number(s.meta_entrada_cm);
      if (altura < meta * 0.9) aviso(`${n(altura, 0)} cm: abaixo da meta de entrada. ${tipo === "entrada" ? "Entrar agora tira o capim antes da hora." : "Ainda não está pronto."}`);
      else if (altura > meta * 1.2) aviso(`${n(altura, 0)} cm: passou do ponto (o capim fica fibroso e cai o valor nutritivo).`);
      else if (tipo === "altura") linhas.push(`<p class="pastos-agora pq-txt-pronto">✅ Pronto para entrar.</p>`);
    }
    if (tipo === "entrada" && p) {
      const l = lote(Number(f.lote.value));
      const outros = abertosDo(p.id).filter((x) => x.lote_id !== l?.id);
      if (outros.length) aviso(`Já tem lote neste piquete (${outros.map((x) => escapar(lote(x.lote_id)?.nome || "?")).join(", ")}).`);
      if (s && !s.lotes_no_piquete && s.dias_descanso != null) {
        const pouco = copia.aguas && s.descanso_dias && s.dias_descanso < s.descanso_dias * 0.8;
        (pouco ? aviso : info)(`Descanso de ${s.dias_descanso} dia(s)${s.descanso_dias ? ` (sugerido nas águas: ${s.descanso_dias})` : ""}.`);
      }
      if (l) {
        const ua = Number(l.ua_total || 0);
        info(`${escapar(l.nome)}: ${l.animais} animal(is), ${n(ua, 2)} UA → lotação no piquete <b>${n(ua / Number(p.area_ha), 2)} UA/ha</b> (${n(p.area_ha, 2)} ha)${l.pesos_estimados ? ` · ≈ ${l.pesos_estimados} peso(s) estimado(s) pela categoria` : ""}.`);
        if (loteComEntradaNaFila(l.id)) {
          info("⏳ Este lote tem uma entrada esperando subir: o banco fecha o piquete anterior sozinho.");
        } else if (l.pastejo_aberto && l.pastejo_aberto.piquete_id !== p.id) {
          $("pastejoAnterior").hidden = false;
          $("pastejoAnteriorTexto").textContent = `O lote ${l.nome} está no ${piquete(l.pastejo_aberto.piquete_id)?.nome || "?"} desde ${dataBr(l.pastejo_aberto.entrada)}: ele sai de lá na mesma data.`;
        }
      }
    }
  }
  if (tipo === "saida" || tipo === "completar") {
    const x = pastejo(Number(f.pastejo.value));
    if (x) {
      const s = situacao(x.piquete_id);
      const ate = tipo === "completar" ? x.saida : f.data.value || hojeIso();
      const dias = diasEntre(x.entrada, ate);
      if (s?.meta_saida_cm != null) info(`Resíduo do ${escapar(piquete(x.piquete_id)?.nome || "?")}: ${n(s.meta_saida_cm, 0)} cm.`);
      if (tipo === "saida") {
        if (dias > 7) aviso(`${dias} dias no piquete: com mais de 7 já não é rotacionado (o capim rebrota e é comido de novo).`);
        else if (dias > 3) aviso(`${dias} dias no piquete (o ideal é até 3).`);
        else info(`${dias} dia(s) no piquete.`);
      }
      if (altura != null && !Number.isNaN(altura) && s?.meta_saida_cm != null) {
        const meta = Number(s.meta_saida_cm);
        if (altura < meta * 0.9) aviso(`${n(altura, 0)} cm: abaixo do resíduo, o capim foi rapado e demora a rebrotar.`);
        else if (altura > meta * 1.3) aviso(`${n(altura, 0)} cm: acima do resíduo, sobrou capim.`);
      }
    }
  }
  $("pastejoPrevia").innerHTML = linhas.join("");
}

formPastejo.addEventListener("input", desenharPrevia);
formPastejo.addEventListener("change", desenharPrevia);
$("btnCancelarPastejo").addEventListener("click", fecharPastejo);

formPastejo.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formPastejo.elements;
  const tipo = f.tipo.value;
  const altura = numero(f.altura_cm.value);
  const data = f.data.value;
  const alturaRuim = (v) => v != null && (Number.isNaN(v) || v <= 0 || v > 300);
  let problema = "";
  if (tipo !== "completar" && !data) problema = "Informe a data.";
  else if (tipo !== "completar" && data > hojeIso()) problema = "A data não pode ser no futuro.";
  else if (alturaRuim(altura)) problema = "Altura em cm, de 1 a 300.";
  else if ((tipo === "altura" || tipo === "completar") && altura == null) problema = "Informe a altura (cm).";
  const p = piquete(Number(f.piquete.value));
  const l = lote(Number(f.lote.value));
  const x = pastejo(Number(f.pastejo.value));
  const alturaAnterior = numero(f.altura_anterior_cm.value);
  const anteriorVisivel = !$("pastejoAnterior").hidden;
  if (!problema && tipo === "entrada") {
    if (!p) problema = "Escolha o piquete.";
    else if (!l) problema = "Escolha o lote.";
    else if (l.pastejo_aberto?.piquete_id === p.id && !loteComEntradaNaFila(l.id)) problema = `O lote ${l.nome} já está neste piquete.`;
    else if (l.pastejo_aberto && data < l.pastejo_aberto.entrada) problema = `O lote ${l.nome} entrou no piquete atual em ${dataBr(l.pastejo_aberto.entrada)}: a data precisa ser depois.`;
    else if (anteriorVisivel && alturaRuim(alturaAnterior)) problema = "Altura do piquete anterior em cm, de 1 a 300.";
  }
  if (!problema && tipo === "altura" && !p) problema = "Escolha o piquete.";
  if (!problema && (tipo === "saida" || tipo === "completar")) {
    if (!x) problema = "Escolha o lote que sai.";
    else if (tipo === "saida" && data < x.entrada) problema = `A saída não pode ser antes da entrada (${dataBr(x.entrada)}).`;
  }
  const pontos = numero(f.pontos.value);
  if (!problema && tipo === "altura" && pontos != null && (!Number.isInteger(pontos) || pontos < 1 || pontos > 500)) problema = "Pontos: um número inteiro.";
  if (problema) {
    $("erroPastejo").textContent = problema;
    $("erroPastejo").hidden = false;
    return;
  }
  const faz = ctx.fazenda();
  const cm = altura != null ? ` (${n(altura, 0)} cm)` : "";
  if (tipo === "entrada") {
    // o lote estava noutro piquete e a pessoa disse a altura que ficou: a saída de lá vai antes
    if (anteriorVisivel && alturaAnterior != null) {
      const ant = piquete(l.pastejo_aberto.piquete_id);
      await lancar(faz, "pastejo_saida", { pastejo_id: l.pastejo_aberto.pastejo_id, data, altura_cm: alturaAnterior },
        `🚪 ${l.nome} sai do ${ant?.nome || "?"} em ${dataBr(data)} (${n(alturaAnterior, 0)} cm)`);
    }
    await lancar(faz, "pastejo_entrada",
      { piquete_id: p.id, lote_id: l.id, data, altura_cm: altura, observacoes: f.observacoes.value.trim() || null },
      `🐄 ${l.nome} entra no ${p.nome} em ${dataBr(data)}${cm}`);
  } else if (tipo === "saida") {
    await lancar(faz, "pastejo_saida", { pastejo_id: x.id, data, altura_cm: altura },
      `🚪 ${lote(x.lote_id)?.nome || "Lote"} sai do ${piquete(x.piquete_id)?.nome || "?"} em ${dataBr(data)}${cm}`);
  } else if (tipo === "completar") {
    await lancar(faz, "pastejo_saida", { pastejo_id: x.id, altura_cm: altura },
      `📏 Altura de saída do ${piquete(x.piquete_id)?.nome || "?"} (${dataBr(x.saida)}): ${n(altura, 0)} cm`);
  } else {
    await lancar(faz, "altura_medir", { piquete_id: p.id, data, altura_cm: altura, pontos },
      `📏 ${p.nome}: ${n(altura, 0)} cm em ${dataBr(data)}`);
  }
  fecharPastejo();
  await depois("okPastos");
}));

const anularPastejo = umDeCadaVez(async (id) => {
  const x = pastejo(id);
  const l = lote(x.lote_id);
  const p = piquete(x.piquete_id);
  const motivo = prompt(`Anular a entrada do ${l?.nome || "lote"} no ${p?.nome || "piquete"} em ${dataBr(x.entrada)}?` +
    `\nSe ela fechou o piquete anterior do lote, ele volta a ficar aberto.\n\nMotivo:`);
  if (motivo == null) return;
  if (!motivo.trim()) {
    alert("Diga o motivo.");
    return;
  }
  await lancar(ctx.fazenda(), "pastejo_anular", { pastejo_id: id, motivo: motivo.trim() },
    `↩️ Anular: ${l?.nome || "lote"} no ${p?.nome || "?"} (entrada ${dataBr(x.entrada)})`);
  await depois("okPastos");
});

const anularMedicao = umDeCadaVez(async (id) => {
  const x = medicao(id);
  const p = piquete(x.piquete_id);
  const motivo = prompt(`Anular a medição de ${n(x.altura_cm, 0)} cm do ${p?.nome || "piquete"} em ${dataBr(x.data_medicao)}?\nEla fica guardada como anulada.\n\nMotivo (ex.: lançada em dobro, altura errada):`);
  if (motivo == null) return;
  if (!motivo.trim()) {
    alert("Diga o motivo.");
    return;
  }
  await lancar(ctx.fazenda(), "altura_anular", { id, motivo: motivo.trim() },
    `↩️ Anular medição de ${n(x.altura_cm, 0)} cm do ${p?.nome || "?"} (${dataBr(x.data_medicao)})`);
  await depois("okPastos");
});

// ---------- 🐮 Lotes ----------

const loteDoAnimal = () => {
  const mapa = new Map();
  for (const l of copia?.lotes || []) for (const a of l.animais_ids || []) mapa.set(a.animal_id, l);
  return mapa;
};

function desenharLotes() {
  const caixa = $("lotesLista");
  if (!copia) {
    caixa.innerHTML = "";
    return;
  }
  const pode = copia.pode_lancar;
  const nome = new Map(animais.map((a) => [a.animal_id, ctx.rotulo(a)]));
  const espera = pendentes.filter((i) => i.operacao.startsWith("lote_"));
  const linhas = copia.lotes.map((l) => {
    const onde = l.pastejo_aberto ? piquete(l.pastejo_aberto.piquete_id) : null;
    const bichos = (l.animais_ids || []).map((a) => escapar(nome.get(a.animal_id) || `nº ${a.animal_id}`));
    return `<div class="animal">
        <div class="animal-linha"><strong>${escapar(l.nome)}</strong><span class="animal-cat">${escapar(l.finalidade || "")}</span></div>
        <span class="animal-cat">${l.animais || 0} animal(is) · ${n(l.ua_total, 2)} UA${l.peso_medio_kg != null ? ` · peso médio ${n(l.peso_medio_kg, 0)} kg` : ""}${l.pesos_estimados ? ` (≈ ${l.pesos_estimados} estimado(s) pela categoria)` : ""}</span>
        <p class="pastos-agora">${onde ? `📍 No ${escapar(onde.nome)} desde ${dataBr(l.pastejo_aberto.entrada)}` : "📍 Sem piquete registrado"}</p>
        ${bichos.length ? `<p class="animal-cat">${bichos.join(", ")}</p>` : ""}
        ${pode ? `<div class="san-botoes">
          ${l.animais ? `<button type="button" class="link" data-lote-pastejo="${l.id}">🌱 Levar ao piquete</button>` : ""}
          <button type="button" class="link" data-lote-mover="${l.id}">🔀 Pôr animais aqui</button>
          <button type="button" class="link" data-lote-corrigir="${l.id}">Corrigir</button>
          ${!l.animais ? `<button type="button" class="link" data-lote-inativar="${l.id}">Inativar</button>` : ""}</div>` : ""}
      </div>`;
  });
  const semLote = animais.filter((a) => !loteDoAnimal().has(a.animal_id)).length;
  if (copia.lotes.length && semLote) linhas.push(`<p class="animal-cat">${semLote} animal(is) ativo(s) sem lote.</p>`);
  if (!copia.lotes.length) linhas.push(`<p class="animal-cat">Nenhum lote.${pode ? " Toque em ➕ Novo lote." : ""}</p>`);
  if (espera.length) linhas.push(`<p class="animal-cat">⏳ Esperando subir: ${espera.map((i) => escapar(i.resumo)).join("; ")}. Os números acima mudam depois da sincronização.</p>`);
  caixa.innerHTML = linhas.join("");
}

const formLote = $("formLote");
function abrirLote(l) {
  fecharMover();
  formLote.reset();
  formLote.elements.id.value = l?.id ?? "";
  formLote.elements.nome.value = l?.nome ?? "";
  formLote.elements.finalidade.value = l?.finalidade ?? "";
  $("tituloLote").textContent = l ? `Corrigir o lote ${l.nome}` : "Novo lote";
  $("erroLote").hidden = true;
  formLote.hidden = false;
  irPara(formLote, { behavior: "smooth", block: "start" });
}
$("btnNovoLote").addEventListener("click", () => abrirLote(null));
$("btnCancelarLote").addEventListener("click", () => (formLote.hidden = true));

formLote.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formLote.elements;
  const id = f.id.value ? Number(f.id.value) : null;
  const nome = f.nome.value.trim();
  const repetido = (copia?.lotes || []).some((l) => l.id !== id && l.nome.trim().toLowerCase() === nome.toLowerCase());
  const problema = !nome ? "Dê o nome do lote." : repetido ? `Já existe um lote chamado "${nome}".` : "";
  if (problema) {
    $("erroLote").textContent = problema;
    $("erroLote").hidden = false;
    return;
  }
  await lancar(ctx.fazenda(), "lote_salvar", { ...(id ? { id } : {}), nome, finalidade: f.finalidade.value.trim() || null },
    `${id ? "✏️ Corrigir o lote" : "🐮 Novo lote:"} ${nome}`);
  formLote.hidden = true;
  await depois("okLotes");
}));

$("lotesLista").addEventListener("click", async (e) => {
  const d = e.target.dataset || {};
  const lote = (id) => copia.lotes.find((l) => l.id === Number(id));
  if (d.lotePastejo) abrirPastejo("entrada", { lote: Number(d.lotePastejo) });
  if (d.loteMover) abrirMover(Number(d.loteMover));
  if (d.loteCorrigir) abrirLote(lote(d.loteCorrigir));
  if (d.loteInativar) {
    const l = lote(d.loteInativar);
    const motivo = prompt(`Inativar o lote ${l.nome}? O histórico fica guardado.\n\nMotivo:`);
    if (motivo == null) return;
    if (!motivo.trim()) {
      alert("Diga o motivo.");
      return;
    }
    await lancar(ctx.fazenda(), "lote_inativar", { id: l.id, motivo: motivo.trim() }, `🚫 Inativar o lote ${l.nome}`);
    await depois("okLotes");
  }
});

// Mover animais: escolhe o lote de destino, a data e os animais (com filtro, como na Sanidade).
const formMover = $("formMover");
const marcados = new Set();

function abrirMover(destino) {
  formLote.hidden = true;
  const f = formMover.elements;
  f.lote.innerHTML = copia.lotes.map((l) => `<option value="${l.id}">${escapar(l.nome)}</option>`).join("") +
    `<option value="sem">— tirar do lote (fica sem lote) —</option>`;
  if (destino) f.lote.value = String(destino);
  const cats = ctx.ORDEM.filter((k) => animais.some((a) => a.categoria === k));
  f.filtro.innerHTML = `<option value="">Todos os ativos</option><option value="sem">Sem lote</option>` +
    copia.lotes.map((l) => `<option value="lote:${l.id}">No lote ${escapar(l.nome)}</option>`).join("") +
    cats.map((k) => `<option value="${k}">${ctx.CATEGORIAS[k]}</option>`).join("");
  if (!f.data.value) f.data.value = hojeIso();
  f.data.max = hojeIso();
  marcados.clear();
  $("erroMover").hidden = true;
  desenharMover();
  formMover.hidden = false;
  $("btnMoverAnimais").hidden = true;
  irPara(formMover, { behavior: "smooth", block: "start" });
}

function fecharMover() {
  formMover.hidden = true;
  $("btnMoverAnimais").hidden = !copia?.pode_lancar || !copia?.lotes.length;
}

function desenharMover() {
  const filtro = formMover.elements.filtro.value;
  const lotes = loteDoAnimal();
  const lista = [...animais]
    .sort((a, b) => ctx.ORDEM.indexOf(a.categoria) - ctx.ORDEM.indexOf(b.categoria) || ctx.rotulo(a).localeCompare(ctx.rotulo(b), "pt-BR"))
    .filter((a) => !filtro || (filtro === "sem" ? !lotes.has(a.animal_id)
      : filtro.startsWith("lote:") ? lotes.get(a.animal_id)?.id === Number(filtro.slice(5)) : a.categoria === filtro));
  $("moverLista").innerHTML = lista.length
    ? lista.map((a) => `<label class="marcar"><input type="checkbox" name="animal" value="${a.animal_id}"${marcados.has(a.animal_id) ? " checked" : ""}>
        ${escapar(ctx.rotulo(a))} <span class="animal-cat">${ctx.CATEGORIAS[a.categoria] || a.categoria} · ${lotes.has(a.animal_id) ? escapar(lotes.get(a.animal_id).nome) : "sem lote"}</span></label>`).join("")
    : `<p class="animal-cat">Nenhum animal.</p>`;
  $("moverContagem").textContent = `${marcados.size} marcado(s)`;
}

$("btnMoverAnimais").addEventListener("click", () => abrirMover(null));
$("btnCancelarMover").addEventListener("click", fecharMover);
formMover.addEventListener("change", (e) => {
  if (e.target.name === "animal") {
    const id = Number(e.target.value);
    if (e.target.checked) marcados.add(id); else marcados.delete(id);
    $("moverContagem").textContent = `${marcados.size} marcado(s)`;
  }
  if (e.target.name === "filtro") desenharMover();
});
formMover.addEventListener("click", (e) => {
  const acao = e.target.dataset?.moverMarcar;
  if (!acao) return;
  for (const caixa of $("moverLista").querySelectorAll("input[name=animal]")) {
    caixa.checked = acao === "todos";
    if (caixa.checked) marcados.add(Number(caixa.value)); else marcados.delete(Number(caixa.value));
  }
  $("moverContagem").textContent = `${marcados.size} marcado(s)`;
});

formMover.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formMover.elements;
  const destino = f.lote.value === "sem" ? null : Number(f.lote.value);
  let problema = "";
  if (!marcados.size) problema = "Marque pelo menos um animal.";
  else if (!f.data.value) problema = "Informe a data.";
  else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";
  if (problema) {
    $("erroMover").textContent = problema;
    $("erroMover").hidden = false;
    return;
  }
  const lote = copia.lotes.find((l) => l.id === destino);
  const ids = [...marcados];
  const quem = ids.length === 1 ? ctx.rotulo(animais.find((a) => a.animal_id === ids[0])) : `${ids.length} animais`;
  await lancar(ctx.fazenda(), "lote_mover", { lote_id: destino, animais: ids, data: f.data.value },
    `🔀 ${quem} → ${lote ? `lote ${lote.nome}` : "sem lote"} em ${dataBr(f.data.value)}`);
  marcados.clear();
  fecharMover();
  await depois("okLotes");
}));

// Depois de pôr na fila: avisa, redesenha (⏳) e sobe se houver internet.
async function depois(idOk) {
  const ok = $(idOk);
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await redesenhar();
  await ctx.depoisDeLancar();
  if (navigator.onLine) ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
}
