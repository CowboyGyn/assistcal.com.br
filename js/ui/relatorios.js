// Minha Fazenda: cartão 📑 Relatórios (montador sem SQL; a cozinha é js/fazenda/relatorio.js).
// Escolhe um modelo pronto (ou um guardado neste aparelho) ou monta do zero: assunto, colunas,
// filtros e ordem; mostra a prévia com soma e média e baixa a planilha (CSV que o Excel abre).
// Usa só as cópias do aparelho: funciona sem internet. Quem chama: fazenda.js (desenharRelatorios
// a cada redesenho; esconderRelatorios sem fazenda).
import { $, escapar } from "./comum.js";
import { ASSUNTOS, OPERACOES, PRONTOS, montarLinhas, aplicar, totais, formatar, paraCsv } from "../fazenda/relatorio.js";
import { chamar } from "../fazenda/api.js";

const GUARDADOS = "minha-fazenda:relatorios"; // modelos da pessoa, neste aparelho
const MOSTRAR = 200; // linhas na prévia (a planilha leva todas)
const SEM_VALOR = ["vazio", "preenchido", "sim", "nao"];

let copias = null; // { rebanho, historico, pastos, gastos, plano } = os "valor" das cópias
let quando = null; // data da cópia mais velha usada
let financeiro = false;
let modelo = null; // { assunto, colunas, filtros, ordem, tipos }
let escolhido = ""; // valor do #relModelo
let alterado = ""; // nome do modelo pronto que a pessoa mudou (continua aparecendo como "✏️ nome (alterado)")
let ligado = false;

const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
const lerGuardados = () => {
  try {
    return JSON.parse(localStorage.getItem(GUARDADOS)) || [];
  } catch {
    return [];
  }
};
const defs = () => ASSUNTOS[modelo.assunto].colunas;
const def = (id) => defs().find((c) => c.id === id);
const assuntosPermitidos = () => Object.entries(ASSUNTOS).filter(([, a]) => !a.financeiro || financeiro);

function doZero(assunto) {
  return { assunto, colunas: ASSUNTOS[assunto].colunas.filter((c) => c.padrao).map((c) => c.id), filtros: [], ordem: [] };
}

// "@inicio_ano" dos prontos vira a data de verdade no campo
function copiaDoModelo(m) {
  const hoje = hojeIso();
  const resolver = (v) => (v === "@inicio_ano" ? `${hoje.slice(0, 4)}-01-01` : v === "@hoje" ? hoje : v);
  return {
    assunto: m.assunto, colunas: [...m.colunas], tipos: m.tipos ? [...m.tipos] : undefined,
    filtros: (m.filtros || []).map((f) => ({ ...f, valor: resolver(f.valor ?? ""), valor2: resolver(f.valor2 ?? "") })),
    ordem: (m.ordem || []).map((o) => ({ ...o })),
  };
}

export function desenharRelatorios(c) {
  const v = (x) => x?.valor ?? null;
  copias = { rebanho: v(c.rebanho), historico: v(c.historico), pastos: v(c.pastos), gastos: v(c.gastos), plano: v(c.plano) };
  financeiro = !!copias.gastos?.financeiro;
  const datas = [c.rebanho, c.historico].map((x) => x?.em).filter(Boolean).sort();
  quando = datas[0] ?? null;
  $("fazendaRelatorios").hidden = !copias.rebanho;
  $("relSql").hidden = !c.cadastros?.valor?.admin; // consulta SQL: só o admin (script 78)
  if (!copias.rebanho) return;
  if (!ligado) ligar();
  if (!modelo || (ASSUNTOS[modelo.assunto].financeiro && !financeiro)) modelo = doZero("animais");
  preencherModelos();
  desenharTudo();
}

export function esconderRelatorios() {
  $("fazendaRelatorios").hidden = true;
}

// ---------- listas de escolha ----------
function preencherModelos() {
  const prontos = PRONTOS.map((p, i) => ({ p, i })).filter(({ p }) => !ASSUNTOS[p.assunto].financeiro || financeiro);
  const meus = lerGuardados().map((p, i) => ({ p, i })).filter(({ p }) => ASSUNTOS[p.assunto] && (!ASSUNTOS[p.assunto].financeiro || financeiro));
  $("relModelo").innerHTML = `<option value="">— montar do zero —</option>
    ${alterado ? `<option value="alt">✏️ ${escapar(alterado)} (alterado)</option>` : ""}
    <optgroup label="Prontos">${prontos.map(({ p, i }) => `<option value="p${i}">${escapar(p.nome)}</option>`).join("")}</optgroup>
    ${meus.length ? `<optgroup label="Guardados neste aparelho">${meus.map(({ p, i }) => `<option value="m${i}">${escapar(p.nome)}</option>`).join("")}</optgroup>` : ""}`;
  $("relModelo").value = [...$("relModelo").options].some((o) => o.value === escolhido) ? escolhido : "";
  $("relAssunto").innerHTML = assuntosPermitidos().map(([id, a]) => `<option value="${id}">${escapar(a.nome)}</option>`).join("");
}

function desenharTudo() {
  $("relAssunto").value = modelo.assunto;
  $("btnRelApagar").hidden = !escolhido.startsWith("m");
  desenharColunas();
  desenharFiltros();
  desenharOrdem();
  desenharResultado();
}

function desenharColunas() {
  const marcadas = new Set(modelo.colunas);
  $("relColunas").innerHTML = defs().map((c) => `<label class="check"><input type="checkbox" value="${c.id}" ${marcadas.has(c.id) ? "checked" : ""}><span>${escapar(c.nome)}</span></label>`).join("");
  $("relColunasResumo").textContent = `Colunas (${modelo.colunas.length} de ${defs().length})`;
}

// valores diferentes de uma coluna de texto (para escolher em vez de digitar)
function valoresDe(colunaId, linhas) {
  const s = new Set(linhas.map((l) => l[colunaId]).filter((v) => v != null && v !== ""));
  return s.size <= 40 ? [...s].sort((a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true })) : null;
}

function campoValor(f, c, linhas, qual) {
  const valor = escapar(f[qual] ?? "");
  if (c.tipo === "data") return f.op === "ultimos" && qual === "valor"
    ? `<input data-f="${qual}" type="number" min="1" inputmode="numeric" placeholder="dias" value="${valor}">`
    : `<input data-f="${qual}" type="date" value="${valor}">`;
  if (c.tipo === "numero") return `<input data-f="${qual}" type="text" inputmode="decimal" placeholder="${qual === "valor2" ? "até" : "valor"}" value="${valor}">`;
  const opcoes = f.op === "igual" ? valoresDe(c.id, linhas) : null;
  if (opcoes) {
    return `<select data-f="${qual}"><option value="">escolha</option>${opcoes.map((o) => `<option ${String(o) === f[qual] ? "selected" : ""}>${escapar(o)}</option>`).join("")}</select>`;
  }
  return `<input data-f="${qual}" type="search" autocomplete="off" placeholder="palavra" value="${valor}">`;
}

function desenharFiltros() {
  const linhas = montarLinhas(modelo.assunto, copias, hojeIso());
  $("relFiltros").innerHTML = modelo.filtros.map((f, i) => {
    const c = def(f.coluna) ?? defs()[0];
    const ops = OPERACOES[c.tipo];
    const dois = f.op === "entre";
    return `<div class="relat-filtro" data-i="${i}">
      <select data-f="coluna">${defs().map((x) => `<option value="${x.id}" ${x.id === c.id ? "selected" : ""}>${escapar(x.nome)}</option>`).join("")}</select>
      <select data-f="op">${ops.map(([id, nome]) => `<option value="${id}" ${id === f.op ? "selected" : ""}>${nome}</option>`).join("")}</select>
      ${SEM_VALOR.includes(f.op) ? "" : campoValor(f, c, linhas, "valor")}
      ${dois ? campoValor(f, c, linhas, "valor2") : ""}
      <button type="button" class="remover" data-tirar="${i}" aria-label="Tirar este filtro">✕</button>
    </div>`;
  }).join("") + (modelo.tipos?.length ? `<p class="login-texto">Só os tipos: ${escapar(modelo.tipos.join(", "))} (do modelo pronto).</p>` : "");
}

function desenharOrdem() {
  const opcoes = (atual) => `<option value="">—</option>` + defs().map((c) => `<option value="${c.id}" ${c.id === atual ? "selected" : ""}>${escapar(c.nome)}</option>`).join("");
  for (const n of [0, 1]) {
    const o = modelo.ordem[n] ?? {};
    $(`relOrdem${n}`).innerHTML = opcoes(o.coluna);
    $(`relOrdemDir${n}`).value = o.desc ? "desc" : "asc";
  }
}

function desenharResultado() {
  const hoje = hojeIso();
  const linhas = aplicar(montarLinhas(modelo.assunto, copias, hoje), modelo, hoje);
  const cols = modelo.colunas.map(def).filter(Boolean);
  const t = totais(cols, linhas);
  const semDados = modelo.assunto === "gastos" && !copias.gastos ? " Sem a cópia dos gastos: sincronize com internet." : "";
  $("relSituacao").textContent = `${linhas.length} linha(s)${linhas.length > MOSTRAR ? ` (mostrando ${MOSTRAR}; a planilha leva todas)` : ""}` +
    `${quando ? ` · cópia de ${dataHora(quando)}` : ""}.${semDados}`;
  $("btnRelBaixar").disabled = !linhas.length || !cols.length;
  if (!cols.length) {
    $("relTabela").innerHTML = `<p class="login-texto">Marque pelo menos uma coluna.</p>`;
    return;
  }
  const num = (c) => (c.tipo === "numero" ? ` class="num"` : "");
  const rodape = Object.keys(t).length
    ? ["soma", "media"].filter((k) => k === "media" || cols.some((c) => t[c.id]?.soma != null))
      .map((k) => `<tr class="total">${cols.map((c, i) => `<td${num(c)}>${t[c.id]?.[k] != null ? formatar(t[c.id][k], { ...c, casas: c.casas === 2 ? 2 : 1 }) : i === 0 ? (k === "soma" ? "Soma" : "Média") : ""}</td>`).join("")}</tr>`).join("")
    : "";
  $("relTabela").innerHTML = `<div class="relat-rolar"><table class="tabela-relat">
    <thead><tr>${cols.map((c) => `<th${num(c)}>${escapar(c.nome)}</th>`).join("")}</tr></thead>
    <tbody>${linhas.slice(0, MOSTRAR).map((l) => `<tr>${cols.map((c) => `<td${num(c)}>${escapar(formatar(l[c.id], c))}</td>`).join("")}</tr>`).join("")}</tbody>
    <tfoot>${rodape}</tfoot></table></div>`;
}

// ---------- o que a pessoa mexe ----------
function mudou() {
  // mexeu num pronto: vira uma cópia "alterada" (o pronto continua igual); guardado continua o mesmo
  if (escolhido.startsWith("p")) {
    alterado = PRONTOS[Number(escolhido.slice(1))].nome;
    escolhido = "alt";
    preencherModelos();
  }
  $("relModelo").value = escolhido;
  desenharResultado();
}

function ligar() {
  ligado = true;
  $("relModelo").addEventListener("change", () => {
    escolhido = $("relModelo").value;
    if (escolhido === "alt") return; // já é o que está na tela
    alterado = "";
    preencherModelos();
    if (!escolhido) modelo = doZero(modelo.assunto);
    else if (escolhido.startsWith("p")) modelo = copiaDoModelo(PRONTOS[Number(escolhido.slice(1))]);
    else modelo = copiaDoModelo(lerGuardados()[Number(escolhido.slice(1))]);
    desenharTudo();
  });
  $("relAssunto").addEventListener("change", () => {
    escolhido = "";
    alterado = "";
    modelo = doZero($("relAssunto").value);
    preencherModelos();
    desenharTudo();
  });
  $("relColunas").addEventListener("change", () => {
    const marcadas = new Set([...$("relColunas").querySelectorAll("input:checked")].map((x) => x.value));
    modelo.colunas = defs().map((c) => c.id).filter((id) => marcadas.has(id)); // na ordem do assunto
    $("relColunasResumo").textContent = `Colunas (${modelo.colunas.length} de ${defs().length})`;
    mudou();
  });
  $("btnRelTodas").addEventListener("click", () => {
    modelo.colunas = defs().map((c) => c.id);
    desenharColunas();
    mudou();
  });
  $("btnRelPrincipais").addEventListener("click", () => {
    modelo.colunas = defs().filter((c) => c.padrao).map((c) => c.id);
    desenharColunas();
    mudou();
  });
  $("btnRelFiltro").addEventListener("click", () => {
    const c = defs()[0];
    modelo.filtros.push({ coluna: c.id, op: OPERACOES[c.tipo][0][0], valor: "", valor2: "" });
    desenharFiltros();
    mudou();
  });
  const mexeuFiltro = (e, redesenhar) => {
    const caixa = e.target.closest(".relat-filtro");
    if (!caixa || !e.target.dataset.f) return;
    const f = modelo.filtros[Number(caixa.dataset.i)];
    const campo = e.target.dataset.f;
    f[campo] = e.target.value;
    if (campo === "coluna") {
      const c = def(f.coluna);
      f.op = OPERACOES[c.tipo][0][0];
      f.valor = "";
      f.valor2 = "";
    }
    if (redesenhar && (campo === "coluna" || campo === "op")) desenharFiltros();
    mudou();
  };
  $("relFiltros").addEventListener("change", (e) => mexeuFiltro(e, true));
  $("relFiltros").addEventListener("input", (e) => {
    if (e.target.tagName === "INPUT") mexeuFiltro(e, false); // ao digitar não redesenha (não perde o cursor)
  });
  $("relFiltros").addEventListener("click", (e) => {
    const i = e.target.dataset.tirar;
    if (i == null) return;
    modelo.filtros.splice(Number(i), 1);
    desenharFiltros();
    mudou();
  });
  const mexeuOrdem = () => {
    modelo.ordem = [0, 1].map((n) => ({ coluna: $(`relOrdem${n}`).value, desc: $(`relOrdemDir${n}`).value === "desc" }))
      .filter((o) => o.coluna);
    mudou();
  };
  for (const n of [0, 1]) {
    $(`relOrdem${n}`).addEventListener("change", mexeuOrdem);
    $(`relOrdemDir${n}`).addEventListener("change", mexeuOrdem);
  }
  $("btnRelBaixar").addEventListener("click", baixar);
  $("btnRelGuardar").addEventListener("click", guardar);
  $("btnRelApagar").addEventListener("click", apagar);
  ligarSql();
}

function baixar() {
  const hoje = hojeIso();
  const linhas = aplicar(montarLinhas(modelo.assunto, copias, hoje), modelo, hoje);
  const cols = modelo.colunas.map(def).filter(Boolean);
  const arquivo = new Blob([paraCsv(cols, linhas)], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(arquivo);
  link.download = `relatorio-${modelo.assunto}-${hoje}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function guardar() {
  const lista = lerGuardados();
  const atual = escolhido.startsWith("m") ? lista[Number(escolhido.slice(1))] : null;
  const nome = (prompt("Nome do modelo (fica guardado neste aparelho):", atual?.nome ?? (alterado ? `${alterado} (meu)` : "")) || "").trim();
  if (!nome) return;
  const novo = { nome, ...JSON.parse(JSON.stringify(modelo)) };
  const igual = lista.findIndex((m) => m.nome.toLowerCase() === nome.toLowerCase());
  if (igual >= 0) {
    if (!confirm(`Já existe o modelo "${lista[igual].nome}". Trocar pelo de agora?`)) return;
    lista[igual] = novo;
    escolhido = `m${igual}`;
  } else {
    lista.push(novo);
    escolhido = `m${lista.length - 1}`;
  }
  alterado = "";
  localStorage.setItem(GUARDADOS, JSON.stringify(lista));
  preencherModelos();
  desenharTudo();
}

function apagar() {
  if (!escolhido.startsWith("m")) return;
  const lista = lerGuardados();
  const i = Number(escolhido.slice(1));
  if (!lista[i] || !confirm(`Apagar o modelo "${lista[i].nome}" deste aparelho?`)) return;
  lista.splice(i, 1);
  localStorage.setItem(GUARDADOS, JSON.stringify(lista));
  escolhido = "";
  preencherModelos();
  desenharTudo();
}

// ---------- consulta SQL só leitura (admin, script 78): roda no banco, precisa de internet ----------
const ULTIMA_SQL = "minha-fazenda:sql";
let resultadoSql = null; // { colunas, linhas }

function colunasDoResultado(linhas) {
  return (linhas.length ? Object.keys(linhas[0]) : []).map((nome) => {
    const v = linhas.map((l) => l[nome]).filter((x) => x != null);
    let tipo = "texto";
    if (v.length && v.every((x) => typeof x === "number")) tipo = "numero";
    else if (v.length && v.every((x) => typeof x === "boolean")) tipo = "simnao";
    else if (v.length && v.every((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x))) tipo = "data";
    const casas = tipo === "numero" && v.every(Number.isInteger) ? 0 : 2;
    return { id: nome, nome, tipo, casas };
  });
}

function ligarSql() {
  $("relSqlTexto").value = localStorage.getItem(ULTIMA_SQL) || "";
  $("btnRelSqlRodar").addEventListener("click", rodarSql);
  $("relSqlTexto").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) rodarSql(); // Ctrl+Enter roda
  });
  $("btnRelSqlTabelas").addEventListener("click", mostrarTabelas);
  $("btnRelSqlBaixar").addEventListener("click", () => {
    if (!resultadoSql) return;
    const arquivo = new Blob([paraCsv(resultadoSql.colunas, resultadoSql.linhas)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(arquivo);
    link.download = `consulta-${hojeIso()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  });
}

let rodando = false;
async function rodarSql() {
  if (rodando) return;
  const sql = $("relSqlTexto").value.trim();
  if (!sql) return;
  if (!navigator.onLine) {
    $("relSqlSituacao").textContent = "📴 Sem internet: a consulta SQL roda no banco.";
    return;
  }
  localStorage.setItem(ULTIMA_SQL, sql);
  rodando = true;
  $("btnRelSqlRodar").disabled = true;
  $("relSqlSituacao").textContent = "⏳ Rodando...";
  $("relSqlResultado").innerHTML = "";
  $("btnRelSqlBaixar").hidden = true;
  resultadoSql = null;
  try {
    const r = await chamar("consulta_sql_app", { p_sql: sql });
    // valor que é objeto/lista (jsonb, array) vira texto
    const linhas = r.linhas.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v !== null && typeof v === "object" ? JSON.stringify(v) : v])));
    const colunas = colunasDoResultado(linhas);
    resultadoSql = { colunas, linhas };
    $("relSqlSituacao").textContent = `${r.quantidade} linha(s) em ${r.ms} ms${r.cortado ? ` · ⚠️ cortado em ${r.limite} linhas: filtre mais` : ""}${r.quantidade > MOSTRAR ? ` · mostrando ${MOSTRAR} (a planilha leva todas)` : ""}.`;
    if (!linhas.length) return;
    const num = (c) => (c.tipo === "numero" ? ` class="num"` : "");
    $("relSqlResultado").innerHTML = `<div class="relat-rolar"><table class="tabela-relat">
      <thead><tr>${colunas.map((c) => `<th${num(c)}>${escapar(c.nome)}</th>`).join("")}</tr></thead>
      <tbody>${linhas.slice(0, MOSTRAR).map((l) => `<tr>${colunas.map((c) => `<td${num(c)}>${escapar(formatar(l[c.id], c))}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>`;
    $("btnRelSqlBaixar").hidden = false;
  } catch (erro) {
    $("relSqlSituacao").textContent = `❌ ${erro.message}`;
  } finally {
    rodando = false;
    $("btnRelSqlRodar").disabled = false;
  }
}

async function mostrarTabelas() {
  const caixa = $("relSqlTabelas");
  if (!caixa.hidden) {
    caixa.hidden = true;
    return;
  }
  caixa.hidden = false;
  if (caixa.dataset.cheia) return;
  caixa.textContent = "⏳ Buscando...";
  try {
    const lista = await chamar("consulta_sql_tabelas", {});
    caixa.innerHTML = lista.map((t) => `<details><summary><b>${escapar(t.nome)}</b> (${t.tipo})</summary><code>${escapar((t.colunas || []).join(", "))}</code></details>`).join("");
    caixa.dataset.cheia = "1";
  } catch (erro) {
    caixa.textContent = navigator.onLine ? `❌ ${erro.message}` : "📴 Sem internet.";
  }
}
