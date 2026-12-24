// Minha Fazenda: 📡 Alertas do colar (SenseHub). Scripts 91 e 92.
// - "Enviar arquivo do SenseHub": lê o CSV de eventos NO APARELHO (sem IA) e sobe pela fila;
// - a lista dos eventos NOVOS: cada um com Lançar (formulário curto já preenchido) ou Ignorar.
// Tudo pela fila (funciona sem internet). Só aparece para quem lança no rebanho.
import { $, escapar } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { simples, eventosColar, textoEvento, diaDoEvento, horaDoEvento, dataSugerida, touroPeloNome, montarLancamento, VIRA, NOME_TIPO }
  from "../fazenda/colar.js";

let ligado = null;   // { fazenda: () => id, rotulo, depoisDeLancar }
let lista = [];      // eventos novos (cópia do aparelho), sem os que já estão na fila
let cadastros = {};
let nomes = new Map();
let chaves = new Set();  // nome e brinco dos animais ativos, sem acento (para conferir o arquivo antes de enviar)
let aberto = null;   // id do evento com o formulário aberto

const hojeIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const nomeDo = (ev) => nomes.get(ev.animal_id) || ev.animal_texto;
const BOTAO = { cobertura: "💉 Lançar cobertura", diagnostico: "🔎 Lançar diagnóstico", parto: "🍼 Lançar parto",
  aborto: "⚠️ Lançar aborto", secagem: "🛑 Lançar secagem", ocorrencia: "🤒 Lançar ocorrência" };

// O formulário curto de cada tipo, já preenchido com o que o colar disse.
function formulario(ev) {
  const vira = VIRA[ev.tipo];
  const hoje = hojeIso();
  const data = `<label class="campo"><span>Data</span><input name="data" type="date" max="${hoje}" value="${dataSugerida(ev, hoje)}"></label>`;
  let campos = "";
  if (vira === "cobertura") {
    const touro = touroPeloNome(ev.dados?.touro, cadastros.touros);
    const semCadastro = ev.dados?.touro && !touro ? ev.dados.touro : "";
    campos = `${data}
      <label class="campo"><span>Tipo</span><select name="tipo_cobertura">
        <option value="ia">Inseminação (IA)</option><option value="iatf">IATF</option>
        <option value="monta">Monta natural</option><option value="te">TE/FIV</option></select></label>
      <label class="campo"><span>Touro</span><select name="touro_id">
        <option value="">${semCadastro ? "Sem cadastro (abaixo)" : "Não informado"}</option>
        ${(cadastros.touros || []).map((t) => `<option value="${t.id}"${touro?.id === t.id ? " selected" : ""}>${escapar(t.nome)}</option>`).join("")}
      </select></label>
      <label class="campo"><span>Touro sem cadastro (opcional)</span><input name="touro_texto" maxlength="80" value="${escapar(semCadastro)}"></label>
      <label class="marcar"><input type="checkbox" name="sexado"> Sêmen sexado</label>`;
  } else if (vira === "diagnostico") {
    const r = ev.dados?.resultado;
    campos = `${data}<label class="campo"><span>Resultado</span><select name="resultado">
      <option value="positivo"${r === "positivo" ? " selected" : ""}>Positivo (prenhe)</option>
      <option value="negativo"${r === "negativo" ? " selected" : ""}>Negativo (vazia)</option></select></label>`;
  } else if (vira === "parto") {
    campos = `${data}
      <label class="campo"><span>Sexo da cria</span><select name="sexo"><option value="">Escolha</option>
        <option value="femea">Fêmea</option><option value="macho">Macho</option></select></label>
      <label class="campo"><span>Como nasceu</span><select name="situacao_nascimento"><option value="">Escolha</option>
        <option value="viva">Viva</option><option value="natimorta">Natimorta</option><option value="morreu_48h">Morreu em 48 h</option></select></label>
      <label class="campo"><span>Nome ou brinco da cria (opcional)</span><input name="nome_cria" maxlength="60"></label>
      <p class="login-texto">Gêmeos: lance pelo 📝 Lançar no rebanho e ignore este aviso.</p>`;
  } else if (vira === "aborto") {
    campos = data;
  } else if (vira === "secagem") {
    campos = `${data}<label class="campo"><span>Motivo</span><select name="motivo">
      <option value="programada">Programada (fim da lactação)</option><option value="baixa_producao">Baixa produção</option>
      <option value="saude">Saúde</option><option value="descarte">Vai para descarte</option><option value="outro">Outro</option></select></label>`;
  } else {
    const grupos = {};
    for (const d of cadastros.doencas || []) (grupos[d.grupo] ||= []).push(d);
    campos = `${data}
      <label class="campo"><span>Doença (o colar só avisa; quem decide é você)</span><select name="doenca"><option value="">Escolha</option>
        ${Object.entries(grupos).map(([g, ds]) => `<optgroup label="${escapar(g)}">${ds.map((d) => `<option value="${d.codigo}">${escapar(d.nome)}</option>`).join("")}</optgroup>`).join("")}
      </select></label>
      <div class="campo" data-quartos hidden><span>Quartos</span>
        ${["AD", "AE", "PD", "PE"].map((q) => `<label class="marcar"><input type="checkbox" name="quarto" value="${q}"> ${q}</label>`).join("")}</div>
      <label class="campo"><span>Gravidade</span><select name="gravidade"><option value="">Não informada</option>
        <option value="1">1 - leve</option><option value="2">2 - moderada</option><option value="3">3 - grave</option></select></label>`;
  }
  return `<form class="colar-form" data-form="${ev.id}" novalidate>${campos}
    <p class="erro" role="alert" hidden></p>
    <button type="submit" class="primario">Gravar</button>
    <button type="button" class="link" data-fechar>Cancelar</button></form>`;
}

function desenharLista() {
  const caixa = $("colarLista");
  if (!lista.length) {
    caixa.innerHTML = `<p class="login-texto">✅ Nenhum alerta do colar esperando. Envie o arquivo de eventos do SenseHub para ver os novos.</p>`;
    return;
  }
  caixa.innerHTML = lista.map((ev) => {
    const dia = diaDoEvento(ev.quando);
    return `<div class="animal" data-colar="${ev.id}">
      <strong>${escapar(textoEvento(ev))}</strong>
      <span class="animal-cat">${escapar(nomeDo(ev))} · ${dataBr(dia)} ${horaDoEvento(ev.quando)}${ev.animal_id ? "" : " · ⚠️ animal não encontrado"}</span>
      ${aberto === ev.id ? formulario(ev) : `<div class="colar-botoes">
        ${ev.animal_id ? `<button type="button" class="secundario" data-lancar="${ev.id}">${BOTAO[VIRA[ev.tipo]]}</button>` : ""}
        <button type="button" class="link" data-ignorar="${ev.id}">Ignorar</button></div>`}
    </div>`;
  }).join("");
}

// colar = cópia {valor, em}; cad = cópia dos cadastros; rebanho = cópia do rebanho; fila = minha fila do aparelho
export function desenharColar(colar, cad, rebanho, fila) {
  cadastros = cad?.valor || {};
  const cartao = $("fazendaColar");
  cartao.hidden = !cadastros.podeRebanho;
  if (cartao.hidden) return;
  nomes = new Map((rebanho?.valor?.animais || []).map((a) => [a.animal_id, ligado.rotulo(a)]));
  chaves = new Set((rebanho?.valor?.animais || []).flatMap((a) => [a.nome, a.brinco]).filter(Boolean).map(simples));
  const naFila = new Set(fila.filter((i) => i.operacao === "colar_decidir" && i.situacao === "pendente").map((i) => i.dados.id));
  lista = (colar?.valor || []).filter((ev) => !naFila.has(ev.id));
  if (aberto && !lista.some((ev) => ev.id === aberto)) aberto = null;
  const esperando = naFila.size + fila.filter((i) => i.operacao === "colar_enviar" && i.situacao === "pendente").length;
  $("colarSituacao").textContent = [
    colar?.em ? `${lista.length} alerta(s) para decidir · cópia de ${new Date(colar.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : "Ainda sem cópia: sincronize.",
    esperando ? `⏳ ${esperando} esperando para subir` : "",
  ].filter(Boolean).join(" · ");
  desenharLista();
}

export function esconderColar() {
  $("fazendaColar").hidden = true;
  lista = [];
  aberto = null;
  $("colarLista").innerHTML = "";
}

async function enviarArquivo(arquivo) {
  const erro = $("erroColar");
  erro.hidden = true;
  if (!arquivo) return;
  if (arquivo.size > 5 * 1024 * 1024) {
    erro.textContent = "Arquivo grande demais (mais de 5 MB): exporte um período menor no SenseHub.";
    erro.hidden = false;
    return;
  }
  const { eventos, lista: ehLista } = eventosColar(await arquivo.text());
  if (ehLista) erro.textContent = "Este é o arquivo da LISTA de animais. Envie o arquivo de EVENTOS do SenseHub (export-events...).";
  else if (!eventos.length) erro.textContent = "Não achei eventos neste arquivo. Envie o CSV de EVENTOS exportado do SenseHub.";
  else if (eventos.length > 5000) erro.textContent = "Mais de 5.000 eventos: exporte um período menor no SenseHub.";
  if (ehLista || !eventos.length || eventos.length > 5000) {
    erro.hidden = false;
    return;
  }
  // os nomes do arquivo estão nesta fazenda? (arquivo de outra fazenda = nenhum bate)
  const animaisArquivo = [...new Set(eventos.map((e) => simples(e.animal)))];
  const fora = animaisArquivo.filter((n) => !chaves.has(n));
  const fazendaNome = ligado.nomeFazenda?.() || "esta fazenda";
  if (fora.length === animaisArquivo.length) {
    erro.textContent = `Nenhum dos ${animaisArquivo.length} animais do arquivo está em ${fazendaNome}. `
      + "Confira se escolheu a fazenda certa (ou sincronize, se os animais acabaram de ser cadastrados). Nada foi enviado.";
    erro.hidden = false;
    return;
  }
  const avisoFora = fora.length
    ? `\n\n⚠️ ${fora.length} de ${animaisArquivo.length} animais não estão em ${fazendaNome} (ficam de fora): `
      + eventos.filter((e) => fora.includes(simples(e.animal))).map((e) => e.animal)
        .filter((n, i, l) => l.indexOf(n) === i).slice(0, 8).join(", ") + (fora.length > 8 ? "..." : "")
    : "";
  const conta = {};
  for (const e of eventos) conta[e.tipo] = (conta[e.tipo] || 0) + 1;
  const detalhe = Object.entries(conta).map(([t, q]) => `${q} ${NOME_TIPO[t]}`).join(", ");
  if (!confirm(`Enviar ${eventos.length} eventos do SenseHub?\n\n${detalhe}\n\nFazenda: ${fazendaNome}${avisoFora}\n\nO que já está no sistema ou é antigo não aparece de novo.`)) return;
  await lancar(ligado.fazenda(), "colar_enviar", { sistema: "sensehub", eventos }, `📡 Arquivo do SenseHub (${eventos.length} eventos)`);
  await ligado.depoisDeLancar();
}

function lerFormulario(form) {
  const f = form.elements;
  const valor = (n) => f[n]?.value ?? "";
  return { data: valor("data"), tipo_cobertura: valor("tipo_cobertura"), touro_id: valor("touro_id"), touro_texto: valor("touro_texto"),
    sexado: f.sexado?.checked, resultado: valor("resultado"), sexo: valor("sexo"), situacao_nascimento: valor("situacao_nascimento"),
    nome_cria: valor("nome_cria"), motivo: valor("motivo"), doenca: valor("doenca"), gravidade: valor("gravidade"),
    quartos: [...form.querySelectorAll("input[name=quarto]:checked")].map((x) => x.value) };
}

export function ligarColar(opcoes) {
  ligado = opcoes;
  $("btnColarArquivo").addEventListener("click", () => $("colarArquivo").click());
  $("colarArquivo").addEventListener("change", umDeCadaVez(async (e) => {
    const arquivo = e.target.files?.[0];
    e.target.value = ""; // deixa escolher o mesmo arquivo de novo
    await enviarArquivo(arquivo);
  }));

  $("colarLista").addEventListener("click", umDeCadaVez(async (e) => {
    const lancarId = e.target.dataset?.lancar;
    const ignorarId = e.target.dataset?.ignorar;
    if (lancarId) {
      aberto = Number(lancarId);
      desenharLista();
      return;
    }
    if (e.target.dataset?.fechar !== undefined) {
      aberto = null;
      desenharLista();
      return;
    }
    if (!ignorarId) return;
    const ev = lista.find((x) => x.id === Number(ignorarId));
    if (!ev) return;
    await lancar(ligado.fazenda(), "colar_decidir", { id: ev.id, acao: "ignorar" },
      `Ignorado: ${textoEvento(ev)} de ${nomeDo(ev)} em ${dataBr(diaDoEvento(ev.quando))} (colar)`);
    await ligado.depoisDeLancar();
  }));

  // doença que pede quarto (mastite): mostra os quartos
  $("colarLista").addEventListener("change", (e) => {
    if (e.target.name !== "doenca") return;
    const form = e.target.form;
    const d = (cadastros.doencas || []).find((x) => x.codigo === e.target.value);
    form.querySelector("[data-quartos]").hidden = !d?.pede_quarto;
  });

  $("colarLista").addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const form = e.target;
    const ev = lista.find((x) => x.id === Number(form.dataset.form));
    if (!ev) return;
    const r = montarLancamento(ev, lerFormulario(form),
      { hoje: hojeIso(), nome: nomeDo(ev), touros: cadastros.touros || [], doencas: cadastros.doencas || [] });
    const erro = form.querySelector(".erro");
    if (r.problema) {
      erro.textContent = r.problema;
      erro.hidden = false;
      return;
    }
    await lancar(ligado.fazenda(), "colar_decidir", { id: ev.id, acao: "lancar", operacao: r.operacao, evento: r.evento }, r.resumo);
    aberto = null;
    await ligado.depoisDeLancar();
  }));
}
