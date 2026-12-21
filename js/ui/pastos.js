// Minha Fazenda: pastos e piquetes (etapa F4d2, scripts 65 a 68).
// - 🌱 Pastos: mapa simples dos contornos (sem satélite, funciona sem internet), colorido pela
//   situação; lista dos piquetes; cadastro/correção do piquete, com a área digitada ou medida
//   ANDANDO A CERCA com o GPS.
// - 🐮 Lotes de manejo: lotes com os animais, UA e onde estão; criar, corrigir, inativar e
//   mover animais entre lotes.
// Tudo entra na fila (sincronizar.lancar) e sobe pelo executar_app: funciona sem internet.
// O que ainda está na fila aparece com ⏳ (piquete/lote novo só pode ser usado depois de subir).
import { $, escapar, numero } from "./comum.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { sessao } from "../fazenda/api.js";
import { areaHa, distanciaM, projetar, centro } from "../fazenda/geo.js";

const OPERACOES = new Set(["piquete_salvar", "piquete_inativar", "lote_salvar", "lote_inativar", "lote_mover"]);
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

export function ligarPastos(opcoes) {
  ctx = opcoes;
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
        ${espera.length ? `<p class="animal-cat">⏳ ${espera.map((i) => escapar(i.resumo)).join("; ")}</p>` : ""}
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
  item.scrollIntoView({ behavior: "smooth", block: "center" });
  item.classList.add("destaque");
  setTimeout(() => item.classList.remove("destaque"), 2000);
});

$("pastosLista").addEventListener("click", async (e) => {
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
  formPiquete.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fecharPiquete() {
  pararCerca();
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

formPiquete.addEventListener("submit", async (e) => {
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
  formLote.scrollIntoView({ behavior: "smooth", block: "start" });
}
$("btnNovoLote").addEventListener("click", () => abrirLote(null));
$("btnCancelarLote").addEventListener("click", () => (formLote.hidden = true));

formLote.addEventListener("submit", async (e) => {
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
});

$("lotesLista").addEventListener("click", async (e) => {
  const d = e.target.dataset || {};
  const lote = (id) => copia.lotes.find((l) => l.id === Number(id));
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
  formMover.scrollIntoView({ behavior: "smooth", block: "start" });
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

formMover.addEventListener("submit", async (e) => {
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
});

// Depois de pôr na fila: avisa, redesenha (⏳) e sobe se houver internet.
async function depois(idOk) {
  const ok = $(idOk);
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await redesenhar();
  await ctx.depoisDeLancar();
  if (navigator.onLine) ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
}
