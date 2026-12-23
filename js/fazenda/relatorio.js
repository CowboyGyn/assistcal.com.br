// Minha Fazenda: montador de relatórios SEM SQL (cozinha pura, sem tela; testes em tests/relatorio.test.mjs).
// A pessoa escolhe o ASSUNTO, marca as COLUNAS, põe FILTROS e a ORDEM, e baixa a planilha (CSV que o Excel abre).
// Usa só as cópias do aparelho (rebanho, histórico, pastos, gastos, plano): funciona SEM internet.
//
// Coluna = { id, nome, tipo: "texto" | "numero" | "data" | "simnao", casas, padrao (marcada ao abrir) }
// Filtro = { coluna, op, valor, valor2 }
//   texto:  contem | nao_contem | igual | vazio | preenchido
//   numero: maior | menor | igual | entre | vazio | preenchido
//   data:   entre (valor = de, valor2 = até; um dos dois pode faltar) | ultimos (valor = dias) | vazio | preenchido
//   simnao: sim | nao
// Ordem = [{ coluna, desc }]

const CATEGORIAS = {
  bezerra_aleitamento: "bezerra aleitamento", bezerra_desmamada: "bezerra desmamada",
  novilha_recria: "novilha recria", novilha_apta: "novilha apta", novilha_prenhe: "novilha prenhe",
  vaca_lactacao: "vaca em lactação", vaca_seca: "vaca seca",
  bezerro_aleitamento: "bezerro aleitamento", bezerro_desmamado: "bezerro desmamado",
  macho_adulto: "macho adulto",
};
const TIPO_EVENTO = {
  parto: "Parto", aborto: "Aborto", secagem: "Secagem", inducao: "Indução", desmama: "Desmama",
  liberacao: "Liberação p/ cobertura", cobertura: "Cobertura", diagnostico: "Diagnóstico", dg: "Diagnóstico",
  peso: "Peso", doenca: "Doença", aplicacao: "Aplicação", exame: "Exame", procedimento: "Procedimento",
};
const ORIGEM = { nascido: "nascido", comprado: "comprado", doado: "doado", outro: "outro" };
const SITUACAO_DESPESA = { pendente: "pendente", aprovada: "aprovada", rejeitada: "rejeitada" };

const c = (id, nome, tipo = "texto", padrao = false, casas = 1) => ({ id, nome, tipo, padrao, casas });
// coluna em que a SOMA faz sentido (litros, R$); nas outras de número só a média
const s = (col) => ({ ...col, soma: true });

export const OPERACOES = {
  texto: [["contem", "contém"], ["nao_contem", "não contém"], ["igual", "é igual a"], ["vazio", "está vazio"], ["preenchido", "está preenchido"]],
  numero: [["maior", "maior que"], ["menor", "menor que"], ["igual", "igual a"], ["entre", "entre"], ["vazio", "está vazio"], ["preenchido", "está preenchido"]],
  data: [["entre", "entre as datas"], ["ultimos", "nos últimos N dias"], ["vazio", "está vazia"], ["preenchido", "está preenchida"]],
  simnao: [["sim", "Sim"], ["nao", "Não"]],
};

export const ASSUNTOS = {
  animais: {
    nome: "🐄 Animais (um por linha)",
    colunas: [
      c("brinco", "Brinco", "texto", true), c("nome", "Nome", "texto", true), c("sexo", "Sexo"),
      c("nascimento", "Nascimento", "data"), c("nasc_aprox", "Nascimento aproximado", "simnao"),
      c("idade_meses", "Idade (meses)", "numero", true, 0), c("categoria", "Categoria", "texto", true),
      c("raca", "Raça"), c("fracao", "Fração holandês"), c("mae", "Mãe"), c("pai", "Pai"),
      c("origem", "Origem"), c("entrada", "Entrada na fazenda", "data"), c("lote", "Lote de manejo"),
      c("partos", "Nº de partos", "numero", false, 0), c("ultimo_parto", "Último parto", "data"),
      c("del", "DEL (dias em lactação)", "numero", true, 0), c("ultima_cobertura", "Última cobertura", "data"),
      c("coberturas_ciclo", "Coberturas desde o último parto", "numero", false, 0),
      c("prenhe", "Prenhe", "simnao", true), c("previsao_parto", "Previsão de parto", "data", true),
      s(c("leite_ultimo", "Último controle (L)", "numero", false, 1)), c("leite_ultimo_data", "Data do último controle", "data"),
      s(c("leite_media30", "Leite média 30 dias (L)", "numero", false, 1)),
      c("carencia_leite", "Carência do leite até", "data"), c("carencia_carne", "Carência da carne até", "data"),
      c("elite", "Elite", "simnao"), c("alertas", "Alertas"), c("observacoes", "Observações"),
    ],
  },
  leite: {
    nome: "🥛 Controle leiteiro (vaca × dia)",
    colunas: [
      c("data", "Data", "data", true), c("animal", "Vaca", "texto", true), c("brinco", "Brinco"), c("nome", "Nome"),
      s(c("o1", "1ª ordenha (L)", "numero", true)), s(c("o2", "2ª ordenha (L)", "numero", true)), s(c("o3", "3ª ordenha (L)", "numero", true)),
      s(c("total", "Total do dia (L)", "numero", true)), c("del", "DEL no dia", "numero", true, 0),
      c("partos", "Nº de partos", "numero", false, 0), c("categoria", "Categoria hoje"), c("lote", "Lote de manejo"),
    ],
  },
  eventos: {
    nome: "📜 Eventos do rebanho",
    colunas: [
      c("data", "Data", "data", true), c("animal", "Animal", "texto", true), c("brinco", "Brinco"), c("nome", "Nome"),
      c("tipo", "Tipo", "texto", true), c("descricao", "O que foi", "texto", true), c("categoria", "Categoria hoje"),
      c("lote", "Lote de manejo"),
    ],
  },
  gastos: {
    nome: "💸 Gastos (itens de despesa)",
    financeiro: true,
    colunas: [
      c("data", "Data da nota", "data", true), c("despesa", "Despesa nº", "numero", false, 0),
      c("situacao", "Situação", "texto", true), c("fornecedor", "Fornecedor", "texto", true),
      c("descricao", "Descrição", "texto", true), s(c("valor", "Valor (R$)", "numero", true, 2)),
      c("conta", "Conta", "texto", true), c("centro", "Centro de custo", "texto", true),
    ],
  },
};

// Modelos prontos (a pessoa pode guardar os dela no aparelho).
export const PRONTOS = [
  { nome: "Vacas em lactação: DEL e leite", assunto: "animais",
    colunas: ["brinco", "nome", "lote", "partos", "ultimo_parto", "del", "leite_ultimo", "leite_media30", "prenhe", "previsao_parto"],
    filtros: [{ coluna: "categoria", op: "igual", valor: "vaca em lactação" }], ordem: [{ coluna: "del", desc: true }] },
  { nome: "Prenhes: previsão de parto", assunto: "animais",
    colunas: ["brinco", "nome", "categoria", "lote", "ultima_cobertura", "previsao_parto", "del"],
    filtros: [{ coluna: "prenhe", op: "sim" }], ordem: [{ coluna: "previsao_parto", desc: false }] },
  { nome: "Vazias com mais de 150 dias de lactação", assunto: "animais",
    colunas: ["brinco", "nome", "lote", "partos", "del", "coberturas_ciclo", "ultima_cobertura", "leite_media30"],
    filtros: [{ coluna: "prenhe", op: "nao" }, { coluna: "del", op: "maior", valor: "150" }], ordem: [{ coluna: "del", desc: true }] },
  { nome: "Leite dos últimos 30 dias", assunto: "leite",
    colunas: ["data", "animal", "o1", "o2", "o3", "total", "del"],
    filtros: [{ coluna: "data", op: "ultimos", valor: "30" }], ordem: [{ coluna: "data", desc: true }, { coluna: "animal", desc: false }] },
  { nome: "Sanidade do último ano", assunto: "eventos",
    colunas: ["data", "animal", "tipo", "descricao"],
    filtros: [{ coluna: "data", op: "ultimos", valor: "365" }],
    ordem: [{ coluna: "data", desc: true }], tipos: ["doenca", "aplicacao", "exame", "procedimento"] },
  { nome: "Gastos deste ano por conta", assunto: "gastos",
    colunas: ["conta", "data", "fornecedor", "descricao", "valor", "situacao"],
    filtros: [{ coluna: "data", op: "entre", valor: "@inicio_ano" }, { coluna: "situacao", op: "nao_contem", valor: "rejeitada" }],
    ordem: [{ coluna: "conta", desc: false }, { coluna: "data", desc: false }] },
];

// ---------- ajudantes ----------
export const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const vazio = (v) => v == null || v === "";
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
export const menosDias = (iso, dias) => new Date(Date.parse(`${iso}T12:00:00Z`) - dias * 86400000).toISOString().slice(0, 10);
const mesesEntre = (de, ate) => {
  const [a1, m1, d1] = de.split("-").map(Number);
  const [a2, m2, d2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};
export function rotuloAnimal(a) {
  const brinco = a?.brinco ? String(a.brinco).trim() : "";
  const nome = a?.nome ? String(a.nome).trim() : "";
  if (brinco && nome && semAcento(brinco) !== semAcento(nome)) return `${brinco} - ${nome}`;
  return brinco || nome || `nº ${a?.animal_id ?? a?.id ?? "?"}`;
}
const fracaoTexto = (f) => (f === "desconhecido" ? "desconhecida" : f || "");

// ---------- 1) linhas de cada assunto, a partir das cópias ----------
// copias = { rebanho, historico, pastos, gastos, plano } (o "valor" de cada cópia); hoje = 'AAAA-MM-DD'
export function montarLinhas(assunto, copias, hoje) {
  const animais = copias.rebanho?.animais ?? [];
  const extra = new Map((copias.historico?.animais ?? []).map((a) => [a.id, a]));
  const eventos = copias.historico?.eventos ?? [];
  const leite = copias.historico?.leite ?? [];
  const porId = new Map(animais.map((a) => [a.animal_id, a]));
  const lote = new Map();
  for (const l of copias.pastos?.lotes ?? []) {
    for (const x of l.animais_ids ?? []) lote.set(typeof x === "object" ? x.animal_id : x, l.nome); // {animal_id, entrada}
  }

  // partos de cada vaca (do mais antigo ao mais novo), para DEL e nº de partos
  const partos = new Map();
  for (const e of eventos) {
    if (e.t !== "parto") continue;
    const ordem = Number((String(e.x).match(/(\d+)º/) || [])[1]) || null;
    if (!partos.has(e.a)) partos.set(e.a, []);
    partos.get(e.a).push({ d: e.d, ordem });
  }
  for (const lista of partos.values()) lista.sort((a, b) => a.d.localeCompare(b.d));
  const partoAte = (id, dia) => {
    const lista = partos.get(id) ?? [];
    let achou = null;
    let n = 0;
    for (const p of lista) {
      if (p.d > dia) break;
      n += 1;
      achou = p;
    }
    return achou ? { d: achou.d, ordem: achou.ordem ?? n } : null;
  };
  const basico = (id) => {
    const a = porId.get(id) ?? extra.get(id) ?? { animal_id: id };
    return { animal: rotuloAnimal(a), brinco: a.brinco ?? "", nome: a.nome ?? "",
             categoria: CATEGORIAS[porId.get(id)?.categoria] ?? "", lote: lote.get(id) ?? "" };
  };

  if (assunto === "animais") {
    const carencia = new Map((copias.rebanho?.carencias ?? []).map((x) => [x.animal_id, x]));
    const ultimoLeite = new Map();
    const media = new Map();
    const desde = menosDias(hoje, 30);
    for (const l of leite) { // vem do mais novo para o mais velho
      if (!ultimoLeite.has(l.a)) ultimoLeite.set(l.a, l);
      if (l.d > desde && l.d <= hoje && l.t != null) {
        const m = media.get(l.a) ?? { soma: 0, n: 0 };
        m.soma += Number(l.t);
        m.n += 1;
        media.set(l.a, m);
      }
    }
    const coberturas = new Map();
    for (const e of eventos) if (e.t === "cobertura") (coberturas.get(e.a) ?? coberturas.set(e.a, []).get(e.a)).push(e.d);
    return animais.map((a) => {
      const x = extra.get(a.animal_id) ?? {};
      const p = partoAte(a.animal_id, hoje);
      const cobs = (coberturas.get(a.animal_id) ?? []).filter((d) => !p || d > p.d).sort();
      const ul = ultimoLeite.get(a.animal_id);
      const m = media.get(a.animal_id);
      const car = carencia.get(a.animal_id);
      return {
        brinco: a.brinco ?? "", nome: a.nome ?? "", sexo: a.sexo === "femea" ? "Fêmea" : a.sexo === "macho" ? "Macho" : "",
        nascimento: a.data_nascimento ?? null, nasc_aprox: !!a.nascimento_aproximado,
        idade_meses: a.data_nascimento ? mesesEntre(a.data_nascimento, hoje) : null,
        categoria: CATEGORIAS[a.categoria] ?? a.categoria ?? "", raca: x.raca ?? "", fracao: fracaoTexto(x.fracao_holandes),
        mae: x.mae ?? "", pai: x.pai ?? "", origem: ORIGEM[x.origem] ?? x.origem ?? "", entrada: x.data_entrada ?? null,
        lote: lote.get(a.animal_id) ?? "",
        partos: p ? p.ordem : (a.sexo === "femea" ? 0 : null), ultimo_parto: p?.d ?? null,
        del: a.categoria === "vaca_lactacao" && p ? diasEntre(p.d, hoje) : null,
        ultima_cobertura: cobs.length ? cobs[cobs.length - 1] : null,
        coberturas_ciclo: a.sexo === "femea" ? cobs.length : null,
        prenhe: !!a.prenhe, previsao_parto: a.previsao_parto ?? null,
        leite_ultimo: ul?.t ?? null, leite_ultimo_data: ul?.d ?? null,
        leite_media30: m ? Math.round((m.soma / m.n) * 10) / 10 : null,
        carencia_leite: car?.leite_liberado_em ?? null, carencia_carne: car?.carne_liberada_em ?? null,
        elite: !!x.elite, alertas: (a.alertas ?? []).join(" | "), observacoes: x.observacoes ?? "",
      };
    });
  }

  if (assunto === "leite") {
    return leite.map((l) => {
      const p = partoAte(l.a, l.d);
      return { ...basico(l.a), data: l.d, o1: l.o1 ?? null, o2: l.o2 ?? null, o3: l.o3 ?? null, total: l.t ?? null,
               del: p ? diasEntre(p.d, l.d) : null, partos: p?.ordem ?? null };
    });
  }

  if (assunto === "eventos") {
    return eventos.map((e) => ({ ...basico(e.a), data: e.d, tipo: TIPO_EVENTO[e.t] ?? e.t, tipo_codigo: e.t, descricao: e.x ?? "" }));
  }

  if (assunto === "gastos") {
    const contas = new Map((copias.plano?.plano ?? []).map((p) => [p.id, `${p.codigo} ${p.nome}`]));
    const centros = new Map((copias.plano?.centrosTodos ?? copias.plano?.centros ?? []).map((p) => [p.id, p.nome]));
    return (copias.gastos?.itens ?? []).map((i) => ({
      data: i.d, despesa: i.id, situacao: SITUACAO_DESPESA[i.s] ?? i.s ?? "", fornecedor: i.f ?? "", descricao: i.x ?? "",
      valor: i.v == null ? null : Number(i.v), conta: contas.get(i.c) ?? (i.c ? `conta nº ${i.c}` : "(sem conta)"),
      centro: centros.get(i.k) ?? (i.k ? `centro nº ${i.k}` : "(sem centro)"),
    }));
  }
  return [];
}

// ---------- 2) filtros e ordem ----------
const numeroDe = (v) => {
  if (vazio(v)) return null;
  const n = Number(String(v).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
// "@inicio_ano" e "@hoje" nos modelos prontos
const dataDe = (v, hoje) => (v === "@inicio_ano" ? `${hoje.slice(0, 4)}-01-01` : v === "@hoje" ? hoje : v || null);

export function passa(linha, filtro, tipo, hoje) {
  const v = linha[filtro.coluna];
  switch (filtro.op) {
    case "vazio": return vazio(v);
    case "preenchido": return !vazio(v);
    case "sim": return v === true;
    case "nao": return v !== true;
    default: break;
  }
  if (tipo === "texto") {
    const t = semAcento(v);
    const procura = semAcento(filtro.valor);
    if (filtro.op === "contem") return t.includes(procura);
    if (filtro.op === "nao_contem") return !t.includes(procura);
    if (filtro.op === "igual") return t === procura;
  }
  if (tipo === "numero") {
    if (vazio(v)) return false;
    const a = numeroDe(filtro.valor);
    const b = numeroDe(filtro.valor2);
    if (filtro.op === "maior") return a == null || v > a;
    if (filtro.op === "menor") return a == null || v < a;
    if (filtro.op === "igual") return a == null || v === a;
    if (filtro.op === "entre") return (a == null || v >= a) && (b == null || v <= b);
  }
  if (tipo === "data") {
    if (vazio(v)) return false;
    if (filtro.op === "ultimos") {
      const dias = numeroDe(filtro.valor);
      return dias == null || (v > menosDias(hoje, dias) && v <= hoje);
    }
    if (filtro.op === "entre") {
      const de = dataDe(filtro.valor, hoje);
      const ate = dataDe(filtro.valor2, hoje);
      return (!de || v >= de) && (!ate || v <= ate);
    }
  }
  return true;
}

function comparar(a, b) {
  if (vazio(a) && vazio(b)) return 0;
  if (vazio(a)) return 1; // vazio sempre no fim
  if (vazio(b)) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean") return Number(b) - Number(a); // Sim antes de Não
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" });
}

// modelo = { assunto, colunas: [ids], filtros, ordem, tipos? (só eventos: códigos dos tipos) }
export function aplicar(linhas, modelo, hoje) {
  const defs = new Map(ASSUNTOS[modelo.assunto].colunas.map((x) => [x.id, x]));
  const filtros = (modelo.filtros ?? []).filter((f) => defs.has(f.coluna));
  let saida = linhas.filter((l) => filtros.every((f) => passa(l, f, defs.get(f.coluna).tipo, hoje)));
  if (modelo.tipos?.length) saida = saida.filter((l) => modelo.tipos.includes(l.tipo_codigo));
  const ordem = (modelo.ordem ?? []).filter((o) => defs.has(o.coluna));
  if (ordem.length) {
    saida = [...saida].sort((a, b) => {
      for (const o of ordem) {
        const r = comparar(a[o.coluna], b[o.coluna]);
        if (r !== 0) {
          // "desc" só inverte os preenchidos: o vazio continua no fim
          if (vazio(a[o.coluna]) || vazio(b[o.coluna])) return r;
          return o.desc ? -r : r;
        }
      }
      return 0;
    });
  }
  return saida;
}

// ---------- 3) totais das colunas de número (soma só onde col.soma) ----------
export function totais(colunas, linhas) {
  const saida = {};
  for (const col of colunas) {
    if (col.tipo !== "numero") continue;
    const valores = linhas.map((l) => l[col.id]).filter((v) => typeof v === "number");
    if (!valores.length) continue;
    const soma = valores.reduce((t, v) => t + v, 0);
    saida[col.id] = { soma: col.soma ? Math.round(soma * 100) / 100 : null, media: Math.round((soma / valores.length) * 100) / 100, n: valores.length };
  }
  return saida;
}

// ---------- 4) como mostrar e a planilha ----------
export function formatar(valor, col) {
  if (vazio(valor)) return "";
  if (col.tipo === "data") return String(valor).slice(0, 10).split("-").reverse().join("/");
  if (col.tipo === "simnao") return valor ? "Sim" : "Não";
  if (col.tipo === "numero") {
    return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: col.casas === 2 ? 2 : 0, maximumFractionDigits: col.casas ?? 1 });
  }
  return String(valor);
}

// CSV para o Excel em português: ";" separa as colunas, vírgula nos decimais, sem ponto de milhar,
// e a marca BOM no começo (senão o Excel estraga os acentos).
export function paraCsv(colunas, linhas) {
  const celula = (v, col) => {
    let t;
    if (vazio(v)) t = "";
    else if (col.tipo === "numero") t = String(Math.round(Number(v) * 100) / 100).replace(".", ",");
    else t = formatar(v, col);
    // texto só de dígitos com zero na frente (brinco "033") ou muito comprido: o Excel tiraria os zeros
    // ou viraria 1,23E+15; ="033" faz o Excel mostrar exatamente o texto
    if (col.tipo === "texto" && /^(0\d+|\d{12,})$/.test(t)) return `="${t}"`;
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const cabecalho = colunas.map((col) => celula(col.nome, { tipo: "texto" })).join(";");
  const corpo = linhas.map((l) => colunas.map((col) => celula(l[col.id], col)).join(";"));
  return "\uFEFF" + [cabecalho, ...corpo].join("\r\n") + "\r\n";
}
