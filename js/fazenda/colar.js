// Minha Fazenda: eventos do COLAR (SenseHub), contas puras (sem tela, sem internet). Script 91 e 92.
// 1) lê o CSV de eventos exportado do SenseHub e monta a lista do app_colar_enviar
//    (a mesma conta do sensehub.eventos_colar do Python);
// 2) monta o lançamento de um evento escolhido (cobertura, DG, parto/aborto, secagem ou ocorrência de
//    sanidade) no MESMO formato do 📝 Lançar no rebanho e do 💉 Sanidade.

// ---------- CSV ----------
// "a","b c",d -> ["a", "b c", "d"] (aspas com vírgula dentro e "" = aspas).
export function lerCsv(texto) {
  const linhas = [];
  let linha = [];
  let campo = "";
  let aspas = false;
  const t = String(texto || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// As linhas a partir do cabeçalho que começa com "ID" -> [{coluna: valor}].
function tabela(texto) {
  const linhas = lerCsv(texto);
  const i = linhas.findIndex((l) => /^ID\b/.test((l[0] || "").trim()));
  if (i < 0) return { colunas: [], linhas: [] };
  const colunas = linhas[i].map((c) => c.trim());
  const dados = linhas.slice(i + 1).filter((l) => l.some((c) => c.trim()))
    .map((l) => Object.fromEntries(colunas.map((c, k) => [c, (l[k] || "").trim()])));
  return { colunas, linhas: dados };
}

// ---------- ajudantes ----------
export const simples = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

// "Número Inseminação: 5, Touro: NESTOR, Intervalo: 45", "Touro" -> "NESTOR"
export function campo(descricao, nome) {
  const achou = String(descricao || "").match(new RegExp(`${nome}\\s*:\\s*([^,]*)`));
  return achou ? achou[1].trim() : "";
}

const numero = (t) => {
  const v = Number(String(t ?? "").replace(",", "."));
  return String(t ?? "").trim() !== "" && Number.isFinite(v) ? v : null;
};

// "NESTORNESTOR" -> "NESTOR"; "DANIELSDaniels" -> "DANIELS"; "TOHOMA TOHOMA " -> "TOHOMA"; vazio -> null
export function limparTouro(texto) {
  let t = String(texto || "").split(/\s+/).filter(Boolean).join(" ");
  if (!t) return null;
  const junto = t.replaceAll(" ", "");
  const m = junto.length / 2;
  if (junto.length % 2 === 0 && junto.slice(0, m).toLowerCase() === junto.slice(m).toLowerCase()) {
    const p = t.split(" ");
    const h = p.length / 2;
    t = p.length % 2 === 0 && p.slice(0, h).join(" ").toLowerCase() === p.slice(h).join(" ").toLowerCase()
      ? p.slice(0, h).join(" ") : junto.slice(0, m);
  }
  return t.toUpperCase();
}

const semVazios = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""));

// ---------- 1) o arquivo de eventos ----------
// Devolve { eventos: [{animal, quando, tipo, dados, texto}], lista: true se mandaram a LISTA de animais }.
export function eventosColar(texto) {
  const { colunas, linhas } = tabela(texto);
  if (colunas.includes("ID anim.")) return { eventos: [], lista: true }; // é o "AnimalList", não os eventos
  const eventos = [];
  for (const r of linhas) {
    const animal = r.ID || "";
    const d = String(r.Data || "").match(/^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?/);
    if (!animal || !d) continue;
    const quando = `${d[3]}-${d[2]}-${d[1]}T${d[4] || "00"}:${d[5] || "00"}:00-03:00`;
    const nome = simples(r.Nome);
    const desc = r["Descrição"] || "";
    let tipo = null;
    let dados = {};
    if (nome === "cio do sistema") [tipo, dados] = ["cio", { indice: numero(campo(desc, "Índice Cio")) }];
    else if (nome === "desconforto") [tipo, dados] = ["desconforto", { duracao: campo(desc, "Duração"), tipo: campo(desc, "Tipo") }];
    else if (nome === "sistema saude") [tipo, dados] = ["saude", { indice: numero(campo(desc, "Índice de saúde")) }];
    else if (nome === "inseminacao") {
      [tipo, dados] = ["inseminacao", { numero: numero(campo(desc, "Número Inseminação")), touro: limparTouro(campo(desc, "Touro")) }];
    } else if (nome === "positiva" || nome === "negativa") {
      const ins = campo(desc, "Data Inseminação efetiva").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      [tipo, dados] = ["diagnostico", { resultado: nome === "positiva" ? "positivo" : "negativo",
        data_inseminacao: ins ? `${ins[3]}-${ins[2]}-${ins[1]}` : null,
        dias_prenhez: numero(campo(desc, "Dias de prenhez").split(" ")[0]) }];
    } else if (nome === "numero de partos") {
      [tipo, dados] = ["parto", { lactacao: numero(campo(desc, "número nova lactação")),
        dias_prenhez: numero(campo(desc, "Dias de prenhez")), facilidade: campo(desc, "Facilidade Parto") }];
    } else if (nome === "secagem") [tipo, dados] = ["secagem", { dias_prenhez: numero(campo(desc, "Dias de prenhez")) }];
    else if (nome.startsWith("aborto")) [tipo, dados] = ["aborto", { dias_prenhez: numero(campo(desc, "Dias de prenhez")) }];
    if (tipo) eventos.push({ animal, quando, tipo, dados: semVazios(dados), texto: desc });
  }
  return { eventos, lista: false };
}

// ---------- 2) mostrar ----------
export const NOME_TIPO = { cio: "🔥 Cio", desconforto: "⚠️ Desconforto", saude: "🩺 Saúde", inseminacao: "💉 Inseminação",
  diagnostico: "🔎 Diagnóstico", parto: "🍼 Parto", secagem: "🛑 Secagem", aborto: "⚠️ Aborto" };

const numBr = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const FACILIDADE = { easy: "fácil", difficult: "difícil", assisted: "assistido" };

// O que o colar disse, em português.
export function textoEvento(ev) {
  const d = ev.dados || {};
  switch (ev.tipo) {
    case "cio": return `${NOME_TIPO.cio}${d.indice != null ? ` (índice ${numBr(d.indice)})` : ""}`;
    case "desconforto": return `${NOME_TIPO.desconforto}${d.tipo ? `: ${d.tipo}` : ""}${d.duracao ? ` (${d.duracao} h)` : ""}`;
    case "saude": return `${NOME_TIPO.saude}${d.indice != null ? `: índice de saúde ${numBr(d.indice)}` : ""}`;
    case "inseminacao": return `${NOME_TIPO.inseminacao}${d.numero ? ` nº ${d.numero}` : ""}${d.touro ? `, touro ${d.touro}` : ""}`;
    case "diagnostico": return `${NOME_TIPO.diagnostico} ${d.resultado || ""}${d.data_inseminacao ? ` (inseminação de ${dataBr(d.data_inseminacao)}${d.dias_prenhez ? `, ${d.dias_prenhez} dias` : ""})` : ""}`;
    case "parto": return `${NOME_TIPO.parto}${d.lactacao ? ` (lactação ${d.lactacao}` : ""}${d.facilidade ? `${d.lactacao ? ", " : " ("}${FACILIDADE[simples(d.facilidade)] || d.facilidade}` : ""}${d.lactacao || d.facilidade ? ")" : ""}`;
    case "secagem": return `${NOME_TIPO.secagem}${d.dias_prenhez ? ` (prenhe de ${d.dias_prenhez} dias)` : ""}`;
    case "aborto": return `${NOME_TIPO.aborto}${d.dias_prenhez ? ` (${d.dias_prenhez} dias de prenhez)` : ""}`;
    default: return ev.tipo;
  }
}

// O dia do evento no horário de Brasília (o banco devolve a hora com fuso).
export function diaDoEvento(quando) {
  return new Date(quando).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}
export function horaDoEvento(quando) {
  return new Date(quando).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

// Data sugerida para a cobertura: no dia do cio/inseminação; cio da tarde/noite = dia seguinte (regra AM/PM),
// sem passar de hoje.
export function dataSugerida(ev, hoje) {
  const dia = diaDoEvento(ev.quando);
  if (ev.tipo !== "cio") return dia;
  const hora = Number(new Date(ev.quando).toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }));
  if (hora < 12) return dia;
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const amanha = d.toISOString().slice(0, 10);
  return amanha > hoje ? hoje : amanha;
}

// O touro do SenseHub na lista da fazenda (pelo nome, sem acento/maiúscula).
export function touroPeloNome(nome, touros) {
  if (!nome) return null;
  return (touros || []).find((t) => simples(t.nome) === simples(nome)) || null;
}

// Que lançamento cada tipo vira.
export const VIRA = { cio: "cobertura", inseminacao: "cobertura", diagnostico: "diagnostico", parto: "parto",
  aborto: "aborto", secagem: "secagem", desconforto: "ocorrencia", saude: "ocorrencia" };

// ---------- 3) o lançamento ----------
// ev = o evento do colar (com animal_id); e = o que a pessoa escolheu no formulário;
// devolve { operacao, evento, resumo } ou { problema }.
export function montarLancamento(ev, e, { hoje, nome, touros = [], doencas = [] }) {
  const vira = VIRA[ev.tipo];
  if (!ev.animal_id) return { problema: "Este evento não está ligado a nenhum animal." };
  const data = e.data || diaDoEvento(ev.quando);
  if (data > hoje) return { problema: "A data não pode ser no futuro." };
  const obs = `Do colar (SenseHub): ${textoEvento(ev)} em ${dataBr(diaDoEvento(ev.quando))} ${horaDoEvento(ev.quando)}.`;
  const de = `${nome} em ${dataBr(data)}`;
  if (vira === "cobertura") {
    const touro = touros.find((t) => String(t.id) === String(e.touro_id)) || null;
    const texto = touro ? null : (e.touro_texto || "").trim() || null;
    const sexado = e.tipo_cobertura !== "monta" && !!e.sexado;
    return { operacao: "rebanho", resumo: `💉 Cobertura de ${de}${touro || texto ? `, touro ${touro?.nome || texto}` : ""} (colar)`,
      evento: { tipo: "cobertura", vaca_id: ev.animal_id, data, tipo_cobertura: e.tipo_cobertura || "ia",
        touro_id: touro?.id ?? null, touro_texto: texto, sexado, inseminador: null, observacoes: obs } };
  }
  if (vira === "diagnostico") {
    if (!["positivo", "negativo"].includes(e.resultado)) return { problema: "Escolha o resultado." };
    return { operacao: "rebanho", resumo: `🔎 Diagnóstico de ${de}: ${e.resultado} (colar)`,
      evento: { tipo: "diagnostico", vaca_id: ev.animal_id, data, resultado: e.resultado, metodo: null, observacoes: obs } };
  }
  if (vira === "parto" || vira === "aborto") {
    let crias = [];
    if (vira === "parto") {
      if (!e.sexo || !e.situacao_nascimento) return { problema: "Informe o sexo e como nasceu a cria." };
      crias = [{ sexo: e.sexo, situacao_nascimento: e.situacao_nascimento,
        nome: e.situacao_nascimento === "viva" ? (e.nome_cria || "").trim() || null : null }];
    }
    return { operacao: "rebanho", resumo: `${vira === "parto" ? "🍼 Parto" : "⚠️ Aborto"} de ${de} (colar)`,
      evento: { tipo: "parto", vaca_id: ev.animal_id, parto: { data_parto: data, tipo: vira, observacoes: obs, calcular_raca: true, crias } } };
  }
  if (vira === "secagem") {
    return { operacao: "rebanho", resumo: `🛑 Secagem de ${de} (colar)`,
      evento: { tipo: "secagem", vaca_id: ev.animal_id, data, motivo: e.motivo || "programada", observacoes: obs } };
  }
  // desconforto / saúde -> ocorrência de sanidade (a doença quem escolhe é a pessoa)
  const doenca = doencas.find((x) => x.codigo === e.doenca);
  if (!doenca) return { problema: "Escolha a doença (ou ignore o alerta)." };
  const quartos = e.quartos || [];
  if (doenca.pede_quarto && !quartos.length) return { problema: "Marque o(s) quarto(s)." };
  return { operacao: "sanidade", resumo: `🤒 ${doenca.nome} em ${de} (colar)`,
    // sem quartos = sem o campo (o "quartos": null do JSON não é o vazio do SQL e o banco recusava)
    evento: { tipo: "ocorrencia", data, animais: [ev.animal_id], observacoes: obs, doenca: doenca.codigo,
      ...(doenca.pede_quarto ? { quartos } : {}), gravidade: Number(e.gravidade) || null } };
}
