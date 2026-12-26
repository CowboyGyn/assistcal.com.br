// Minha Fazenda (etapa A): login pelo Supabase, nome da pessoa e escolha da fazenda.
// A lista de fazendas e a escolhida ficam guardadas no aparelho (abre sem internet).
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { entrar, sair, sessao, consultar, chamar, trocarSenha, pedirLinkSenha, voltaDoLink, criarConta, ErroFazenda } from "../fazenda/api.js";
import { TERMOS_FAZENDA_VERSAO } from "../config.js";
import { ler, apagarTudo, lerFila } from "../fazenda/local.js";
import { lancar, sincronizar, descartar, jaViNovidades, definirBloqueio } from "../fazenda/sincronizar.js";
import { avisoDoUso, linksContato } from "../fazenda/uso.js";
import { GERAL, baixarInventario, baixarCadastros, baixarRecados, baixarDespesas, baixarGerencial, baixarFluxo, baixarConciliacao, baixarFinanceiro, baixarBens, baixarFamilia, baixarPlanejamento } from "../fazenda/carga.js";
import { calcularDre, mesesDoDre } from "../fazenda/dre.js";
import { montarParcelas } from "../fazenda/parcelas.js";
import { pegarLocal, gpsLigado, ligarGps } from "../fazenda/gps.js";
import { ligarPastos, desenharPastos, esconderPastos } from "./pastos.js";
import { desenharRelatorios, esconderRelatorios } from "./relatorios.js";
import { ligarInventario, desenharInventario, esconderInventario } from "./inventario.js";
import { ligarDietas, desenharDietas, esconderDietas } from "./dietas.js";
import { ligarRecolher, irPara } from "./recolher.js";
import { ligarComputador } from "./computador.js";
import { ligarPlanilhaLeite, desenharPlanilhaLeite } from "./leiteplanilha.js";
import { ligarAnaliseLeite, desenharAnaliseLeite, esconderAnaliseLeite } from "./leiteanalise.js";
import { ligarAnaliseRepro, desenharAnaliseRepro, esconderAnaliseRepro } from "./reproanalise.js";
import { ligarAnaliseRecria, desenharAnaliseRecria, esconderAnaliseRecria } from "./recriaanalise.js";
import { ligarAnaliseFinanceira, desenharAnaliseFinanceira, esconderAnaliseFinanceira } from "./financeanalise.js";
import { ligarAnalisePastos, desenharAnalisePastos, esconderAnalisePastos } from "./pastosanalise.js";
import { ligarCentros, desenharCentros } from "./centros.js";
import { ligarContas, desenharContas } from "./contas.js";
import { ligarBens, desenharBens } from "./bens.js";
import { ligarFamilia, desenharFamilia } from "./familia.js";
import { ligarPlanejar, desenharPlanejar } from "./planejar.js";
import { ligarPlanoExec, desenharPlanoExec } from "./planoexec.js";
import { ligarLeiteDiario, desenharLeiteDiario } from "./leitediario.js";
import { ligarTaxas, htmlCustoTotal } from "./custototal.js";
import { ligarConciliacao, desenharConciliacao } from "./conciliacao.js";
import { ligarPagamentos, desenharPagamentos } from "./pagamentos.js";
import { ligarAnimalNovo, preencherAnimalNovo } from "./animalnovo.js";
import { ligarDocumentos, desenharDocumentos, esconderDocumentos } from "./documentos.js";
import { ligarConsultas, desenharConsultas, esconderConsultas } from "./consultas.js";
import { ligarColar, desenharColar, esconderColar } from "./colar.js";
import { sessaoAtual, loginAtivo } from "./login.js";
import { conferirIdentidade } from "../fazenda/identidade.js";

const CHAVE_PERFIL = "minha-fazenda:perfil"; // { nome, fazendas: [{id, nome}], em }
const CHAVE_ESCOLHIDA = "minha-fazenda:fazenda"; // id da fazenda escolhida
const CHAVE_TERMOS = "minha-fazenda:termos"; // { usuario, versao, em, pendente } = aceite dos termos do módulo
// voltou pelo link do e-mail de senha: abre sem o login da calculadora SÓ para criar a senha
// ("senha") ou mostrar que o link venceu ("erro"); some ao fechar a aba (sessionStorage)
const CHAVE_LINK = "minha-fazenda:link-senha";

export function linkDeSenha() {
  try {
    return sessionStorage.getItem(CHAVE_LINK);
  } catch {
    return null;
  }
}
function marcarLink(valor) {
  try {
    if (valor) sessionStorage.setItem(CHAVE_LINK, valor);
    else sessionStorage.removeItem(CHAVE_LINK);
  } catch {
    // sem armazenamento: só não lembra
  }
}

const formEntrar = $("formFazendaEntrar");
const formEsqueci = $("formFazendaEsqueci");
const formSenha = $("formFazendaSenha");
const MIN_SENHA = 6;

// Os mesmos nomes do Python (cadastrar_animal.CATEGORIAS), na mesma ordem
const CATEGORIAS = {
  bezerra_aleitamento: "bezerra aleitamento", bezerra_desmamada: "bezerra desmamada",
  novilha_recria: "novilha recria", novilha_apta: "novilha apta", novilha_prenhe: "novilha prenhe",
  vaca_lactacao: "vaca em lactação", vaca_seca: "vaca seca",
  bezerro_aleitamento: "bezerro aleitamento", bezerro_desmamado: "bezerro desmamado",
  macho_adulto: "macho adulto",
};
const ORDEM = Object.keys(CATEGORIAS);

function lerGuardado(chave) {
  try {
    return JSON.parse(localStorage.getItem(chave));
  } catch {
    return null;
  }
}

function guardar(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // sem armazenamento: vale só enquanto a página estiver aberta
  }
}

// ---------- Mostrar ----------

function mostrar() {
  const s = sessao();
  const aceitar = !!s && !termosAceitos(s); // logado sem o aceite da versão atual: só vê os termos
  const termos = aceitar || lendoTermos;
  $("fazendaTermos").hidden = !termos;
  $("formAceiteFazenda").hidden = !aceitar;
  $("avisoTermosFazenda").hidden = !aceitar;
  $("btnFecharTermosFazenda").hidden = aceitar;
  $("fazendaEntrar").hidden = !!s || termos;
  $("fazendaPainel").hidden = !s || termos;
  $("fazendaOutraPessoa").hidden = true;
  if (aceitar) conferirTermosNoBanco(s); // talvez já tenha aceitado em outro aparelho
  if (!s || termos) return;
  enviarAceite(); // aceite feito sem internet: sobe agora

  const perfil = lerGuardado(CHAVE_PERFIL);
  if (bloquearOutraPessoa(perfil)) {
    atualizarPerfil(); // talvez o celular do perfil tenha mudado no banco
    return;
  }
  $("fazendaNome").textContent = perfil?.nome || s.usuario.email;
  $("fazendaEmail").textContent = s.usuario.email;
  mostrarFazendas(perfil);
  atualizarPerfil(); // busca de novo (se houver internet) e redesenha
}

// A pessoa da calculadora tem que ser a do Minha Fazenda (o mesmo celular). Vale sem internet
// (perfil guardado). Diferente, sem celular no perfil ou sem login na calculadora = bloqueado.
function bloquearOutraPessoa(perfil) {
  if (linkDeSenha() === "senha") return false; // criando a senha pelo link do e-mail
  const calc = loginAtivo() ? sessaoAtual() : { celular: perfil?.celular };
  const b = conferirIdentidade(calc, perfil);
  $("fazendaOutraPessoa").hidden = !b;
  $("fazendaPainel").hidden = !!b;
  if (!b) return false;
  $("textoOutraPessoa").textContent = b.texto;
  $("btnOutraEntrarCalc").hidden = b.motivo !== "sem_calculadora";
  carregarRebanho(null); // esconde os cartões e para de sincronizar
  fazendaDoRebanho = null;
  return true;
}

$("btnOutraSairFazenda").addEventListener("click", () => sairDoModulo());
$("btnOutraEntrarCalc").addEventListener("click", () => {
  marcarLink(null);
  window.dispatchEvent(new HashChangeEvent("hashchange")); // o app mostra o login da calculadora
});

function mostrarFazendas(perfil) {
  const lista = perfil?.fazendas ?? [];
  const escolhida = lerGuardado(CHAVE_ESCOLHIDA);
  const caixa = $("fazendaLista");
  if (!perfil) {
    caixa.innerHTML = `<p class="login-texto">Buscando suas fazendas...</p>`;
    return;
  }
  if (!lista.length) {
    caixa.innerHTML = `<p class="aviso atencao">Você ainda não tem nenhuma fazenda. Crie a sua no botão abaixo
      (60 dias grátis) ou peça ao dono de uma fazenda para incluir você.</p>`;
    $("fazendaEscolhida").textContent = "";
    if ($("formNovaFazenda").hidden) mostrarNovaFazenda(true); // 1ª vez: o formulário já aberto
    return;
  }
  caixa.innerHTML = lista
    .map(
      (f) => `<label class="opcao-fazenda">
        <input type="radio" name="fazenda" value="${f.id}" ${f.id === escolhida ? "checked" : ""}>
        <span>${escapar(f.nome)}</span>
      </label>`,
    )
    .join("");
  const atual = lista.find((f) => f.id === escolhida);
  $("fazendaEscolhida").textContent = atual ? `🏠 ${atual.nome}` : "Escolha a fazenda acima.";
  carregarRebanho(atual?.id);
  $("fazendaAtualizado").textContent = perfil.em
    ? `Lista atualizada em ${new Date(perfil.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
    : "";
}

// Nome da pessoa e fazendas a que ela tem acesso (as regras do banco só devolvem as dela).
async function atualizarPerfil() {
  const s = sessao();
  if (!s) return;
  try {
    const [perfis, fazendas] = await Promise.all([
      consultar("perfis", { select: "nome,celular", id: `eq.${s.usuario.id}` }),
      consultar("fazendas", { select: "id,nome", order: "nome" }),
    ]);
    const perfil = { nome: perfis[0]?.nome || s.usuario.email, celular: perfis[0]?.celular ?? null,
      fazendas, em: new Date().toISOString() };
    guardar(CHAVE_PERFIL, perfil);
    if (bloquearOutraPessoa(perfil)) return;
    if ($("fazendaPainel").hidden && termosAceitos(s)) return mostrar(); // estava bloqueado e agora pode
    // só uma fazenda: já fica escolhida
    if (fazendas.length === 1) guardar(CHAVE_ESCOLHIDA, fazendas[0].id);
    $("fazendaNome").textContent = perfil.nome;
    $("fazendaErro").hidden = true;
    mostrarFazendas(perfil);
  } catch (erro) {
    if (erro instanceof ErroFazenda && erro.sessaoVencida && !sessao()) {
      mostrar(); // venceu de vez: volta para o login
      return;
    }
    // sem internet: fica a lista guardada
    $("fazendaErro").textContent = erro.semInternet ? "📴 Sem internet: mostrando a última lista guardada." : erro.message;
    $("fazendaErro").hidden = false;
  }
}

// ---------- Termos do Minha Fazenda ----------
// O aceite fica no aparelho (vale sem internet) e no banco (a prova, script 61).

let lendoTermos = false; // abriu os termos só para ler (pelo link)
let conferindoTermos = false;

$("versaoTermosFazenda").textContent = TERMOS_FAZENDA_VERSAO;

function termosAceitos(s) {
  const t = lerGuardado(CHAVE_TERMOS);
  return !!t && t.usuario === s.usuario.id && t.versao === TERMOS_FAZENDA_VERSAO;
}

// Sem o aceite no aparelho: procura no banco (aceitou em outro aparelho ou antes de sair).
async function conferirTermosNoBanco(s) {
  if (conferindoTermos) return;
  conferindoTermos = true;
  try {
    const r = await consultar("termos_aceites", {
      select: "versao,aceito_em",
      perfil_id: `eq.${s.usuario.id}`,
      versao: `eq.${TERMOS_FAZENDA_VERSAO}`,
    });
    if (r.length && sessao()?.usuario.id === s.usuario.id) {
      guardar(CHAVE_TERMOS, { usuario: s.usuario.id, versao: r[0].versao, em: r[0].aceito_em });
      mostrar();
    }
  } catch {
    // sem internet: continua a tela de aceite (dá para aceitar sem internet)
  } finally {
    conferindoTermos = false;
  }
}

// Manda ao banco o aceite que ainda não subiu (só o da pessoa logada).
async function enviarAceite() {
  const t = lerGuardado(CHAVE_TERMOS);
  if (!t?.pendente || !navigator.onLine || sessao()?.usuario.id !== t.usuario) return;
  try {
    await chamar("aceitar_termos_fazenda", { p_versao: t.versao, p_aceito_em: t.em, p_navegador: navigator.userAgent });
    const atual = lerGuardado(CHAVE_TERMOS);
    if (atual?.usuario === t.usuario && atual.versao === t.versao) {
      delete atual.pendente;
      guardar(CHAVE_TERMOS, atual);
    }
  } catch {
    // tenta de novo na próxima vez que abrir ou a internet voltar
  }
}
window.addEventListener("online", enviarAceite);

$("formAceiteFazenda").addEventListener("submit", (e) => {
  e.preventDefault();
  const s = sessao();
  const erro = $("erroAceiteFazenda");
  if (!s) return mostrar();
  if (!e.target.elements.aceite.checked) {
    erro.textContent = "Para continuar, marque a caixa “Li e aceito”.";
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  guardar(CHAVE_TERMOS, { usuario: s.usuario.id, versao: TERMOS_FAZENDA_VERSAO, em: new Date().toISOString(), pendente: true });
  e.target.reset();
  window.scrollTo(0, 0);
  mostrar(); // abre o painel e manda o aceite ao banco
});

$("btnRecusarFazenda").addEventListener("click", () => sairDoModulo());

document.querySelectorAll("[data-ver-termos-fazenda]").forEach((b) =>
  b.addEventListener("click", () => {
    lendoTermos = true;
    mostrar();
    window.scrollTo(0, 0);
  }),
);
$("btnFecharTermosFazenda").addEventListener("click", () => {
  lendoTermos = false;
  mostrar();
  window.scrollTo(0, 0);
});

// ---------- Ações ----------

formEntrar.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = formEntrar.elements.email.value;
  const senha = formEntrar.elements.senha.value;
  const erro = $("erroFazendaEntrar");
  if (!email.trim() || !senha) {
    erro.textContent = "Preencha o e-mail e a senha.";
    erro.hidden = false;
    return;
  }
  const botao = formEntrar.querySelector("button[type=submit]");
  botao.disabled = true;
  botao.textContent = "Entrando...";
  try {
    await entrar(email, senha);
    erro.hidden = true;
    formEntrar.reset();
    mostrar();
  } catch (falha) {
    erro.textContent = falha.message;
    erro.hidden = false;
  } finally {
    botao.disabled = false;
    botao.textContent = "Entrar";
  }
});

$("fazendaLista").addEventListener("change", (e) => {
  if (e.target.name !== "fazenda") return;
  guardar(CHAVE_ESCOLHIDA, Number(e.target.value));
  mostrarFazendas(lerGuardado(CHAVE_PERFIL));
});

$("btnFazendaSair").addEventListener("click", () => sairDoModulo());

// ---------- Criar uma fazenda nova (script 113: criar_fazenda; precisa de internet) ----------
const formNovaFazenda = $("formNovaFazenda");
function mostrarNovaFazenda(sim) {
  const formNovaFazenda = $("formNovaFazenda"); // (a lista pode chamar antes desta parte carregar)
  formNovaFazenda.hidden = !sim;
  $("btnNovaFazenda").hidden = sim;
  limparAvisos(formNovaFazenda);
  if (sim) formNovaFazenda.reset();
}
$("btnNovaFazenda").addEventListener("click", () => {
  mostrarNovaFazenda(true);
  formNovaFazenda.elements.nome.focus();
});
$("btnNovaFazendaCancelar").addEventListener("click", () => mostrarNovaFazenda(false));
formNovaFazenda.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formNovaFazenda.elements;
  const botao = formNovaFazenda.querySelector('button[type="submit"]');
  limparAvisos(formNovaFazenda);
  const nome = f.nome.value.trim().replace(/\s+/g, " ");
  if (nome.length < 3) return avisoPerto(f.nome, "Escreva o nome da fazenda (3 letras ou mais).", { area: formNovaFazenda });
  if (!navigator.onLine) return avisoPerto(botao, "📴 Sem internet: criar fazenda precisa de internet.", { area: formNovaFazenda });
  try {
    const r = await chamar("criar_fazenda", { p_nome: nome, p_municipio: f.municipio.value, p_uf: f.uf.value });
    guardar(CHAVE_ESCOLHIDA, r.id); // a fazenda nova já fica escolhida
    mostrarNovaFazenda(false);
    await atualizarPerfil();
    $("fazendaEscolhida").textContent = `🏠 ${r.nome} criada! Você é o dono e tem 60 dias grátis.`;
  } catch (erro) {
    avisoPerto(botao, erro.semInternet ? "📴 Sem internet: tente de novo quando voltar." : erro.message, { area: formNovaFazenda });
  }
}));

// Sair da calculadora sai também do Minha Fazenda (a mesma pessoa nos dois). false = desistiu.
export async function sairDoMinhaFazenda() {
  if (!sessao()) return true;
  return sairDoModulo();
}

async function sairDoModulo() {
  const pendentes = (await minhaFila()).filter((i) => i.situacao === "pendente").length;
  if (pendentes && !confirm(`Há ${pendentes} lançamento(s) que ainda NÃO subiram para o banco.\n` +
                            "Se sair agora, eles serão PERDIDOS. Sair mesmo assim?")) return false;
  await enviarAceite(); // o aceite feito sem internet sobe antes de sair (se der)
  await sair();
  await apagarTudo().catch(() => {}); // as cópias da fazenda não ficam no aparelho
  try {
    localStorage.removeItem(CHAVE_PERFIL);
    localStorage.removeItem(CHAVE_ESCOLHIDA);
  } catch {
    // nada a fazer
  }
  lendoTermos = false;
  mostrar();
  return true;
}

// ---------- Rebanho (cópia no aparelho) ----------

const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const numBr = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const rotulo = (a) => [...new Set([a.brinco, a.nome].filter(Boolean))].join(" - ") || `nº ${a.animal_id}`;

let fazendaDoRebanho = null; // para não desenhar a fazenda errada se a pessoa trocar no meio
let podeRebanhoAgora = false; // 🥛 leite do dia: quem lança no rebanho (cópia dos cadastros)
let baixando = null; // fazenda que está sendo baixada agora (não baixa a mesma duas vezes ao mesmo tempo)

async function carregarRebanho(fazenda) {
  $("fazendaSync").hidden = !fazenda;
  $("fazendaVoz").hidden = !fazenda;
  $("fazendaDocumento").hidden = !fazenda;
  $("fazendaConsultas").hidden = !fazenda;
  $("formLeite").hidden = !fazenda;
  $("fazendaLeiteLote").hidden = !fazenda;
  $("formEvento").hidden = !fazenda;
  $("formAnimalNovo").hidden = !fazenda;
  $("formSanidade").hidden = !fazenda;
  $("formDespesa").hidden = !fazenda;
  $("fazendaRebanho").hidden = !fazenda;
  $("fazendaManejo").hidden = !fazenda;
  $("fazendaLeite").hidden = !fazenda;
  $("fazendaDespesas").hidden = !fazenda;
  $("fazendaGerencial").hidden = !fazenda;
  if (!fazenda) $("fazendaGastos").hidden = true; // com fazenda: só aparece para o financeiro
  if (!fazenda) $("fazendaFluxo").hidden = true;
  if (!fazenda) $("fazendaLocal").hidden = true;
  $("localMensagem").innerHTML = "";
  if (!fazenda) {
    esconderPastos();
    esconderAnaliseLeite();
    esconderAnaliseRepro();
    esconderAnaliseRecria();
    esconderAnaliseFinanceira();
    esconderAnalisePastos();
    esconderRelatorios();
    esconderInventario();
    esconderDietas();
    esconderDocumentos();
    esconderConsultas();
    esconderColar();
    return;
  }
  if (fazendaDoRebanho !== fazenda) {
    $("rebanhoResumo").innerHTML = "";
    $("rebanhoLista").innerHTML = "";
  }
  fazendaDoRebanho = fazenda;
  // 1) a cópia do aparelho, na hora (funciona sem internet)
  await desenharTudo(fazenda);
  // 2) com internet, baixa de novo e redesenha
  if (navigator.onLine) await atualizarRebanho(fazenda);
}

async function atualizarRebanho(fazenda) {
  if (baixando === fazenda) return;
  baixando = fazenda;
  const situacao = $("rebanhoSituacao");
  const botao = $("btnFazendaAtualizar");
  botao.disabled = true;
  botao.textContent = "Sincronizando...";
  try {
    const r = await sincronizar(fazenda); // 1) sobe a fila  2) baixa tudo de novo
    mostrarResultado(r);
    if (fazendaDoRebanho === fazenda) await desenharTudo(fazenda);
    if (r.parou === "sessao") throw new ErroFazenda("Seu acesso venceu: entre de novo para enviar a fila.", { sessaoVencida: true });
    const erro = r.errosDownload.find((e) => e && !e.semInternet);
    if (erro) throw erro;
    if (r.parou === "internet") throw new ErroFazenda("Sem internet.", { semInternet: true });
  } catch (erro) {
    if (fazendaDoRebanho === fazenda) {
      situacao.textContent = (erro.semInternet ? "📴 Sem internet. " : `❌ ${erro.message} `) + situacao.textContent;
    }
    if (erro.sessaoVencida && !sessao()) mostrar(); // volta para o login (a fila continua guardada)
  } finally {
    baixando = null;
    botao.disabled = false;
    botao.textContent = "Sincronizar agora";
  }
}

// Desenha tudo a partir das cópias do aparelho (não precisa de internet).
// Teste grátis / assinatura / só consulta (script 99). Bloqueada: os cartões só de lançar somem
// (CSS .so-consulta) e a fila recusa na hora com a mensagem 🔒 (o banco trava de novo).
function desenharUso(fazenda, cadastros) {
  const uso = cadastros?.valor.uso || null;
  const aviso = avisoDoUso(uso);
  const caixa = $("fazendaUso");
  const bloqueada = aviso?.nivel === "bloqueada";
  definirBloqueio(fazenda, bloqueada ? aviso.texto : null);
  $("fazendaPainel").classList.toggle("so-consulta", bloqueada);
  if (!aviso) {
    caixa.hidden = true;
    caixa.innerHTML = "";
    return;
  }
  const links = linksContato(uso.contato);
  const botoes = [
    links.whatsapp ? `<a href="${escapar(links.whatsapp)}" target="_blank" rel="noopener">💬 WhatsApp ${escapar(uso.contato.whatsapp)}</a>` : "",
    links.email ? `<a href="${escapar(links.email)}">✉️ ${escapar(uso.contato.email)}</a>` : "",
  ].filter(Boolean).join(" · ");
  caixa.className = `aviso ${aviso.nivel === "bloqueada" ? "atencao" : aviso.nivel === "vence" ? "atencao" : "ok"}`;
  caixa.innerHTML = `<p>${escapar(aviso.texto)}</p>${botoes ? `<p class="uso-contato">${botoes}</p>` : ""}`
    + (bloqueada ? `<p class="login-texto">Você continua vendo tudo; os cartões de lançar ficam escondidos até a liberação.</p>` : "");
  caixa.hidden = false;
}

async function desenharTudo(fazenda) {
  const lerCopia = (f, assunto) => ler(f, assunto).catch(() => undefined);
  let [rebanho, despesas, plano, cadastros, gerencial, novidades, historico, manejo, gastos, fluxo, recados, pastos, inventario, dietas, documentos, colar, conciliacao, financeiro, bens, familia, planejamento, leiteDiario] = await Promise.all([
    lerCopia(fazenda, "rebanho"), lerCopia(fazenda, "despesas"), lerCopia(GERAL, "plano"), lerCopia(fazenda, "cadastros"),
    lerCopia(fazenda, "gerencial"), lerCopia(fazenda, "novidades"), lerCopia(fazenda, "historico"), lerCopia(fazenda, "manejo"),
    lerCopia(fazenda, "gastos"), lerCopia(fazenda, "fluxo"), lerCopia(fazenda, "recados"), lerCopia(fazenda, "pastos"),
    lerCopia(fazenda, "inventario"), lerCopia(fazenda, "dietas"), lerCopia(fazenda, "documentos"), lerCopia(fazenda, "colar"),
    lerCopia(fazenda, "conciliacao"), lerCopia(fazenda, "financeiro"), lerCopia(fazenda, "bens"), lerCopia(fazenda, "familia"),
    lerCopia(fazenda, "planejamento"), lerCopia(fazenda, "leite_diario"),
  ]);
  if (fazendaDoRebanho !== fazenda) return; // trocou de fazenda no meio
  // centros de custo DESTA fazenda (script 85): ativos nas listas de escolha, todos para mostrar o nome
  const todosCentros = cadastros?.valor.centros;
  if (plano && todosCentros) {
    plano = { ...plano, valor: { ...plano.valor, centros: todosCentros.filter((c) => c.ativo), centrosTodos: todosCentros } };
  }
  await desenharFila();
  copiaRecados = recados || null;
  await desenharRecados();
  await desenharDocumentos(documentos);
  desenharConsultas({ rebanho, despesas, gerencial, gastos }, CATEGORIAS);
  desenharColar(colar, cadastros, rebanho, await minhaFila());
  desenharNovidades(novidades?.valor || []);
  copiaHistorico = historico || null;
  desenharRebanho(rebanho);
  desenharManejo(manejo);
  await desenharPastos(pastos, rebanho);
  desenharAnalisePastos(pastos);
  await desenharDietas(dietas);
  await desenharControleLeite();
  if (rebanho) desenharAnaliseLeite(historico || null, rebanho);
  if (rebanho) desenharAnaliseRepro(historico || null, rebanho);
  if (rebanho) desenharAnaliseRecria(historico || null, rebanho);
  preencherVacas(rebanho);
  await desenharPlanilhaLeite();
  preencherEvento(rebanho, cadastros);
  preencherAnimalNovo(rebanho, cadastros, despesas);
  preencherSanidade(rebanho, cadastros);
  preencherDespesa(plano);
  desenharUso(fazenda, cadastros);
  await desenharLocal(cadastros);
  await desenharDespesas(despesas, plano, cadastros);
  desenharGerencial(gerencial);
  desenharAnaliseFinanceira(gerencial);
  copiaGastos = gastos || null;
  planoGastos = plano?.valor || null;
  desenharGastos();
  desenharInventario(inventario);
  desenharRelatorios({ rebanho, historico, pastos, gastos, plano, cadastros });
  desenharFluxo(fluxo);
  desenharCentros(cadastros);
  desenharContas(cadastros, gerencial);
  desenharBens(bens, plano);
  desenharFamilia(familia, plano);
  desenharPlanejar(planejamento, leiteDiario);
  desenharPlanoExec(planejamento);
  podeRebanhoAgora = Boolean(cadastros?.valor?.podeRebanho);
  await desenharLeiteDiario(leiteDiario);
  desenharConciliacao(conciliacao, plano, financeiro);
  desenharPagamentos(financeiro);
}

// ---------- Recado de voz (etapa F3, script 63): gravar agora, a IA entende depois ----------
const TIPOS_GRAVACAO = ["audio/mp4", "audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm"];
const MAX_GRAVACAO_S = 120;
const SITUACAO_RECADO = {
  esperando: "🕐 Na fila da IA", lendo: "🎧 A IA está ouvindo", entendido: "✅ Entendi", erro: "❌ Não deu certo",
};
const minSeg = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
let copiaRecados = null;
let gravador = null;
let gravado = null; // { blob, tipo, duracao_s }
let relogioVoz = null;

function erroVoz(texto) {
  $("erroVoz").textContent = texto;
  $("erroVoz").hidden = !texto;
}

function limparGravacao() {
  if ($("vozAudio").src) URL.revokeObjectURL($("vozAudio").src);
  $("vozAudio").removeAttribute("src");
  gravado = null;
  $("vozPrevia").hidden = true;
  $("vozSituacao").hidden = true;
  $("btnGravar").hidden = false;
}

async function comecarGravar() {
  erroVoz("");
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    erroVoz("Este navegador não grava áudio. Use o Chrome, o Opera ou o Edge atualizados.");
    return;
  }
  let fluxo;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    erroVoz("Não consegui usar o microfone. Libere o microfone para este site nas configurações do navegador.");
    return;
  }
  const tipo = TIPOS_GRAVACAO.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const pedacos = [];
  const inicio = Date.now();
  gravador = new MediaRecorder(fluxo, tipo ? { mimeType: tipo } : undefined);
  gravador.ondataavailable = (e) => e.data.size && pedacos.push(e.data);
  gravador.onstop = () => {
    clearInterval(relogioVoz);
    fluxo.getTracks().forEach((f) => f.stop()); // desliga o microfone
    const tipoFinal = gravador.mimeType || tipo || "audio/webm";
    gravado = { blob: new Blob(pedacos, { type: tipoFinal }), tipo: tipoFinal, duracao_s: Math.round((Date.now() - inicio) / 1000) };
    gravador = null;
    const botao = $("btnGravar");
    botao.textContent = "🎙️ Gravar";
    botao.classList.remove("gravando");
    if (gravado.duracao_s < 1 || !gravado.blob.size) {
      limparGravacao();
      erroVoz("A gravação ficou vazia. Toque em Gravar, fale e depois toque em Parar.");
      return;
    }
    botao.hidden = true;
    $("vozAudio").src = URL.createObjectURL(gravado.blob);
    $("vozSituacao").textContent = `🎙️ Gravado: ${minSeg(gravado.duracao_s)}. Ouça e envie (ou apague e grave de novo).`;
    $("vozPrevia").hidden = false;
  };
  gravador.start();
  const botao = $("btnGravar");
  botao.textContent = "⏹️ Parar";
  botao.classList.add("gravando");
  const mostrarTempo = () => {
    const s = (Date.now() - inicio) / 1000;
    $("vozSituacao").textContent = `⏺️ Gravando... ${minSeg(s)} (máximo ${minSeg(MAX_GRAVACAO_S)})`;
    if (s >= MAX_GRAVACAO_S && gravador?.state === "recording") gravador.stop();
  };
  $("vozSituacao").hidden = false;
  mostrarTempo();
  relogioVoz = setInterval(mostrarTempo, 500);
}

$("btnGravar").addEventListener("click", () => {
  if (gravador?.state === "recording") gravador.stop();
  else comecarGravar();
});
$("btnVozApagar").addEventListener("click", limparGravacao);

// Recado ESCRITO (script 89): entra na fila do aparelho e vai para a mesma fila da IA do recado de voz.
$("btnVozTexto").addEventListener("click", umDeCadaVez(async () => {
  const fazenda = fazendaDoRebanho;
  const texto = $("vozTexto").value.trim();
  if (fazenda == null) return;
  if (texto.length < 3) {
    erroVoz("Escreva a pergunta ou o recado.");
    return;
  }
  erroVoz("");
  try {
    await lancar(fazenda, "recado_texto", { texto }, `✍️ “${texto.length > 60 ? `${texto.slice(0, 60)}…` : texto}”`);
    $("vozTexto").value = "";
    await desenharFila();
    await desenharRecados();
    atualizarRebanho(fazenda); // sobe agora, se houver internet
  } catch (falha) {
    erroVoz(falha.message);
  }
}));

$("btnVozEnviar").addEventListener("click", async () => {
  const fazenda = fazendaDoRebanho;
  if (!gravado || fazenda == null) return;
  const botao = $("btnVozEnviar");
  botao.disabled = true;
  try {
    await lancar(fazenda, "recado_voz", { tipo: gravado.tipo, duracao_s: gravado.duracao_s },
                 `🎤 Recado de voz (${minSeg(gravado.duracao_s)})`, { audio: gravado.blob });
    limparGravacao();
    await desenharFila();
    await desenharRecados();
    atualizarRebanho(fazenda); // sobe agora, se houver internet
  } catch (falha) {
    erroVoz(falha.message);
  } finally {
    botao.disabled = false;
  }
});

// Lista: os que esperam internet (fila do aparelho) + os do banco (na fila da IA, entendidos, com erro).
async function desenharRecados() {
  const fila = (await minhaFila()).filter((i) => i.fazenda === fazendaDoRebanho);
  const subindo = fila.filter((i) => ["recado_voz", "recado_texto"].includes(i.operacao) && i.situacao === "pendente");
  // decisão (lançar/descartar) já tomada e ainda na fila: não mostra os botões de novo
  const decididos = new Set(fila.filter((i) => i.operacao === "recado_decidir").map((i) => i.dados.codigo));
  const lista = copiaRecados?.valor || [];
  const linhas = [
    ...subindo.map((i) => `<div class="animal"><strong>⏳ ${escapar(i.resumo)}</strong>
      <span class="animal-cat">${i.operacao === "recado_texto" ? "escrito" : "gravado"} em ${quando(i.criada_em)}: esperando internet para subir</span></div>`),
    ...lista.map((r) => {
      const pergunta = r.situacao === "entendido" && r.proposta?.intencao === "pergunta";
      const titulo = pergunta ? "💬 Resposta" : SITUACAO_RECADO[r.situacao] || r.situacao;
      const cabeca = `<strong>${titulo}</strong>
        <span class="animal-cat">${r.escrito ? "escrito" : "gravado"} em ${quando(r.gravado_em || r.enviado_em)}${r.duracao_s ? ` · ${minSeg(r.duracao_s)}` : ""}</span>`;
      // recado escrito (script 89): mostra o que a pessoa escreveu; de voz: o que a IA ouviu
      const ouviu = r.escrito ? `<p class="voz-texto">✍️ “${escapar(r.escrito)}”</p>`
        : r.texto ? `<p class="voz-texto">🎤 “${escapar(r.texto)}”</p>` : "";
      const erro = r.erro ? `<p class="animal-alerta">${escapar(r.erro)}</p>` : "";
      const ocupada = r.situacao === "esperando" && r.aviso
        ? `<p class="login-texto">⏳ A IA está ocupada agora; eu tento de novo sozinho (pode levar algumas horas).</p>` : "";
      if (decididos.has(r.codigo)) {
        return `<div class="animal">${cabeca}${ouviu}<p class="login-texto">⏳ Decisão esperando subir.</p></div>`;
      }
      let corpo = "";
      let botoes = "";
      if (pergunta) {
        corpo = `<p class="consulta-resposta">${escapar(r.proposta.resposta || "")}</p>`;
        botoes = `<button type="button" class="link" data-recado-descartar="${r.codigo}" data-ja-vi="1">Já vi</button>`;
      } else if (r.situacao === "entendido") {
        const itens = r.proposta?.itens || [];
        corpo = itens.map((it) => `<div class="voz-item"><p class="voz-linha">${escapar(it.linha)}</p>
          ${it.erros.map((e) => `<p class="animal-alerta">❌ ${escapar(e)}</p>`).join("")}
          ${it.avisos.map((a) => `<p class="login-texto">⚠️ ${escapar(a)}</p>`).join("")}</div>`).join("");
        botoes = (r.proposta?.pode
          ? `<button type="button" class="primario" data-recado-lancar="${r.codigo}">✅ Está certo: lançar</button>`
          : `<p class="animal-alerta">Com erro não dá para lançar: grave de novo, corrigindo.</p>`)
          + `<button type="button" class="link" data-recado-descartar="${r.codigo}">Descartar</button>`;
      } else if (r.situacao === "erro") {
        botoes = `<button type="button" class="link" data-recado-descartar="${r.codigo}">Descartar (já vi)</button>`;
      }
      return `<div class="animal">${cabeca}${ouviu}${erro}${ocupada}${corpo}${botoes}</div>`;
    }),
  ];
  const situacao = copiaRecados?.em && lista.length ? `<p class="login-texto">Situação de ${quando(copiaRecados.em)}: sincronize para ver as novidades.</p>` : "";
  $("vozLista").innerHTML = linhas.length ? situacao + linhas.join("") : "";
  espiarRecados(lista);
}

// Enquanto algum recado está na fila da IA, busca a situação de novo a cada 20 s (só esta lista):
// a resposta de uma pergunta aparece sem precisar sincronizar.
let espiandoRecados = null;
function espiarRecados(lista) {
  if (!lista.some((r) => ["esperando", "lendo"].includes(r.situacao))) {
    clearTimeout(espiandoRecados);
    espiandoRecados = null;
    return;
  }
  if (espiandoRecados) return;
  espiandoRecados = setTimeout(async () => {
    espiandoRecados = null;
    const fazenda = fazendaDoRebanho;
    if (fazenda == null || !navigator.onLine || $("fazendaVoz").hidden) return;
    try {
      const recados = await baixarRecados(fazenda);
      if (fazendaDoRebanho !== fazenda) return;
      copiaRecados = { valor: recados, em: new Date().toISOString() };
      await desenharRecados();
    } catch {
      espiarRecados(lista); // sem internet agora: tenta depois
    }
  }, 20000);
}

$("vozLista").addEventListener("click", async (e) => {
  const lancarCod = e.target.dataset.recadoLancar;
  const descartarCod = e.target.dataset.recadoDescartar;
  const fazenda = fazendaDoRebanho;
  if ((!lancarCod && !descartarCod) || fazenda == null) return;
  e.target.disabled = true;
  try {
    if (lancarCod) {
      const r = (copiaRecados?.valor || []).find((x) => x.codigo === lancarCod);
      if (!r?.proposta?.pode) return;
      for (const it of r.proposta.itens) await lancar(fazenda, it.operacao, it.dados, it.resumo);
      await lancar(fazenda, "recado_decidir", { codigo: lancarCod, decisao: "usado" }, "🎤 Recado de voz lançado");
    } else {
      if (!e.target.dataset.jaVi && !confirm("Descartar este recado? Nada dele será lançado.")) return;
      await lancar(fazenda, "recado_decidir", { codigo: descartarCod, decisao: "descartado" }, "🗑️ Recado de voz descartado");
    }
    await desenharFila();
    await desenharRecados();
    atualizarRebanho(fazenda);
  } finally {
    e.target.disabled = false;
  }
});

// ---------- Local da fazenda (etapa F1, script 60) ----------
const MAX_PRECISAO = 200; // a mesma regra do banco (app_fazenda_local)
const grau = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 5, maximumFractionDigits: 5 });
let podeGravarLocal = false;

async function desenharLocal(copia) {
  const c = copia?.valor;
  const local = c?.local || {};
  podeGravarLocal = !!c?.podeLocal;
  const esperando = (await minhaFila()).some((i) => i.operacao === "fazenda_local" && i.fazenda === fazendaDoRebanho
                                                    && i.situacao === "pendente");
  let texto;
  if (local.latitude != null) {
    const mapa = `https://www.google.com/maps?q=${local.latitude},${local.longitude}`;
    texto = `📍 Local da fazenda: ${grau(local.latitude)}, ${grau(local.longitude)}` +
      (local.precisao_m != null ? ` (± ${Math.round(local.precisao_m)} m)` : "") +
      ` · <a href="${mapa}" target="_blank" rel="noopener">ver no mapa</a>`;
  } else {
    texto = "📍 O local da fazenda ainda não foi gravado." +
      (podeGravarLocal ? "" : " Só o dono ou o gerente pode gravar.");
  }
  if (esperando) texto += "<br>⏳ Local novo esperando subir (sincronize com internet).";
  $("localSituacao").innerHTML = texto;
  $("btnLocalFazenda").hidden = !podeGravarLocal;
  $("btnLocalFazenda").textContent = local.latitude != null
    ? "📍 Trocar o local da fazenda (estou na sede)" : "📍 Gravar o local da fazenda (estou na sede)";
  $("fazendaLocal").hidden = false;
}

$("btnLocalFazenda").addEventListener("click", async () => {
  const fazenda = fazendaDoRebanho;
  const caixa = $("localMensagem");
  const botao = $("btnLocalFazenda");
  if (fazenda == null) return;
  botao.disabled = true;
  caixa.innerHTML = `<p class="login-texto">📡 Procurando o GPS... (pode levar alguns segundos)</p>`;
  const l = await pegarLocal({ precisa: true, maximoMs: 20000 });
  botao.disabled = false;
  if (l.lat == null) {
    caixa.innerHTML = `<p class="aviso atencao">Não consegui a localização: ${escapar(l.erro)}.` +
      (l.negado ? " Libere a localização para este site nas configurações do navegador e tente de novo." : "") + "</p>";
    return;
  }
  if (l.precisao_m > MAX_PRECISAO) {
    caixa.innerHTML = `<p class="aviso atencao">O GPS está impreciso (± ${l.precisao_m} m). ` +
      "Vá para um lugar aberto, espere um pouco e tente de novo.</p>";
    return;
  }
  const nome = lerGuardado(CHAVE_PERFIL)?.fazendas?.find((f) => f.id === fazenda)?.nome || "a fazenda";
  if (!confirm(`Gravar este ponto (${grau(l.lat)}, ${grau(l.lon)}, ± ${l.precisao_m} m) como o local de ${nome}?`)) {
    caixa.innerHTML = "";
    return;
  }
  await lancar(fazenda, "fazenda_local", { latitude: l.lat, longitude: l.lon, precisao_m: l.precisao_m },
               `📍 Local da fazenda (± ${l.precisao_m} m)`);
  caixa.innerHTML = ""; // o ⏳ aparece na linha do local e o ✅ no quadro 🔄 Sincronização
  await desenharLocal(await ler(fazenda, "cadastros").catch(() => undefined));
  atualizarRebanho(fazenda); // sincroniza agora (se houver internet) e redesenha
});

// Local de cada lançamento: liga/desliga neste aparelho (etapa F2)
$("gpsLancamentos").checked = gpsLigado();
$("gpsLancamentos").addEventListener("change", (e) => ligarGps(e.target.checked));

// ---------- Fluxo de caixa (script 58): igual ao fluxo_caixa.py, por fazenda ----------
function desenharFluxo(copia) {
  const f = copia?.valor;
  $("fazendaFluxo").hidden = !f?.financeiro || fazendaDoRebanho == null;
  if (!f?.financeiro) return;
  const mesAtual = hojeIso().slice(0, 7);
  $("fluxoSituacao").textContent = `Realizado (movimentos das contas, sem transferências) + previsto (parcelas abertas). ` +
    `Calculado em ${dataBr(f.hoje)} · cópia de ${quando(copia.em)}.`;

  // saldo mês a mês: parte do saldo inicial das contas e soma realizado + previsto
  let saldo = Number(f.saldo_inicial);
  const linhas = f.meses.map((m) => {
    const ent = Number(m.ent_real) + Number(m.ent_prev), sai = Number(m.sai_real) + Number(m.sai_prev);
    saldo += ent - sai;
    const previsto = Number(m.ent_prev) || Number(m.sai_prev);
    return { mes: m.mes, ent, sai, res: ent - sai, saldo, previsto };
  });
  const negativos = linhas.filter((l) => l.saldo < 0 && l.mes >= mesAtual);
  const proximas = f.proximas || [];
  const somaTipo = (tipo) => proximas.filter((p) => p.tipo === tipo).reduce((s, p) => s + Number(p.valor), 0);
  $("fluxoResumo").innerHTML = `<div class="rebanho-numeros">
      <div><b>R$ ${brl(f.saldo_atual)}</b><span>saldo hoje nas contas</span></div>
      <div><b>R$ ${brl(somaTipo("pagar"))}</b><span>a pagar em 30 dias</span></div>
      <div><b>R$ ${brl(somaTipo("receber"))}</b><span>a receber em 30 dias</span></div>
      <div><b>${f.vencidas.qtd}</b><span>parcela(s) vencida(s)</span></div>
    </div>
    ${f.vencidas.qtd ? `<p class="animal-alerta">⚠️ Vencidas e não pagas: R$ ${brl(f.vencidas.pagar)} a pagar, R$ ${brl(f.vencidas.receber)} a receber (somadas no mês atual).</p>` : ""}
    ${negativos.length ? `<p class="animal-alerta">⚠️ Saldo previsto NEGATIVO em ${negativos.map((l) => mesBr(l.mes)).join(", ")}.</p>` : ""}`;

  // mostra os últimos 12 meses que já passaram + todos os futuros
  const visiveis = linhas.filter((l, i) => l.mes >= mesAtual || linhas.filter((x) => x.mes < mesAtual).length - i <= 12);
  $("fluxoMeses").innerHTML = linhas.length
    ? `<table class="tabela-dre"><thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Saldo</th></tr></thead><tbody>
        ${visiveis.map((l) => `<tr${l.mes === mesAtual ? ' class="total"' : ""}>
            <td>${mesBr(l.mes)}${l.previsto ? " *" : ""}</td>
            <td class="num">${brl(l.ent)}</td><td class="num">${brl(l.sai)}</td>
            <td class="num">${valorBr(l.saldo)}${l.saldo < 0 && l.mes >= mesAtual ? " ⚠️" : ""}</td></tr>`).join("")}
      </tbody></table>
      <p class="animal-cat">* tem valor previsto (parcelas abertas). Linha em destaque = mês atual.</p>`
    : `<p class="animal-cat">Nenhum movimento nem parcela em aberto.</p>`;

  $("fluxoProximas").innerHTML = proximas.length
    ? `<strong>📅 Vencidas e próximos 30 dias</strong><ul class="ficha-eventos">${proximas.map((p) => {
        const venceu = p.vencimento < hojeIso();
        return `<li><span class="ficha-data">${dataBr(p.vencimento)}</span> ${venceu ? "⚠️ " : ""}${p.tipo === "pagar" ? "🔻 pagar" : "🔺 receber"}
          <b>R$ ${brl(p.valor)}</b> · ${escapar(p.quem || "")}${p.despesa_id ? ` (despesa nº ${p.despesa_id}, parcela ${p.numero})` : p.receita_id ? ` (receita nº ${p.receita_id}, parcela ${p.numero})` : ""}${p.conta ? ` · ${escapar(p.conta)}` : ""}</li>`;
      }).join("")}</ul>`
    : `<p class="animal-cat">Nenhuma parcela vencida nem vencendo nos próximos 30 dias.</p>`;
}

// ---------- Gastos do período (script 57): filtra e agrupa no aparelho ----------
let copiaGastos = null;
let planoGastos = null;
const primeiroDia = (ano, mes) => `${ano}-${String(mes).padStart(2, "0")}-01`; // mes 1..12 (pode passar do ano)
function periodoGastos(escolha) {
  const hoje = hojeIso();
  const ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7));
  const voltar = (n) => { const d = new Date(ano, mes - 1 - n, 1); return primeiroDia(d.getFullYear(), d.getMonth() + 1); };
  if (escolha === "mes") return [voltar(0), hoje];
  if (escolha === "mes_passado") { const ini = voltar(1); return [ini, new Date(Date.UTC(ano, mes - 1, 0)).toISOString().slice(0, 10)]; }
  if (escolha === "3m") return [voltar(2), hoje];
  if (escolha === "ano") return [`${ano}-01-01`, hoje];
  if (escolha === "12m") return [voltar(11), hoje];
  return null;
}
function aplicarPeriodo() {
  const p = periodoGastos($("gastosPeriodo").value);
  if (p) [$("gastosInicio").value, $("gastosFim").value] = p;
}

function desenharGastos() {
  const g = copiaGastos?.valor;
  $("fazendaGastos").hidden = !g?.financeiro || fazendaDoRebanho == null;
  if (!g?.financeiro) return;
  if (!$("gastosInicio").value) aplicarPeriodo();
  const ini = $("gastosInicio").value, fim = $("gastosFim").value;
  const busca = semAcento($("gastosBusca").value.trim());
  const contas = new Map((planoGastos?.plano || []).map((c) => [c.id, c]));
  const centros = new Map((planoGastos?.centrosTodos || planoGastos?.centros || []).map((c) => [c.id, c.nome]));
  const nomeConta = (id) => (contas.get(id) ? `${contas.get(id).codigo} ${contas.get(id).nome}` : "(sem conta: o financeiro escolhe)");
  const itens = g.itens.filter((i) => (!ini || i.d >= ini) && (!fim || i.d <= fim) &&
    (!busca || semAcento(`${i.f || ""} ${i.x || ""} ${contas.get(i.c)?.nome || ""}`).includes(busca)));

  const avisoData = ini && ini < g.desde ? ` ⚠️ O aparelho só tem gastos a partir de ${dataBr(g.desde)}.` : "";
  $("gastosSituacao").textContent = `${itens.length} item(ns) · cópia de ${quando(copiaGastos.em)}.${avisoData}`;
  const soma = (lista, s) => lista.filter((i) => !s || i.s === s).reduce((t, i) => t + Math.round(Number(i.v) * 100), 0) / 100;
  const total = soma(itens), aprovado = soma(itens, "aprovada"), pendente = soma(itens, "pendente");
  $("gastosResumo").innerHTML = `<div class="rebanho-numeros">
      <div><b>R$ ${brl(total)}</b><span>total</span></div>
      <div><b>R$ ${brl(aprovado)}</b><span>aprovado</span></div>
      <div><b>R$ ${brl(pendente)}</b><span>pendente ⏳</span></div>
      <div><b>${new Set(itens.map((i) => i.id)).size}</b><span>despesa(s)</span></div>
    </div>`;
  if (!itens.length) {
    $("gastosGrupos").innerHTML = `<p class="animal-cat">Nenhum gasto neste período${busca ? " com essa palavra" : ""}.</p>`;
    $("gastosMaiores").innerHTML = "";
    return;
  }

  // agrupa (conta, centro ou fornecedor), do maior para o menor
  const modo = $("gastosAgrupar").value;
  const chave = (i) => (modo === "conta" ? nomeConta(i.c) : modo === "centro" ? centros.get(i.k) || "(sem centro)" : i.f || "(sem fornecedor)");
  const grupos = new Map();
  for (const i of itens) (grupos.get(chave(i)) || grupos.set(chave(i), []).get(chave(i))).push(i);
  const linhaItem = (i) => `<li><span class="ficha-data">${dataBr(i.d)}</span> ${i.s === "pendente" ? "⏳ " : ""}nº ${i.id} ${escapar([i.f, i.x].filter(Boolean).join(" · "))} <b>R$ ${brl(i.v)}</b></li>`;
  $("gastosGrupos").innerHTML = [...grupos.entries()]
    .map(([nome, lista]) => [nome, lista, soma(lista)])
    .sort((a, b) => b[2] - a[2])
    .map(([nome, lista, valor]) => {
      const pend = soma(lista, "pendente");
      return `<details class="manejo">
        <summary><span>${escapar(nome)}</span><span class="manejo-n">R$ ${brl(valor)}</span></summary>
        <p class="animal-cat">${numBr((valor / total) * 100)}% do total${pend ? ` · ⏳ R$ ${brl(pend)} pendente` : ""} · ${lista.length} item(ns)</p>
        <ul class="ficha-eventos">${lista.map(linhaItem).join("")}</ul>
      </details>`;
    })
    .join("");
  $("gastosMaiores").innerHTML = `<strong>🔝 5 maiores itens</strong><ul class="ficha-eventos">${
    [...itens].sort((a, b) => b.v - a.v).slice(0, 5).map(linhaItem).join("")}</ul>`;
}
$("gastosPeriodo").addEventListener("change", () => { aplicarPeriodo(); desenharGastos(); });
for (const id of ["gastosInicio", "gastosFim"]) {
  $(id).addEventListener("change", () => { $("gastosPeriodo").value = "outro"; desenharGastos(); });
}
$("gastosAgrupar").addEventListener("change", desenharGastos);
$("gastosBusca").addEventListener("input", desenharGastos);

// ---------- Gerencial: saldos e DRE (cópia da última sincronização) ----------

let copiaGerencial = null;
const mesBr = (iso) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const valorBr = (v) => `<span class="${v < 0 ? "negativo" : ""}">${brl(v)}</span>`;
const litroBr = (v) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }));

function desenharGerencial(copia) {
  copiaGerencial = copia;
  const situacao = $("gerencialSituacao");
  const campoMes = $("gerencialMesCampo");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixado neste aparelho.";
    $("gerencialSaldos").innerHTML = "";
    $("gerencialDre").innerHTML = "";
    campoMes.hidden = true;
    return;
  }
  const { dre, saldos } = copia.valor;
  if (!dre.length && !saldos.length) {
    situacao.textContent = "Sem dados gerenciais (ou você não é do financeiro desta fazenda).";
    $("gerencialSaldos").innerHTML = "";
    $("gerencialDre").innerHTML = "";
    campoMes.hidden = true;
    return;
  }
  situacao.textContent = `Números da última sincronização (${quando(copia.em)}). Lançamentos novos entram quando sincronizar.`;

  const total = saldos.reduce((s, c) => s + Number(c.saldo_atual), 0);
  $("gerencialSaldos").innerHTML = saldos.length
    ? `<table class="tabela-dre"><tbody>
        ${saldos.map((c) => `<tr><td>${escapar(c.nome)}</td><td class="num">${valorBr(Number(c.saldo_atual))}</td></tr>`).join("")}
        <tr class="total"><td>Saldo total</td><td class="num">${valorBr(total)}</td></tr>
      </tbody></table>`
    : `<p class="login-texto">Nenhuma conta financeira ativa nesta fazenda: cadastre em <b>🏦 Contas financeiras</b> para ver os saldos aqui.</p>`;

  const meses = mesesDoDre(dre);
  campoMes.hidden = !meses.length;
  const seletor = $("gerencialMes");
  const antes = seletor.value;
  seletor.innerHTML = meses.map((m) => `<option value="${m}">${mesBr(m)}</option>`).join("");
  if (meses.includes(antes)) seletor.value = antes;
  desenharDre();
}

function desenharDre() {
  const caixa = $("gerencialDre");
  const mes = $("gerencialMes").value;
  if (!copiaGerencial || !mes) {
    caixa.innerHTML = "";
    return;
  }
  const { dre, litros } = copiaGerencial.valor;
  const l = litros.find((x) => x.competencia === mes);
  const d = calcularDre(dre, mes, l ? Number(l.litros) : 0);
  const linha = (nome, v, classe = "", porLitro = null) =>
    `<tr class="${classe}"><td>${escapar(nome)}</td><td class="num">${valorBr(v)}</td><td class="num">${litroBr(porLitro)}</td></tr>`;
  const sub = (itens) => itens.map((i) => linha(i.nome, i.valor, "sub", d.litros ? i.valor / d.litros : null)).join("");
  caixa.innerHTML = `
    <p class="login-texto">${d.litros ? `Litros vendidos: ${d.litros.toLocaleString("pt-BR")}` : "Sem demonstrativo de leite neste mês (sem R$/litro)."}</p>
    <table class="tabela-dre">
      <tr><td></td><td class="num">R$</td><td class="num">R$/L</td></tr>
      ${sub(d.receitas)}${linha("Receita bruta", d.receitaBruta, "total", d.litros ? d.receitaBruta / d.litros : null)}
      ${sub(d.impostos)}${linha("Receita líquida", d.receitaLiquida, "total", d.porLitro.receitaLiquida)}
      ${sub(d.custos)}${linha("COE", d.coe, "total", d.porLitro.coe)}
      ${linha("Margem bruta", d.margemBruta, "total", d.porLitro.margemBruta)}
      ${sub(d.financeiro)}${linha("Resultado do mês", d.resultado, "total", d.porLitro.resultado)}
    </table>
    ${d.coePorCentro.length ? `<p class="login-texto">COE por centro: ${d.coePorCentro.map((c) => `${escapar(c.centro)} ${Math.round(c.pct)}%`).join(" · ")}</p>` : ""}
    <p class="login-texto">${[
      d.pctAlimentacao != null ? `Alimentação no COE: ${Math.round(d.pctAlimentacao)}%` : "",
      d.pctMargem != null ? `Margem bruta sobre a receita: ${d.pctMargem.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "",
    ].filter(Boolean).join(" · ")}</p>
    ${htmlCustoTotal(d, copiaGerencial.valor.custos, mes, valorBr, litroBr)}`;
}

$("gerencialMes").addEventListener("change", desenharDre);

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ORIGEM = { whatsapp: "WhatsApp", audio: "áudio", texto: "texto", foto: "foto", manual: "manual", extrato: "extrato", app: "app" };

const FORMAS = ["pix", "boleto", "dinheiro", "transferencia", "cartao", "debito_automatico", "desconto_leite", "cheque", "outro"];
const NOME_FORMA = { transferencia: "transferência", cartao: "cartão", debito_automatico: "débito automático", desconto_leite: "desconto no leite" };
let despesaAberta = null; // nº da despesa com a revisão aberta
let copiaDespesas = null; // { despesas, contas, financeiro, plano, centros } da última vez que desenhou

async function desenharDespesas(copia, plano, cadastros) {
  const situacao = $("despesasSituacao");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixadas neste aparelho.";
    $("despesasLista").innerHTML = "";
  } else {
    const { despesas, contas, financeiro } = copia.valor;
    copiaDespesas = { despesas, contas, financeiro, plano: plano?.valor.plano || [], centros: plano?.valor.centros || [] };
    // o que já está na fila para cada despesa (aprovação/rejeição esperando subir)
    const naFila = {};
    for (const i of await minhaFila()) {
      if (i.situacao === "pendente" && (i.operacao === "despesa_aprovar" || i.operacao === "despesa_rejeitar")) naFila[i.dados.despesa_id] = i.operacao;
    }
    if (despesaAberta && (!despesas.some((d) => d.id === despesaAberta) || naFila[despesaAberta])) despesaAberta = null;
    const total = despesas.reduce((s, d) => s + Number(d.valor_total), 0);
    // no computador (etapa H3) a revisão abre ao lado da lista, não dentro dela
    const aoLado = $("fazendaPainel").classList.contains("pc");
    situacao.textContent = despesas.length
      ? `${despesas.length} pendente(s), total R$ ${brl(total)} · cópia de ${quando(copia.em)}`
      : `Nenhuma despesa pendente 🎉 · cópia de ${quando(copia.em)}`;
    // revisão aberta no meio do preenchimento: não redesenha a lista (a sincronização automática apagaria as escolhas)
    if (despesaAberta && document.querySelector(`form.revisar[data-despesa="${despesaAberta}"]`)) return desenharResumoCadastros(copia, plano, cadastros);
    $("despesasLista").innerHTML = despesas
      .map((d) => {
        // despesa sem nota (áudio/texto) não tem fornecedor: mostra o item
        const nome = d.fornecedor_nome || d.despesa_itens.map((i) => i.descricao).join(", ") || "(sem descrição)";
        const quem = [d.lancado?.nome, ORIGEM[d.origem] || d.origem, dataBr(d.data_emissao)].filter(Boolean).join(" · ");
        const alertas = (d.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("");
        let acao = "";
        if (naFila[d.id]) {
          acao = `<p class="animal-cat">⏳ ${naFila[d.id] === "despesa_aprovar" ? "Aprovação" : "Rejeição"} esperando para subir.</p>`;
        } else if (financeiro) {
          acao = despesaAberta === d.id
            ? (aoLado ? `<p class="animal-cat">✏️ Revisando ao lado →</p>` : formRevisar(d))
            : `<button type="button" class="link" data-revisar="${d.id}">Revisar e aprovar</button>`;
        }
        return `<div class="animal${despesaAberta === d.id ? " escolhida" : ""}">
          <div class="animal-linha"><strong>nº ${d.id} ${escapar(nome)}</strong><span>R$ ${brl(d.valor_total)}</span></div>
          <span class="animal-cat">${escapar(quem)} · ${d.despesa_itens.length} item(ns)</span>${alertas}${acao}
        </div>`;
      })
      .join("");
    const lado = $("despesaRevisao");
    const aberta = despesas.find((d) => d.id === despesaAberta);
    lado.hidden = !aoLado || !financeiro || !despesas.length;
    lado.innerHTML = !aoLado ? "" : aberta
      ? `<div class="animal-linha"><strong>nº ${aberta.id} ${escapar(aberta.fornecedor_nome || aberta.despesa_itens.map((i) => i.descricao).join(", ") || "(sem descrição)")}</strong>
          <span>R$ ${brl(aberta.valor_total)}</span></div>
        <span class="animal-cat">${escapar([aberta.lancado?.nome, ORIGEM[aberta.origem] || aberta.origem, dataBr(aberta.data_emissao)].filter(Boolean).join(" · "))}</span>
        ${(aberta.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("")}
        ${formRevisar(aberta)}`
      : `<p class="animal-cat">← Escolha uma despesa na lista para revisar e aprovar.</p>`;
    if (despesaAberta) desenharParcelas(document.querySelector(`form[data-despesa="${despesaAberta}"]`));
  }
  desenharResumoCadastros(copia, plano, cadastros);
}

function desenharResumoCadastros(copia, plano, cadastros) {
  const p = plano?.valor, c = cadastros?.valor;
  $("cadastrosResumo").textContent = p && c
    ? `No aparelho: ${p.plano.length} contas, ${p.centros.length} centros, ${c.touros.length} touro(s), ${c.motivos.length} motivos de saída, ${copia?.valor.contas.length ?? 0} conta(s) financeira(s).`
    : "";
}

// Formulário de revisão (itens com conta/centro + parcelas + aprovar/rejeitar). Só para o financeiro.
function formRevisar(d) {
  const { plano, centros, contas } = copiaDespesas;
  const opcoes = (lista, atual, rotulo, vazio) =>
    `<option value="">${vazio}</option>` +
    lista.map((x) => `<option value="${x.id}"${x.id === atual ? " selected" : ""}>${escapar(rotulo(x))}</option>`).join("");
  const contasDespesa = plano.filter((c) => c.tipo === "despesa");
  const legenda = (d.observacoes_ia || "").startsWith("Legenda de quem mandou")
    ? `<p class="animal-cat">📝 ${escapar(d.observacoes_ia.split(" | ")[0])}</p>` : "";
  const itens = d.despesa_itens
    .map((i) => `<div class="item-revisar">
        <strong>${escapar(i.descricao || "(item)")}</strong>
        <span class="animal-cat">${i.quantidade ? `${numBr(i.quantidade)} ${escapar(i.unidade || "")} · ` : ""}R$ ${brl(i.valor)}${i.sugerido_pela_ia ? " · conta sugerida pela IA" : ""}</span>
        <label class="campo"><span>Conta</span><select name="conta-${i.id}">${opcoes(contasDespesa, i.conta_id, (c) => `${c.codigo} ${c.nome}`, "— escolha a conta —")}</select></label>
        <label class="campo"><span>Centro</span><select name="centro-${i.id}">${opcoes(centros, i.centro_custo_id, (c) => c.nome, "— escolha o centro —")}</select></label>
      </div>`)
    .join("");
  return `<form class="revisar" data-despesa="${d.id}" novalidate>
      ${legenda}${itens}
      <strong>Parcelas</strong>
      <div class="revisar-linha">
        <label class="campo"><span>Quantas</span><input name="qtd" type="number" min="1" max="60" value="1" inputmode="numeric"></label>
        <label class="campo"><span>1º vencimento</span><input name="primeiro" type="date" value="${hojeIso()}"></label>
      </div>
      ${contas.length
        ? `<label class="campo"><span>Conta prevista (opcional)</span><select name="conta_prevista">${opcoes(contas, null, (c) => c.nome, "nenhuma")}</select></label>`
        : `<p class="animal-cat">Conta prevista: esta fazenda não tem conta financeira cadastrada (dá para aprovar sem).</p>`}
      <label class="campo"><span>Forma (opcional)</span><select name="forma"><option value="">nenhuma</option>${FORMAS.map((f) => `<option value="${f}">${NOME_FORMA[f] || f}</option>`).join("")}</select></label>
      <div class="parcelas-lista"></div>
      <button type="submit" class="primario">✅ Aprovar</button>
      <label class="campo"><span>Motivo (para rejeitar)</span><input name="motivo" type="text" maxlength="300" placeholder="ex.: nota repetida"></label>
      <button type="button" class="secundario" data-rejeitar="${d.id}">❌ Rejeitar</button>
      <p class="erro erro-form" role="alert"></p>
      <button type="button" class="link" data-fechar="1">Fechar sem decidir</button>
    </form>`;
}

// Lista das parcelas (data de cada uma pode ser trocada; o valor é dividido igual).
function desenharParcelas(form) {
  if (!form) return;
  const d = copiaDespesas.despesas.find((x) => x.id === Number(form.dataset.despesa));
  const qtd = Math.min(60, Math.max(1, parseInt(form.qtd.value, 10) || 1));
  const primeiro = form.primeiro.value || hojeIso();
  form.querySelector(".parcelas-lista").innerHTML = montarParcelas(d.valor_total, qtd, primeiro)
    .map((p, n) => `<label class="parcela"><span>${n + 1})</span>
        <input type="date" name="venc-${n}" value="${p.vencimento}" data-valor="${p.valor}">
        <span>R$ ${brl(p.valor)}</span></label>`)
    .join("");
}

const listaDespesas = $("despesasArea"); // a lista e, no computador, a revisão ao lado
listaDespesas.addEventListener("click", async (e) => {
  const abrir = e.target.dataset?.revisar;
  if (abrir) {
    despesaAberta = Number(abrir);
    await desenharTudo(fazendaDoRebanho);
    return;
  }
  if (e.target.dataset?.fechar) {
    const id = despesaAberta;
    despesaAberta = null;
    await desenharTudo(fazendaDoRebanho);
    // o formulário some e a página encolhe: leva a despesa para o alto da tela,
    // senão o "Revisar" dela cai embaixo do dedo e um 2º toque abre de novo
    document.querySelector(`[data-revisar="${id}"]`)?.closest(".animal")?.scrollIntoView({ block: "start" });
    return;
  }
  const rejeitar = e.target.dataset?.rejeitar;
  if (rejeitar) {
    const form = e.target.closest("form");
    const motivo = form.motivo.value.trim();
    const erro = form.querySelector(".erro-form");
    if (!motivo) {
      erro.textContent = "Escreva o motivo da rejeição.";
      form.motivo.focus();
      return;
    }
    if (!confirm(`Rejeitar a despesa nº ${rejeitar}?`)) return;
    await decidir("despesa_rejeitar", { despesa_id: Number(rejeitar), motivo }, `❌ Rejeitar despesa nº ${rejeitar}: ${motivo}`);
  }
});

listaDespesas.addEventListener("input", (e) => {
  if (e.target.name === "qtd" || e.target.name === "primeiro") desenharParcelas(e.target.closest("form"));
});

listaDespesas.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const erro = form.querySelector(".erro-form");
  const d = copiaDespesas.despesas.find((x) => x.id === Number(form.dataset.despesa));
  const itens = d.despesa_itens.map((i) => ({
    id: i.id,
    conta_id: Number(form[`conta-${i.id}`].value) || null,
    centro_custo_id: Number(form[`centro-${i.id}`].value) || null,
  }));
  if (itens.some((i) => !i.conta_id || !i.centro_custo_id)) {
    erro.textContent = "Escolha a conta e o centro de todos os itens.";
    return;
  }
  const datas = [...form.querySelectorAll(".parcelas-lista input")];
  if (datas.some((x) => !x.value)) {
    erro.textContent = "Preencha o vencimento de todas as parcelas.";
    return;
  }
  const contaPrevista = Number(form.conta_prevista?.value) || null;
  const forma = form.forma.value || null;
  const parcelas = datas.map((x) => ({ vencimento: x.value, valor: Number(x.dataset.valor), conta_id: contaPrevista, forma }));
  const nome = d.fornecedor_nome || d.despesa_itens.map((i) => i.descricao).join(", ");
  await decidir("despesa_aprovar", { despesa_id: d.id, itens, parcelas },
    `✅ Aprovar despesa nº ${d.id} ${nome}: R$ ${brl(d.valor_total)} em ${parcelas.length} parcela(s)`);
});

// Aprovar/rejeitar entra na fila (funciona sem internet) e sobe na hora se houver internet.
const decidir = umDeCadaVez(async (operacao, dados, resumo) => {
  const fazenda = fazendaDoRebanho;
  // no computador, depois de decidir já abre a próxima da lista (aprovar várias em sequência)
  const lista = copiaDespesas?.despesas || [];
  const proxima = $("fazendaPainel").classList.contains("pc")
    ? lista[lista.findIndex((d) => d.id === dados.despesa_id) + 1]?.id ?? null : null;
  await lancar(fazenda, operacao, dados, resumo);
  despesaAberta = proxima;
  await desenharTudo(fazenda);
  if (navigator.onLine) await atualizarRebanho(fazenda);
});

// ---------- Lançar despesa sem nota (script 54: operação despesa_nova) ----------
// Sempre entra PENDENTE; o total é a soma dos itens (o banco soma de novo e confere).
const formDespesa = $("formDespesa");
const itensDespesa = formDespesa.querySelector(".despesa-itens");
let listasDespesa = { contas: [], centros: [] };

const opcoesDe = (lista, rotuloDe, vazio, atual) =>
  `<option value="">${vazio}</option>` +
  lista.map((x) => `<option value="${x.id}"${String(x.id) === String(atual) ? " selected" : ""}>${escapar(rotuloDe(x))}</option>`).join("");
const opcoesConta = (atual) => opcoesDe(listasDespesa.contas, (c) => `${c.codigo} ${c.nome}`, "— o financeiro escolhe —", atual);
const opcoesCentro = (atual) => opcoesDe(listasDespesa.centros, (c) => c.nome, "— o financeiro escolhe —", atual);

// "1.234,56", "150,5", "R$ 80" ou "80.25" -> número (null = vazio, NaN = não é número)
function lerValor(texto) {
  let t = (texto || "").replace(/R\$|\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}

function preencherDespesa(plano) {
  const p = plano?.valor;
  listasDespesa = { contas: (p?.plano || []).filter((c) => c.tipo === "despesa"), centros: p?.centros || [] };
  const f = formDespesa.elements;
  if (!f.forma.options.length) {
    f.forma.innerHTML = `<option value="">não sei</option>` + FORMAS.map((x) => `<option value="${x}">${NOME_FORMA[x] || x}</option>`).join("");
  }
  if (!f.data.value) f.data.value = hojeIso();
  f.data.max = hojeIso();
  if (!itensDespesa.children.length) {
    novoItemDespesa();
  } else {
    // o plano pode ter chegado depois (1ª carga): refaz as listas sem perder a escolha
    for (const item of itensDespesa.children) {
      item.querySelector("[name=conta]").innerHTML = opcoesConta(item.querySelector("[name=conta]").value);
      item.querySelector("[name=centro]").innerHTML = opcoesCentro(item.querySelector("[name=centro]").value);
    }
  }
  somarDespesa();
}

function novoItemDespesa() {
  const anterior = itensDespesa.lastElementChild;
  const centro = anterior?.querySelector("[name=centro]").value || ""; // o centro costuma ser o mesmo do item de cima
  const div = document.createElement("div");
  div.className = "item-revisar";
  div.innerHTML = `<div class="item-cabeca"><strong class="item-numero"></strong>
      <button type="button" class="link" data-tirar-item="1">remover</button></div>
    <label class="campo"><span>O que foi comprado ou pago</span><input name="descricao" type="text" maxlength="200" autocomplete="off" placeholder="ex.: sal mineral 2 sacos"></label>
    <label class="campo"><span>Valor (R$)</span><input name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="ex.: 150,00"></label>
    <label class="campo"><span>Conta</span><select name="conta">${opcoesConta("")}</select></label>
    <label class="campo"><span>Centro</span><select name="centro">${opcoesCentro(centro)}</select></label>`;
  itensDespesa.append(div);
  numerarItens();
  return div;
}

function numerarItens() {
  const itens = [...itensDespesa.children];
  itens.forEach((item, n) => {
    item.querySelector(".item-numero").textContent = `Item ${n + 1}`;
    item.querySelector("[data-tirar-item]").hidden = itens.length === 1;
  });
}

function somarDespesa() {
  const centavos = [...itensDespesa.querySelectorAll("[name=valor]")]
    .map((x) => lerValor(x.value))
    .reduce((s, v) => s + (v > 0 ? Math.round(v * 100) : 0), 0);
  formDespesa.querySelector(".despesa-total").textContent = `Total: R$ ${brl(centavos / 100)}`;
}

formDespesa.addEventListener("click", (e) => {
  if (e.target.dataset?.maisItem) {
    novoItemDespesa().querySelector("[name=descricao]").focus();
  } else if (e.target.dataset?.tirarItem) {
    e.target.closest(".item-revisar").remove();
    numerarItens();
    somarDespesa();
  }
});
formDespesa.addEventListener("input", (e) => {
  if (e.target.name === "valor") somarDespesa();
});

formDespesa.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const erro = $("erroDespesa");
  const ok = $("okDespesa");
  ok.hidden = true;
  const f = formDespesa.elements;
  const itens = [];
  let problema = "";
  if (!f.data.value) problema = "Informe a data.";
  else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";
  [...itensDespesa.children].forEach((item, n) => {
    if (problema) return;
    const descricao = item.querySelector("[name=descricao]").value.trim();
    const valor = lerValor(item.querySelector("[name=valor]").value);
    if (!descricao) problema = `Item ${n + 1}: escreva o que foi comprado ou pago.`;
    else if (valor === null || Number.isNaN(valor) || valor <= 0) problema = `Item ${n + 1}: valor em reais, maior que zero (ex.: 150,00).`;
    else if (Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-6) problema = `Item ${n + 1}: no máximo 2 casas depois da vírgula.`;
    else itens.push({
      descricao,
      valor: Math.round(valor * 100) / 100,
      conta_id: Number(item.querySelector("[name=conta]").value) || null,
      centro_custo_id: Number(item.querySelector("[name=centro]").value) || null,
    });
  });
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const total = itens.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;
  const fornecedor = f.fornecedor.value.trim();
  const nome = fornecedor || itens.map((i) => i.descricao).join(", ");
  const resumo = `🧾 Despesa ${nome}: R$ ${brl(total)} em ${dataBr(f.data.value)} (${itens.length} item(ns))`;
  await lancar(fazendaDoRebanho, "despesa_nova", {
    data_emissao: f.data.value,
    fornecedor_nome: fornecedor || null,
    forma_pagamento: f.forma.value || null,
    observacao: f.observacao.value.trim() || null,
    itens,
  }, resumo);
  // próxima despesa: mantém data e forma; limpa o resto
  f.fornecedor.value = "";
  f.observacao.value = "";
  itensDespesa.innerHTML = "";
  novoItemDespesa();
  somarDespesa();
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardada no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await desenharFila();
  if (navigator.onLine) {
    await atualizarRebanho(fazendaDoRebanho);
    ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }
}));

// Carência (script 52) que ainda vale HOJE (a cópia pode ser de dias atrás: confere a data aqui).
let carenciasHoje = new Map(); // animal_id -> {leite, carne, produtos}
function lerCarencias(copia) {
  const hoje = hojeIso();
  carenciasHoje = new Map();
  for (const c of copia?.valor.carencias ?? []) {
    const leite = c.leite_liberado_em > hoje ? c.leite_liberado_em : null;
    const carne = c.carne_liberada_em > hoje ? c.carne_liberada_em : null;
    if (leite || carne) carenciasHoje.set(c.animal_id, { leite, carne, produtos: c.produtos });
  }
}
function textoCarencia(id) {
  const c = carenciasHoje.get(id);
  if (!c) return [];
  return [
    c.leite ? `💊 Leite em carência (${c.produtos}): liberado a partir de ${dataBr(c.leite)}` : "",
    c.carne ? `🥩 Carne em carência: não vender/abater antes de ${dataBr(c.carne)}` : "",
  ].filter(Boolean);
}

function desenharRebanho(copia) {
  const situacao = $("rebanhoSituacao");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando o rebanho..." : "📴 Sem internet e o rebanho ainda não foi baixado neste aparelho.";
    return;
  }
  const { animais, painel } = copia.valor;
  lerCarencias(copia);
  situacao.textContent = `Cópia do aparelho de ${quando(copia.em)}.`;

  const r = painel.rebanho, v = painel.vacas, l = painel.leite, rep = painel.reproducao;
  const caixas = [
    [r.ativos, "animais ativos"],
    [r.animais_com_alerta, "com alerta ⚠️"],
    [`${numBr(v.pct_lactacao)}%`, "em lactação (meta ≥ 83%)"],
    [v.del_medio ?? "-", "DEL médio"],
    [l.media_vaca_30d == null ? "-" : `${numBr(l.media_vaca_30d)} L`, "leite por vaca (média 30 dias)"],
    [rep.vacas_prenhes + rep.novilhas_prenhes, "prenhes 🤰"],
    [rep.secar_60d, "secar em 60 dias"],
    [rep.partos_30d, "partos em 30 dias"],
  ];
  const leiteFora = animais.filter((a) => a.categoria === "vaca_lactacao" && carenciasHoje.get(a.animal_id)?.leite).length;
  if (leiteFora) caixas.push([leiteFora, "💊 vaca(s) com leite em carência"]);
  $("rebanhoResumo").innerHTML =
    `<div class="rebanho-numeros">${caixas.map(([n, t]) => `<div><b>${escapar(n)}</b><span>${escapar(t)}</span></div>`).join("")}</div>`;

  copiaRebanho = copia;
  desenharListaRebanho();
}

// ---------- Lista do rebanho com busca e FICHA do animal (script 55: histórico no aparelho) ----------
let copiaRebanho = null;
let copiaHistorico = null;
let fichaAberta = null; // animal_id com a ficha aberta
const semAcento = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const RACA = { holandes: "holandês", jersey: "jersey", gir: "gir", girolando: "girolando", jersolando: "jersolando", mestica: "mestiça",
  pardo_suico: "pardo-suíço", desconhecida: "desconhecida" };
const ORIGEM_ANIMAL = { nascido: "nascido na fazenda", comprado: "comprado", doado: "recebido em doação" };

// Filtro da lista (celular e computador): categoria, ou um grupo útil no dia a dia
const FILTROS_REBANHO = [
  ["", "Todos os animais"],
  ["alerta", "Com alerta ⚠️"],
  ["prenhe", "Prenhes 🤰"],
  ["carencia", "Em carência 💊"],
];
function passaNoFiltro(a, filtro) {
  if (!filtro) return true;
  if (filtro === "alerta") return (a.alertas || []).length > 0;
  if (filtro === "prenhe") return !!a.prenhe;
  if (filtro === "carencia") return carenciasHoje.has(a.animal_id);
  return a.categoria === filtro;
}
function preencherFiltroRebanho(animais) {
  const sel = $("rebanhoFiltro");
  const atual = sel.value;
  const cats = ORDEM.filter((c) => animais.some((a) => a.categoria === c));
  sel.innerHTML = [...FILTROS_REBANHO, ...cats.map((c) => [c, CATEGORIAS[c] || c])]
    .map(([v, t]) => {
      const n = animais.filter((a) => passaNoFiltro(a, v)).length;
      return `<option value="${v}">${escapar(t)} (${n})</option>`;
    }).join("");
  sel.value = [...sel.options].some((o) => o.value === atual) ? atual : "";
}

// Leite e raça para a tabela do computador (do histórico do aparelho)
function mediaLeite30(id) {
  const leite = (copiaHistorico?.valor.leite || []).filter((x) => x.a === id);
  const limite = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const ult = leite.filter((x) => x.d >= limite);
  return { media: ult.length ? ult.reduce((s, x) => s + Number(x.t), 0) / ult.length : null, ultimo: leite[0] || null };
}
function racaCurta(id) {
  const d = copiaHistorico?.valor.animais.find((x) => x.id === id);
  if (!d?.raca) return "";
  const f = d.fracao_holandes && d.fracao_holandes !== "desconhecido" ? ` ${d.fracao_holandes}` : "";
  return `${RACA[d.raca] || d.raca}${f}`;
}

// Colunas da tabela do computador: clicar no título ordena (de novo = inverte)
const COLUNAS_REBANHO = [
  { id: "animal", nome: "Animal", valor: (a) => rotulo(a) },
  { id: "categoria", nome: "Categoria", valor: (a) => ORDEM.indexOf(a.categoria) },
  { id: "idade", nome: "Meses", num: true, valor: (a) => a.meses },
  { id: "raca", nome: "Raça", valor: (a) => racaCurta(a.animal_id) },
  { id: "leite", nome: "Leite 30d", num: true, valor: (a) => mediaLeite30(a.animal_id).media },
  { id: "parto", nome: "Parto previsto", valor: (a) => (a.prenhe ? a.previsao_parto : null) },
  { id: "alertas", nome: "⚠️", num: true, valor: (a) => (a.alertas || []).length + (carenciasHoje.has(a.animal_id) ? 1 : 0) },
];
let ordemRebanho = { coluna: "categoria", desce: false };

function animaisDaLista() {
  const busca = semAcento($("rebanhoBusca").value.trim());
  const filtro = $("rebanhoFiltro").value;
  const lista = copiaRebanho.valor.animais
    .filter((a) => (!busca || semAcento(rotulo(a)).includes(busca)) && passaNoFiltro(a, filtro));
  const col = COLUNAS_REBANHO.find((c) => c.id === ordemRebanho.coluna) || COLUNAS_REBANHO[1];
  const sinal = ordemRebanho.desce ? -1 : 1;
  return lista.sort((a, b) => {
    const va = col.valor(a), vb = col.valor(b);
    if (va == null || va === "") return vb == null || vb === "" ? 0 : 1; // vazio sempre no fim
    if (vb == null || vb === "") return -1;
    const c = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
    return c * sinal || rotulo(a).localeCompare(rotulo(b), "pt-BR");
  });
}

function desenharListaRebanho() {
  if (!copiaRebanho) return;
  preencherFiltroRebanho(copiaRebanho.valor.animais);
  const ordenados = animaisDaLista();
  const aoLado = $("fazendaPainel").classList.contains("pc");
  const lado = $("rebanhoFichaLado");
  lado.hidden = !aoLado;
  if (!ordenados.length) {
    const busca = $("rebanhoBusca").value;
    $("rebanhoLista").innerHTML = `<p class="animal-cat">Nenhum animal${busca ? ` com "${escapar(busca)}"` : " neste filtro"}.</p>`;
    lado.innerHTML = "";
    return;
  }
  if (aoLado) {
    // computador: tabela à esquerda e a ficha ao lado (abre o 1º da lista se nenhum foi escolhido)
    if (!ordenados.some((a) => a.animal_id === fichaAberta)) fichaAberta = ordenados[0].animal_id;
    const cab = COLUNAS_REBANHO.map((c) => {
      const seta = ordemRebanho.coluna === c.id ? (ordemRebanho.desce ? " ▼" : " ▲") : "";
      return `<th class="${c.num ? "num" : ""}"><button type="button" class="ordenar" data-ordenar="${c.id}">${c.nome}${seta}</button></th>`;
    }).join("");
    const linhas = ordenados.map((a) => {
      const { media } = mediaLeite30(a.animal_id);
      const nAlerta = (a.alertas || []).length + (carenciasHoje.has(a.animal_id) ? 1 : 0);
      const car = carenciasHoje.get(a.animal_id);
      return `<tr data-animal="${a.animal_id}" tabindex="-1" class="${a.animal_id === fichaAberta ? "escolhida" : ""}">
        <td><b>${escapar(rotulo(a))}</b></td>
        <td>${escapar(CATEGORIAS[a.categoria] || a.categoria)}</td>
        <td class="num">${a.meses}${a.nascimento_aproximado ? "~" : ""}</td>
        <td>${escapar(racaCurta(a.animal_id))}</td>
        <td class="num">${media == null ? "" : numBr(media)}</td>
        <td>${a.prenhe ? `🤰 ${dataBr(a.previsao_parto)}` : ""}</td>
        <td class="num">${nAlerta ? `${car ? "💊" : ""}⚠️ ${nAlerta}` : ""}</td>
      </tr>`;
    }).join("");
    $("rebanhoLista").innerHTML = `<p class="animal-cat">${ordenados.length} animal(is) · clique no título da coluna para ordenar · ↑ ↓ trocam de animal</p>
      <div class="tabela-rolagem"><table class="rebanho-tabela"><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table></div>`;
    const a = ordenados.find((x) => x.animal_id === fichaAberta);
    const alertas = (a.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("") +
      textoCarencia(a.animal_id).map((x) => `<p class="animal-alerta">${escapar(x)}</p>`).join("");
    lado.innerHTML = `<strong class="ficha-titulo">📋 ${escapar(rotulo(a))}</strong>
      <span class="animal-cat">${escapar(CATEGORIAS[a.categoria] || a.categoria)}${a.prenhe ? ` · 🤰 parto ${dataBr(a.previsao_parto)}` : ""}</span>
      ${alertas}${fichaAnimal(a)}`;
    return;
  }
  lado.innerHTML = "";
  $("rebanhoLista").innerHTML = ordenados
    .map((a) => {
      const extra = [
        `${a.meses} ${a.meses === 1 ? "mês" : "meses"}${a.nascimento_aproximado ? " (aprox.)" : ""}`,
        a.prenhe ? `🤰 parto ${dataBr(a.previsao_parto)}` : "",
      ].filter(Boolean).join(" · ");
      const alertas = (a.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("") +
        textoCarencia(a.animal_id).map((x) => `<p class="animal-alerta">${escapar(x)}</p>`).join("");
      const aberta = fichaAberta === a.animal_id;
      return `<div class="animal" data-animal="${a.animal_id}">
        <div class="animal-linha"><strong>${escapar(rotulo(a))}</strong><span class="animal-cat">${escapar(CATEGORIAS[a.categoria] || a.categoria)}</span></div>
        <span class="animal-cat">${escapar(extra)}</span>${alertas}
        <button type="button" class="link" data-ficha="${a.animal_id}">${aberta ? "Fechar ficha" : "📋 Ficha"}</button>
        ${aberta ? fichaAnimal(a) : ""}
      </div>`;
    })
    .join("");
}

function fichaAnimal(a) {
  const h = copiaHistorico?.valor;
  if (!h) return `<div class="ficha"><p class="animal-cat">${navigator.onLine ? "Baixando o histórico..." : "📴 O histórico ainda não foi baixado neste aparelho."}</p></div>`;
  const d = h.animais.find((x) => x.id === a.animal_id) || {};
  const raca = d.raca ? `${RACA[d.raca] || d.raca}${d.fracao_holandes && d.fracao_holandes !== "desconhecido" ? ` ${d.fracao_holandes}` : ""}${d.raca_calculada ? " (calculada pelos pais)" : ""}` : "não informada";
  const dados = [
    `${a.sexo === "femea" ? "Fêmea" : "Macho"} · nasceu em ${dataBr(a.data_nascimento)}${a.nascimento_aproximado ? " (aprox.)" : ""} · ${a.meses} ${a.meses === 1 ? "mês" : "meses"}`,
    `Raça: ${raca}`,
    `Mãe: ${d.mae || "-"} · Pai: ${d.pai || "-"}`,
    `Origem: ${ORIGEM_ANIMAL[d.origem] || d.origem || "-"}${d.data_entrada ? ` · entrou em ${dataBr(d.data_entrada)}` : ""}`,
    d.elite ? `⭐ Elite${d.valor_elite ? `: R$ ${brl(d.valor_elite)}` : ""}` : "",
    d.observacoes ? `📝 ${d.observacoes}` : "",
  ].filter(Boolean).map((x) => `<p class="animal-cat">${escapar(x)}</p>`).join("");

  // leite: média dos últimos 30 dias (da data de HOJE no aparelho) e as últimas 10 pesagens
  const leite = h.leite.filter((x) => x.a === a.animal_id);
  let blocoLeite = "";
  if (leite.length) {
    const limite = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const ult30 = leite.filter((x) => x.d >= limite);
    const media = ult30.length ? ult30.reduce((s, x) => s + Number(x.t), 0) / ult30.length : null;
    const n = (v) => (v == null ? "" : numBr(v));
    blocoLeite = `<strong>🥛 Leite</strong>
      <p class="animal-cat">${media == null ? "Sem pesagem nos últimos 30 dias" : `Média 30 dias: ${numBr(media)} L (${ult30.length} dia(s))`}</p>
      <table class="ficha-leite"><tr><th>Data</th><th>1ª</th><th>2ª</th><th>3ª</th><th>Total</th></tr>
      ${leite.slice(0, 10).map((x) => `<tr><td>${dataBr(x.d)}</td><td>${n(x.o1)}</td><td>${n(x.o2)}</td><td>${n(x.o3)}</td><td><b>${n(x.t)}</b></td></tr>`).join("")}
      </table>`;
  }
  const eventos = h.eventos.filter((x) => x.a === a.animal_id);
  const historico = eventos.length
    ? eventos.map((x) => `<li><span class="ficha-data">${dataBr(x.d)}</span> ${escapar(x.x)}</li>`).join("")
    : `<li class="animal-cat">Nenhum evento registrado.</li>`;
  return `<div class="ficha">
      ${dados}
      ${blocoLeite}
      <strong>📜 Histórico</strong>
      <ul class="ficha-eventos">${historico}</ul>
      <p class="animal-cat">Cópia de ${quando(copiaHistorico.em)}.</p>
    </div>`;
}

$("rebanhoBusca").addEventListener("input", desenharListaRebanho);
$("rebanhoFiltro").addEventListener("change", desenharListaRebanho);
// passou de celular para computador (ou o contrário): a lista vira tabela, e a ficha muda de lugar
matchMedia("(min-width: 1100px)").addEventListener("change", () => setTimeout(desenharListaRebanho, 0));

// ---------- Listas de manejo (script 56): "foto" da última sincronização ----------
const LISTAS_MANEJO = [
  ["secar", "🛑 Secar (parto em até 60 dias)"],
  ["partos", "🍼 Partos previstos"],
  ["dg_pendente", "🔎 Diagnóstico pendente"],
  ["vazias", "⏰ Vazias com DEL alto"],
  ["repetidoras", "🔁 Repetidoras"],
  ["desmama", "🥣 Sem desmama no prazo"],
  ["liberar", "✅ Novilhas para liberar"],
  ["abaixo_meta", "⚖️ Novilhas abaixo da meta de peso"],
];
function desenharManejo(copia) {
  const situacao = $("manejoSituacao");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixadas neste aparelho.";
    $("manejoListas").innerHTML = "";
    return;
  }
  const listas = copia.valor.listas || {};
  const nomeAtual = new Map((copiaRebanho?.valor.animais || []).map((a) => [a.animal_id, rotulo(a)]));
  const cheias = LISTAS_MANEJO.filter(([chave]) => listas[chave]?.length);
  situacao.textContent = `${cheias.length ? "" : "Nada pendente 🎉 · "}calculado em ${dataBr(copia.valor.data)} · cópia de ${quando(copia.em)}` +
    (copia.valor.data < hojeIso() ? " (sincronize para atualizar os dias)" : "");
  $("manejoListas").innerHTML = cheias
    .map(([chave, titulo]) => `<details class="manejo" open>
        <summary><strong>${titulo}</strong> <span class="manejo-n">${listas[chave].length}</span></summary>
        ${listas[chave].map((i) => `<button type="button" class="manejo-item" data-ver-animal="${i.id}">
            <b>${escapar(nomeAtual.get(i.id) || i.rotulo)}</b><span class="animal-cat">${escapar(i.info)}</span></button>`).join("")}
      </details>`)
    .join("");
}
// tocar num animal da lista abre a ficha dele no 🐄 Rebanho
$("manejoListas").addEventListener("click", (e) => {
  const id = Number(e.target.closest("[data-ver-animal]")?.dataset.verAnimal);
  if (!id) return;
  $("rebanhoBusca").value = "";
  $("rebanhoFiltro").value = "";
  fichaAberta = id;
  desenharListaRebanho();
  if ($("fazendaPainel").classList.contains("pc")) {
    irPara($("rebanhoArea"), { block: "start", behavior: "smooth" });
    // a linha do animal aparece dentro da tabela (rola só a tabela, não a página)
    const linha = document.querySelector(`#rebanhoLista tr[data-animal="${id}"]`);
    const caixa = linha?.closest(".tabela-rolagem");
    if (caixa) caixa.scrollTop = Math.max(0, linha.offsetTop - caixa.clientHeight / 2);
  } else {
    irPara(document.querySelector(`#rebanhoLista [data-animal="${id}"]`), { block: "start", behavior: "smooth" });
  }
});
$("rebanhoLista").addEventListener("click", (e) => {
  // computador: ordenar pela coluna ou escolher o animal da linha
  const col = e.target.closest("[data-ordenar]")?.dataset.ordenar;
  if (col) {
    ordemRebanho = { coluna: col, desce: ordemRebanho.coluna === col ? !ordemRebanho.desce : false };
    desenharListaRebanho();
    return;
  }
  const linha = e.target.closest("tr[data-animal]");
  if (linha) {
    escolherAnimalPc(Number(linha.dataset.animal));
    return;
  }
  const id = e.target.dataset?.ficha;
  if (!id) return;
  fichaAberta = fichaAberta === Number(id) ? null : Number(id);
  desenharListaRebanho();
  document.querySelector(`[data-animal="${id}"]`)?.scrollIntoView({ block: "nearest" });
});

function escolherAnimalPc(id) {
  fichaAberta = id;
  desenharListaRebanho();
  const linha = document.querySelector(`#rebanhoLista tr[data-animal="${id}"]`);
  linha?.focus({ preventScroll: true });
  linha?.scrollIntoView({ block: "nearest" });
  $("rebanhoFichaLado").scrollTop = 0;
}
// computador: ↑ ↓ trocam de animal na tabela
$("rebanhoLista").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const linhas = [...document.querySelectorAll("#rebanhoLista tr[data-animal]")];
  if (!linhas.length) return;
  e.preventDefault();
  const i = linhas.findIndex((l) => Number(l.dataset.animal) === fichaAberta);
  const j = Math.min(linhas.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)));
  escolherAnimalPc(Number(linhas[j].dataset.animal));
});

$("btnFazendaAtualizar").addEventListener("click", () => {
  if (fazendaDoRebanho) atualizarRebanho(fazendaDoRebanho);
});

// ---------- Sincronização: fila e resultado ----------

const SYNC_MS = 5 * 60 * 1000; // de 5 em 5 minutos, com o app aberto e internet

async function minhaFila() {
  const s = sessao();
  if (!s) return [];
  return (await lerFila().catch(() => [])).filter((i) => i.usuario === s.usuario.id);
}

async function desenharFila() {
  const fila = await minhaFila();
  const pendentes = fila.filter((i) => i.situacao === "pendente");
  const recusadas = fila.filter((i) => i.situacao === "recusada");
  if (!pendentes.length) $("okLeite").hidden = $("okEvento").hidden = $("okSanidade").hidden = true; // "guardado no aparelho" já subiu
  $("syncSituacao").textContent = pendentes.length
    ? `⏳ ${pendentes.length} lançamento(s) esperando para subir${navigator.onLine ? "" : " (sem internet)"}.`
    : "✅ Nada esperando para subir.";
  $("syncFila").innerHTML = [
    ...pendentes.map((i) => `<div class="animal"><strong>⏳ ${escapar(i.resumo)}</strong>
      <span class="animal-cat">lançado em ${quando(i.criada_em)}</span></div>`),
    ...recusadas.map((i) => `<div class="animal"><strong>❌ ${escapar(i.resumo)}</strong>
      <p class="animal-alerta">O banco recusou: ${escapar(i.erro)}</p>
      <button type="button" class="link" data-descartar="${i.codigo}">Descartar (já vi)</button></div>`),
  ].join("");
}

function mostrarResultado(r) {
  const linhas = [
    ...r.enviados.map(({ item, resposta }) => {
      const alertas = (resposta.alertas || []).flat().filter(Boolean);
      if (item.operacao === "recado_texto") {
        return `<p class="aviso ok">📤 Enviado: ${escapar(item.resumo)}. A IA vai entender e ele aparece no quadro 🎤 Recado ou pergunta.</p>`;
      }
      if (item.operacao === "recado_voz") {
        return `<p class="aviso ok">📤 Enviado: ${escapar(item.resumo)}. A IA vai entender e ele aparece no quadro 🎤 Recado de voz.</p>`;
      }
      if (item.operacao === "colar_enviar") {
        const c = resposta.contagem || {};
        return `<p class="aviso ok">📡 ${escapar(item.resumo)}: ${c.novo || 0} novo(s) para decidir no 📡 Alertas do colar`
          + `${c.ja_lancado ? `, ${c.ja_lancado} já no sistema` : ""}${c.arquivado ? `, ${c.arquivado} antigo(s) (histórico)` : ""}`
          + `${c.repetido ? `, ${c.repetido} já enviado(s) antes` : ""}${c.sem_animal ? `<br>⚠️ ${c.sem_animal} sem animal (nome do SenseHub diferente do cadastro)` : ""}.</p>`;
      }
      if (item.operacao === "colar_decidir" && resposta.ignorado) {
        return `<p class="aviso ok">👍 ${escapar(item.resumo)}</p>`;
      }
      if (item.operacao === "documento") {
        return `<p class="aviso ok">📤 Enviado: ${escapar(item.resumo)}. A IA vai ler e o resultado aparece no quadro 📎 Enviar documento.</p>`;
      }
      const numero = item.operacao === "despesa_nova" && resposta.despesa_id ? ` → despesa nº ${resposta.despesa_id}`
        : item.operacao === "animal_novo" && resposta.animal_id
          ? ` → animal nº ${resposta.animal_id}${resposta.despesa_id ? `, despesa nº ${resposta.despesa_id}` : ""}${resposta.previsao_parto ? `, parto previsto ${dataBr(resposta.previsao_parto)}` : ""}`
          : "";
      return `<p class="aviso ok">✅ Gravado: ${escapar(item.resumo)}${numero}${alertas.map((a) => `<br>${/^\p{Extended_Pictographic}/u.test(a) ? "" : "⚠️ "}${escapar(a)}`).join("")}</p>`;
    }),
    ...r.recusados.map(({ item, erro }) => `<p class="aviso atencao">❌ ${escapar(item.resumo)}: ${escapar(erro)}</p>`),
  ];
  if (linhas.length) $("syncMensagem").innerHTML = linhas.join("");
}

// O que os outros lançaram (script 50). Fica no aparelho até tocar em "Já vi".
function desenharNovidades(lista) {
  const caixa = $("syncNovidades");
  if (!lista.length) {
    caixa.innerHTML = "";
    return;
  }
  caixa.innerHTML = `<div class="aviso ok">
      <strong>📣 Enquanto você estava fora (${lista.length}):</strong>
      ${lista.map((n) => `<br><span class="animal-cat">${quando(n.quando)} · ${escapar(n.quem)}:</span> ${escapar(n.texto)}`).join("")}
      <br><button type="button" class="link" id="btnJaVi">Já vi</button>
    </div>`;
}

$("syncNovidades").addEventListener("click", async (e) => {
  if (e.target.id !== "btnJaVi" || !fazendaDoRebanho) return;
  await jaViNovidades(fazendaDoRebanho);
  desenharNovidades([]);
});

$("syncFila").addEventListener("click", async (e) => {
  const codigo = e.target.dataset?.descartar;
  if (!codigo) return;
  await descartar(codigo);
  await desenharFila();
});

// Sincroniza sozinho: quando a internet volta e de tempos em tempos.
window.addEventListener("online", () => {
  if (fazendaDoRebanho && sessao()) atualizarRebanho(fazendaDoRebanho);
});
window.addEventListener("offline", () => desenharFila());
setInterval(() => {
  if (fazendaDoRebanho && sessao() && navigator.onLine && document.visibilityState === "visible") {
    atualizarRebanho(fazendaDoRebanho);
  }
}, SYNC_MS);

// Inventário do rebanho (script 80) mora em inventario.js.
ligarInventario({
  fazenda: () => fazendaDoRebanho,
  atualizar: async () => {
    const f = fazendaDoRebanho;
    try {
      await baixarInventario(f);
    } catch {
      // sem internet ou erro: fica a cópia de antes
    }
    if (f === fazendaDoRebanho) desenharInventario(await ler(f, "inventario").catch(() => undefined));
  },
});

// Dietas (script 83) moram em dietas.js.
ligarRecolher();
ligarComputador();
ligarDietas({
  fazenda: () => fazendaDoRebanho,
  depoisDeLancar: async () => {
    await desenharFila();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

// Pastos e lotes (F4d2) moram em pastos.js; aqui só passa o que ele precisa.
ligarPastos({
  fazenda: () => fazendaDoRebanho,
  rotulo,
  CATEGORIAS,
  ORDEM,
  depoisDeLancar: async () => {
    await desenharFila();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

// ---------- Lançar leite (entra na fila; sobe na hora se houver internet) ----------

const formLeite = $("formLeite");
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); // data local
};
let vacasEmLactacao = [];

function preencherVacas(copia) {
  vacasEmLactacao = (copia?.valor.animais ?? [])
    .filter((a) => a.categoria === "vaca_lactacao")
    .sort((a, b) => rotulo(a).localeCompare(rotulo(b), "pt-BR"));
  const campo = formLeite.elements.vaca;
  const antes = campo.value;
  campo.innerHTML = `<option value="">Escolha a vaca</option>` +
    vacasEmLactacao.map((a) => `<option value="${a.animal_id}">${escapar(rotulo(a))}${carenciasHoje.get(a.animal_id)?.leite ? ` 💊 carência: leite libera em ${dataBr(carenciasHoje.get(a.animal_id).leite)}` : ""}</option>`).join("");
  if (vacasEmLactacao.some((a) => String(a.animal_id) === antes)) campo.value = antes;
  if (!formLeite.elements.data.value) formLeite.elements.data.value = hojeIso();
  formLeite.elements.data.max = hojeIso();
}

formLeite.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const erro = $("erroLeite");
  const ok = $("okLeite");
  ok.hidden = true;
  const f = formLeite.elements;
  const vaca = vacasEmLactacao.find((a) => String(a.animal_id) === f.vaca.value);
  const litros = Number(f.litros.value.trim().replace(",", "."));
  let problema = "";
  if (!vaca) problema = "Escolha a vaca.";
  else if (!f.data.value) problema = "Informe a data.";
  else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";
  else if (!f.litros.value.trim() || Number.isNaN(litros) || litros < 0 || litros > 80) problema = "Litros: um número de 0 a 80.";
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const ordenha = f.ordenha.value ? Number(f.ordenha.value) : null;
  const resumo = `🥛 ${rotulo(vaca)}: ${litros.toLocaleString("pt-BR")} L (${ordenha ? `${ordenha}ª ordenha` : "total do dia"}) em ${dataBr(f.data.value)}`;
  await lancar(fazendaDoRebanho, "rebanho", {
    tipo: "pesagem_leite",
    data: f.data.value,
    ordenha,
    pesagens: [{ vaca_id: vaca.animal_id, litros }],
  }, resumo);
  // próxima vaca: mantém data e ordenha
  f.vaca.value = "";
  f.litros.value = "";
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await desenharFila();
  await desenharControleLeite();
  await desenharPlanilhaLeite();
  if (navigator.onLine) {
    await atualizarRebanho(fazendaDoRebanho);
    ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }
}));

// Consultas rápidas sem internet mora em consultas.js.
ligarConsultas();

// Alertas do colar (SenseHub, scripts 91 e 92) moram em colar.js.
ligarColar({
  fazenda: () => fazendaDoRebanho,
  nomeFazenda: () => lerGuardado(CHAVE_PERFIL)?.fazendas?.find((f) => f.id === fazendaDoRebanho)?.nome,
  rotulo,
  depoisDeLancar: async () => {
    await desenharTudo(fazendaDoRebanho);
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

// Enviar documento (script 88) mora em documentos.js.
ligarDocumentos({
  fazenda: () => fazendaDoRebanho,
  depoisDeLancar: async () => {
    await desenharFila();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

// Cadastrar animal (script 87) mora em animalnovo.js.
ligarAnimalNovo({
  fazenda: () => fazendaDoRebanho,
  rotulo,
  hoje: hojeIso,
  FORMAS,
  NOME_FORMA,
  depoisDeLancar: async () => {
    await desenharFila();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

ligarCentros({
  fazenda: () => fazendaDoRebanho,
  depoisDeMudar: async () => {
    await baixarCadastros(fazendaDoRebanho);
    await desenharTudo(fazendaDoRebanho);
  },
});

// conciliação bancária (scripts 95 e 96): direto no banco; depois baixa de novo a conciliação,
// os saldos, o fluxo e as despesas (uma parcela pode ter sido paga)
// mexeu no dinheiro (conciliou, pagou, transferiu, estornou): baixa de novo o que muda
async function depoisDoFinanceiro() {
  const fazenda = fazendaDoRebanho;
  await Promise.allSettled([baixarConciliacao(fazenda), baixarFinanceiro(fazenda), baixarGerencial(fazenda),
    baixarFluxo(fazenda), baixarDespesas(fazenda)]);
  await desenharTudo(fazenda);
}
ligarConciliacao({ fazenda: () => fazendaDoRebanho, quando, depoisDeMudar: depoisDoFinanceiro });
// pagar, receber, transferir e estornar sem extrato (script 98)
ligarPagamentos({ fazenda: () => fazendaDoRebanho, quando, depoisDeMudar: depoisDoFinanceiro });

// contas financeiras (script 94): mudou uma conta = baixa de novo os cadastros, a lista das
// parcelas (despesas) e os saldos (gerencial)
ligarContas({
  fazenda: () => fazendaDoRebanho,
  depoisDeMudar: async () => {
    const fazenda = fazendaDoRebanho;
    await Promise.allSettled([baixarCadastros(fazenda), baixarDespesas(fazenda), baixarGerencial(fazenda),
      baixarFinanceiro(fazenda), baixarConciliacao(fazenda)]);
    await desenharTudo(fazenda);
  },
});

// inventário de recursos (script 105): direto no banco; mudou = baixa de novo e desenha
ligarBens({
  fazenda: () => fazendaDoRebanho,
  quando,
  depoisDeMudar: async () => {
    const fazenda = fazendaDoRebanho;
    await baixarBens(fazenda).catch(() => {});
    await desenharTudo(fazenda);
  },
});

// mão de obra da família (script 106): direto no banco; mudou = baixa de novo e desenha
ligarFamilia({
  fazenda: () => fazendaDoRebanho,
  quando,
  depoisDeMudar: async () => {
    const fazenda = fazendaDoRebanho;
    await baixarFamilia(fazenda).catch(() => {});
    await desenharTudo(fazenda);
  },
});

// 🥛 leite do dia por destino (script 111): pela fila
ligarLeiteDiario({
  fazenda: () => fazendaDoRebanho,
  hoje: () => hojeIso(),
  podeLancar: () => podeRebanhoAgora,
  depoisDeLancar: async () => {
    await desenharFila();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
    else await desenharTudo(fazendaDoRebanho);
  },
});

// 📅 planejamento anual (scripts 108 a 110): por enquanto só no aparelho (rascunho)
ligarPlanejar({
  fazenda: () => fazendaDoRebanho,
  quando,
  // salvou, aprovou ou descartou o plano: baixa o planejamento de novo
  depoisDeMudar: async () => {
    const fazenda = fazendaDoRebanho;
    await baixarPlanejamento(fazenda).catch(() => {});
    await desenharTudo(fazenda);
  },
});

// 📊 planejado × executado: só leitura, da mesma cópia do planejamento
ligarPlanoExec({ fazenda: () => fazendaDoRebanho, quando });

// taxas de juros do CT (script 107): mudou = baixa o gerencial de novo
ligarTaxas({
  fazenda: () => fazendaDoRebanho,
  depoisDeMudar: async () => {
    const fazenda = fazendaDoRebanho;
    await baixarGerencial(fazenda).catch(() => {});
    await desenharTudo(fazenda);
  },
});

ligarAnaliseLeite({ hoje: hojeIso, rotulo, dataBr, numBr, quando });
ligarAnaliseRepro({ hoje: hojeIso, rotulo, dataBr, numBr, quando, categorias: CATEGORIAS });
ligarAnaliseRecria({ hoje: hojeIso, rotulo, dataBr, numBr, quando, categorias: CATEGORIAS, ordem: ORDEM });
ligarAnaliseFinanceira({ hoje: hojeIso, numBr, quando, brl });
ligarAnalisePastos({ hoje: hojeIso, numBr, dataBr, quando });
ligarPlanilhaLeite({
  fazenda: () => fazendaDoRebanho,
  vacas: () => vacasEmLactacao,
  leite: () => leiteDoAparelho(),
  carencias: () => carenciasHoje,
  rotulo,
  dataBr,
  numBr,
  hoje: hojeIso,
  depoisDeLancar: async () => {
    await desenharFila();
    await desenharControleLeite();
    if (navigator.onLine) await atualizarRebanho(fazendaDoRebanho);
  },
});

// ---------- Controle leiteiro (histórico do script 55 + o que está na fila) ----------
// Tudo calculado no aparelho: funciona sem internet. Pesagens ainda na fila aparecem com ⏳.
async function leiteDoAparelho() {
  const dias = new Map(); // "vaca|data" -> {a, d, o1, o2, o3, total, pendente}
  for (const x of copiaHistorico?.valor.leite || []) {
    dias.set(`${x.a}|${x.d}`, { a: x.a, d: x.d, o1: x.o1, o2: x.o2, o3: x.o3, total: x.o1 == null && x.o2 == null && x.o3 == null ? x.t : null, pendente: false });
  }
  for (const i of await minhaFila()) {
    if (i.situacao !== "pendente" || i.fazenda !== fazendaDoRebanho || i.operacao !== "rebanho" || i.dados.tipo !== "pesagem_leite") continue;
    for (const p of i.dados.pesagens) {
      const chave = `${p.vaca_id}|${i.dados.data}`;
      const dia = dias.get(chave) || { a: p.vaca_id, d: i.dados.data, o1: null, o2: null, o3: null, total: null };
      if (i.dados.ordenha) dia[`o${i.dados.ordenha}`] = p.litros;
      else dia.total = p.litros;
      dia.pendente = true;
      dias.set(chave, dia);
    }
  }
  return [...dias.values()].map((x) => ({ ...x, t: x.total ?? [x.o1, x.o2, x.o3].reduce((s, v) => s + Number(v || 0), 0) }));
}

async function desenharControleLeite() {
  const select = $("leiteDia");
  const leite = await leiteDoAparelho();
  const datas = [...new Set(leite.map((x) => x.d))].sort().reverse();
  if (!datas.length) {
    select.innerHTML = "";
    $("leiteDiaResumo").innerHTML = `<p class="animal-cat">${copiaHistorico ? "Nenhuma pesagem de leite no último ano." : navigator.onLine ? "Baixando..." : "📴 Ainda não baixado neste aparelho."}</p>`;
    for (const id of ["leiteDiaTabela", "leiteSemPesar", "leiteEvolucao"]) $(id).innerHTML = "";
    return;
  }
  const antes = select.value;
  select.innerHTML = datas.map((d) => `<option value="${d}">${dataBr(d)}</option>`).join("");
  select.value = datas.includes(antes) ? antes : datas[0];
  const dia = select.value;

  const nome = new Map((copiaRebanho?.valor.animais || []).map((a) => [a.animal_id, rotulo(a)]));
  const n = (v) => (v == null ? "" : numBr(v));
  const doDia = leite.filter((x) => x.d === dia).sort((a, b) => b.t - a.t);
  const total = doDia.reduce((s, x) => s + x.t, 0);
  const pendentes = doDia.filter((x) => x.pendente).length;
  $("leiteDiaResumo").innerHTML = `<div class="rebanho-numeros">
      <div><b>${doDia.length}</b><span>vacas pesadas</span></div>
      <div><b>${numBr(total)} L</b><span>total do dia</span></div>
      <div><b>${numBr(total / doDia.length)} L</b><span>média por vaca</span></div>
    </div>${pendentes ? `<p class="animal-cat">⏳ ${pendentes} vaca(s) com pesagem esperando para subir.</p>` : ""}`;

  // cada vaca: ordenhas, total, comparação com a pesagem anterior e com a média dos 30 dias antes
  const limite30 = new Date(new Date(dia + "T12:00:00").getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const linhas = doDia.map((x) => {
    const anteriores = leite.filter((y) => y.a === x.a && y.d < dia).sort((a, b) => (a.d < b.d ? 1 : -1));
    const ant = anteriores[0];
    const ult30 = anteriores.filter((y) => y.d >= limite30);
    const media30 = ult30.length ? ult30.reduce((s, y) => s + y.t, 0) / ult30.length : null;
    let variacao = "";
    if (ant && ant.t > 0) {
      const pct = Math.round(((x.t - ant.t) / ant.t) * 100);
      variacao = `<span class="${pct <= -20 ? "negativo" : ""}">${pct > 0 ? "▲" : pct < 0 ? "▼" : "="} ${Math.abs(pct)}%</span>`;
    }
    return `<tr class="${x.pendente ? "pendente" : ""}"><td>${x.pendente ? "⏳ " : ""}${escapar(nome.get(x.a) || `nº ${x.a}`)}${carenciasHoje.get(x.a)?.leite ? " 💊" : ""}</td>
      <td>${n(x.o1)}</td><td>${n(x.o2)}</td><td>${n(x.o3)}</td><td><b>${n(x.t)}</b></td><td>${variacao}</td><td>${n(media30)}</td></tr>`;
  });
  $("leiteDiaTabela").innerHTML = `<table class="leite-tabela">
      <tr><th>Vaca</th><th>1ª</th><th>2ª</th><th>3ª</th><th>Total</th><th>× anterior</th><th>Média 30 d</th></tr>
      ${linhas.join("")}</table>
    <p class="animal-cat">"× anterior" compara com a pesagem anterior da vaca; ▼ em vermelho = caiu 20% ou mais. 💊 = leite em carência hoje.</p>`;

  // vacas em lactação (hoje, pela cópia) sem pesagem neste dia
  const pesadas = new Set(doDia.map((x) => x.a));
  const sem = (copiaRebanho?.valor.animais || []).filter((a) => a.categoria === "vaca_lactacao" && !pesadas.has(a.animal_id));
  $("leiteSemPesar").innerHTML = sem.length
    ? `<p class="animal-alerta">⚠️ Sem pesagem neste dia (${sem.length}): ${sem.map((a) => escapar(rotulo(a))).join(", ")}</p>`
    : `<p class="animal-cat">✅ Todas as vacas em lactação foram pesadas neste dia.</p>`;

  // evolução do rebanho: os últimos 15 controles
  $("leiteEvolucao").innerHTML = `<table class="leite-tabela"><tr><th>Dia</th><th>Vacas</th><th>Total</th><th>Média/vaca</th></tr>
    ${datas.slice(0, 15).map((d) => {
      const doD = leite.filter((x) => x.d === d);
      const tot = doD.reduce((s, x) => s + x.t, 0);
      return `<tr><td>${dataBr(d)}</td><td>${doD.length}</td><td>${numBr(tot)}</td><td>${numBr(tot / doD.length)}</td></tr>`;
    }).join("")}</table>`;
}
$("leiteDia").addEventListener("change", desenharControleLeite);

// ---------- Lançar no rebanho: cobertura, diagnóstico, parto/aborto, secagem, saída,
// desmama, peso/ECC, liberação para cobertura e indução de lactação (script 73) ----------
// Mesmos eventos do WhatsApp (lancar_rebanho_evento, script 49): o banco confere as regras ao subir.

const formEvento = $("formEvento");
const FEMEAS_ADULTAS = ["novilha_recria", "novilha_apta", "novilha_prenhe", "vaca_lactacao", "vaca_seca"];
// quem aparece na lista de cada tipo (o banco confere de novo)
const ANIMAIS_DO_EVENTO = {
  cobertura: (a) => FEMEAS_ADULTAS.includes(a.categoria) && !a.prenhe,
  diagnostico: (a) => FEMEAS_ADULTAS.includes(a.categoria),
  parto: (a) => FEMEAS_ADULTAS.includes(a.categoria),
  aborto: (a) => FEMEAS_ADULTAS.includes(a.categoria),
  secagem: (a) => a.categoria === "vaca_lactacao",
  saida: () => true,
  desmama: (a) => a.categoria === "bezerra_aleitamento" || a.categoria === "bezerro_aleitamento",
  peso: () => true,
  liberacao: (a) => a.categoria === "novilha_recria" || a.categoria === "bezerra_desmamada",
  inducao: (a) => FEMEAS_ADULTAS.includes(a.categoria) && a.categoria !== "vaca_lactacao",
};
const NOME_EVENTO = { cobertura: "💉 Cobertura", diagnostico: "🔎 Diagnóstico", parto: "🍼 Parto", aborto: "⚠️ Aborto",
  secagem: "🛑 Secagem", saida: "🚪 Saída", desmama: "🍼➡️🌾 Desmama", peso: "⚖️ Peso", liberacao: "🐂 Liberação para cobertura",
  inducao: "💉🥛 Indução" };
const TITULO_ANIMAL = { saida: "Animal", peso: "Animal", secagem: "Vaca (em lactação)", desmama: "Bezerro(a) em aleitamento",
  liberacao: "Novilha (ainda não liberada)", inducao: "Fêmea (fora de lactação)" };
const VAZIO_EVENTO = { secagem: "nenhuma vaca em lactação", desmama: "nenhum bezerro em aleitamento",
  liberacao: "nenhuma novilha para liberar" };
// faixas iguais às do banco e do WhatsApp (leitor_rebanho.py)
const FAIXA_PESO = { desmama: [20, 400], liberacao: [100, 900], peso: [10, 1500] };
const FAIXA_FITA = [50, 260];
let animaisDoRebanho = [];
let cadastrosRebanho = { touros: [], motivos: [] };

function preencherEvento(rebanho, cadastros) {
  animaisDoRebanho = rebanho?.valor.animais ?? [];
  cadastrosRebanho = cadastros?.valor ?? { touros: [], motivos: [] };
  const f = formEvento.elements;
  const touroAntes = f.touro.value;
  f.touro.innerHTML = `<option value="">Não informado</option>` +
    cadastrosRebanho.touros.map((t) => `<option value="${t.id}">${escapar(t.nome)}${t.codigo ? ` (${escapar(t.codigo)})` : ""}</option>`).join("") +
    `<option value="texto">Outro (sem cadastro)...</option>`;
  f.touro.value = touroAntes;
  if (!f.data.value) f.data.value = hojeIso();
  f.data.max = hojeIso();
  if (f.ecc.options.length === 1) {
    for (let v = 1; v <= 5; v += 0.25) f.ecc.add(new Option(numBr(v, 2), String(v)));
  }
  ajustarEvento();
}

// Mostra só os campos do tipo escolhido e a lista de animais certa.
function ajustarEvento() {
  const f = formEvento.elements;
  const tipo = f.tipo.value;
  for (const bloco of formEvento.querySelectorAll(".evento-campos")) {
    bloco.hidden = !bloco.dataset.para.split(" ").includes(tipo); // aborto não tem crias: o bloco do parto fica escondido
  }
  // animais
  const antes = f.animal.value;
  const lista = animaisDoRebanho.filter(ANIMAIS_DO_EVENTO[tipo])
    .sort((a, b) => (tipo === "parto" || tipo === "aborto" ? Number(!!b.prenhe) - Number(!!a.prenhe) : 0)
      || rotulo(a).localeCompare(rotulo(b), "pt-BR"));
  const vazio = VAZIO_EVENTO[tipo] || "nenhum animal para este evento";
  f.animal.innerHTML = lista.length
    ? `<option value="">Escolha</option>` + lista.map((a) => `<option value="${a.animal_id}">${escapar(rotulo(a))} · ${CATEGORIAS[a.categoria] || a.categoria}${a.prenhe ? ` 🤰${a.previsao_parto ? ` parto prev. ${dataBr(a.previsao_parto)}` : ""}` : ""}</option>`).join("")
    : `<option value="">(${vazio})</option>`;
  if (lista.some((a) => String(a.animal_id) === antes)) f.animal.value = antes;
  $("eventoAnimalTitulo").textContent = TITULO_ANIMAL[tipo] || "Fêmea";
  // peso: a medida da fita só no método fita; indução: protocolo e veterinário só no começo
  formEvento.querySelector("[data-fita]").hidden = f.metodo_peso.value !== "fita";
  for (const el of formEvento.querySelectorAll("[data-inducao-inicio]")) el.hidden = f.etapa_inducao.value !== "inicio";
  $("eventoObsTitulo").textContent = tipo === "saida" ? "Detalhe (opcional)" : "Observações (opcional)";
  // cobertura: touro sem cadastro e sexado (monta não tem sêmen)
  formEvento.querySelector("[data-touro-texto]").hidden = f.touro.value !== "texto";
  formEvento.querySelector("[data-sexado]").hidden = f.tipo_cobertura.value === "monta";
  // parto: 2ª cria só com gêmeos
  formEvento.querySelector('[data-cria="2"]').hidden = !f.gemeos.checked;
  // saída: só os motivos da situação escolhida
  const motivoAntes = f.motivo_saida.value;
  const motivos = cadastrosRebanho.motivos.filter((m) => m.situacao === f.situacao.value);
  f.motivo_saida.innerHTML = f.situacao.value
    ? `<option value="">Escolha</option>` + motivos.map((m) => `<option value="${m.codigo}">${escapar(m.nome)}</option>`).join("")
    : `<option value="">Escolha primeiro para onde foi</option>`;
  if (motivos.some((m) => m.codigo === motivoAntes)) f.motivo_saida.value = motivoAntes;
}

formEvento.addEventListener("change", (e) => {
  if (["tipo", "touro", "tipo_cobertura", "gemeos", "situacao", "metodo_peso", "etapa_inducao"].includes(e.target.name)) ajustarEvento();
});

function criaDoForm(f, n) {
  return { sexo: f[`sexo${n}`].value, situacao_nascimento: f[`situacao${n}`].value, nome: f[`nome${n}`].value.trim() || null };
}
const NOME_SITUACAO_CRIA = { viva: "viva", natimorta: "natimorta", morreu_48h: "morreu em 48 h" };

formEvento.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formEvento.elements;
  const erro = $("erroEvento");
  const ok = $("okEvento");
  ok.hidden = true;
  const tipo = f.tipo.value;
  const animal = animaisDoRebanho.find((a) => String(a.animal_id) === f.animal.value);
  const obs = f.observacoes.value.trim() || null;
  let problema = "";
  if (!animal) problema = "Escolha o animal.";
  else if (!f.data.value) problema = "Informe a data.";
  else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";

  let evento = null;
  let detalhe = "";
  if (!problema && tipo === "cobertura") {
    const touro = cadastrosRebanho.touros.find((t) => String(t.id) === f.touro.value);
    const texto = f.touro.value === "texto" ? f.touro_texto.value.trim() : "";
    if (f.touro.value === "texto" && !texto) problema = "Escreva o nome do touro (ou escolha \"Não informado\").";
    const sexado = f.tipo_cobertura.value !== "monta" && f.sexado.checked;
    evento = { tipo: "cobertura", vaca_id: animal.animal_id, data: f.data.value, tipo_cobertura: f.tipo_cobertura.value,
      touro_id: touro?.id ?? null, touro_texto: touro ? null : texto || null, sexado,
      inseminador: f.inseminador.value.trim() || null, observacoes: obs };
    detalhe = `${f.tipo_cobertura.selectedOptions[0].text}${touro || texto ? `, touro ${touro?.nome || texto}` : ""}${sexado ? ", sexado" : ""}`;
  } else if (!problema && tipo === "diagnostico") {
    if (!f.resultado.value) problema = "Escolha o resultado.";
    evento = { tipo: "diagnostico", vaca_id: animal.animal_id, data: f.data.value, resultado: f.resultado.value,
      metodo: f.metodo.value || null, observacoes: obs };
    detalhe = f.resultado.value;
  } else if (!problema && (tipo === "parto" || tipo === "aborto")) {
    const crias = tipo === "parto" ? [criaDoForm(f, 1), ...(f.gemeos.checked ? [criaDoForm(f, 2)] : [])] : [];
    if (crias.some((c) => !c.sexo || !c.situacao_nascimento)) problema = "Informe o sexo e como nasceu cada cria.";
    for (const c of crias) if (c.situacao_nascimento !== "viva") c.nome = null; // só cria viva vira animal
    evento = { tipo: "parto", vaca_id: animal.animal_id, parto: {
      data_parto: f.data.value, tipo, observacoes: obs, calcular_raca: true, crias } };
    detalhe = crias.map((c) => `${c.sexo === "femea" ? "fêmea" : "macho"} ${NOME_SITUACAO_CRIA[c.situacao_nascimento]}${c.nome ? ` (${c.nome})` : ""}`).join(" + ");
  } else if (!problema && tipo === "secagem") {
    evento = { tipo: "secagem", vaca_id: animal.animal_id, data: f.data.value, motivo: f.motivo_secagem.value, observacoes: obs };
    detalhe = f.motivo_secagem.selectedOptions[0].text;
  } else if (!problema && tipo === "saida") {
    if (!f.situacao.value) problema = "Escolha para onde o animal foi.";
    else if (!f.motivo_saida.value) problema = "Escolha o motivo.";
    evento = { tipo: "saida", animal_id: animal.animal_id, data: f.data.value, situacao: f.situacao.value,
      motivo: f.motivo_saida.value, detalhe: obs };
    detalhe = `${f.situacao.selectedOptions[0].text}: ${f.motivo_saida.selectedOptions[0]?.text || ""}`;
  } else if (!problema && (tipo === "desmama" || tipo === "liberacao")) {
    const kg = numero(f.peso_animal.value);
    const [min, max] = FAIXA_PESO[tipo];
    if (kg !== null && !(kg >= min && kg <= max)) problema = `O peso precisa estar entre ${min} e ${max} kg.`;
    evento = { tipo, animal_id: animal.animal_id, data: f.data.value, peso_kg: kg, observacoes: obs };
    detalhe = kg !== null ? `${numBr(kg)} kg` : "";
  } else if (!problema && tipo === "peso") {
    const fita = f.metodo_peso.value === "fita";
    const kg = numero(f.peso_kg.value);
    const cm = fita ? numero(f.perimetro_cm.value) : null;
    const ecc = f.ecc.value ? Number(f.ecc.value) : null;
    const [min, max] = FAIXA_PESO.peso;
    if (kg === null && cm === null) problema = fita ? "Informe o peso em kg ou a medida da fita em cm." : "Informe o peso em kg.";
    else if (kg !== null && !(kg >= min && kg <= max)) problema = `O peso precisa estar entre ${min} e ${max} kg.`;
    else if (cm !== null && !(cm >= FAIXA_FITA[0] && cm <= FAIXA_FITA[1])) problema = `A fita precisa estar entre ${FAIXA_FITA[0]} e ${FAIXA_FITA[1]} cm.`;
    evento = { tipo: "peso", data: f.data.value, metodo: fita ? "fita" : "balanca",
      pesagens: [{ animal_id: animal.animal_id, peso_kg: kg, perimetro_cm: cm, ecc, observacoes: obs }] };
    detalhe = [kg !== null ? `${numBr(kg)} kg` : `fita ${numBr(cm)} cm`, ecc ? `ECC ${numBr(ecc, 2)}` : ""].filter(Boolean).join(", ");
  } else if (!problema && tipo === "inducao") {
    const inicio = f.etapa_inducao.value === "inicio";
    evento = { tipo: "inducao", animal_id: animal.animal_id, data: f.data.value, etapa: f.etapa_inducao.value,
      protocolo: inicio ? f.protocolo.value.trim() || null : null, veterinario: inicio ? f.veterinario.value.trim() || null : null,
      observacoes: obs };
    detalhe = inicio ? `começo do protocolo${evento.protocolo ? ` (${evento.protocolo})` : ""}` : "começou a ordenhar";
  }
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const resumo = `${NOME_EVENTO[tipo]} de ${rotulo(animal)} em ${dataBr(f.data.value)}${detalhe ? `: ${detalhe}` : ""}`;
  const carne = carenciasHoje.get(animal.animal_id)?.carne;
  const avisoCarne = tipo === "saida" && carne && ["vendido", "descarte", "consumo"].includes(f.situacao.value) && f.data.value < carne
    ? `\n\n🥩 ATENÇÃO: carne em carência (${carenciasHoje.get(animal.animal_id).produtos}). Liberada só a partir de ${dataBr(carne)}.`
    : "";
  if (tipo === "saida" && !confirm(`${resumo}${avisoCarne}\n\nO animal sai do rebanho ativo. Confirma?`)) return;
  await lancar(fazendaDoRebanho, "rebanho", evento, resumo);
  // limpa o que é de cada animal; mantém o tipo e a data (para lançar o próximo)
  for (const campo of ["animal", "touro_texto", "inseminador", "resultado", "sexo1", "situacao1", "nome1", "sexo2", "situacao2", "nome2",
    "observacoes", "peso_animal", "peso_kg", "perimetro_cm", "ecc", "protocolo", "veterinario"]) f[campo].value = "";
  f.gemeos.checked = false;
  f.sexado.checked = false;
  ajustarEvento();
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await desenharFila();
  if (navigator.onLine) {
    await atualizarRebanho(fazendaDoRebanho);
    ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }
}));

// ---------- Sanidade: aplicação, doença, exame, procedimento (vários animais de uma vez) ----------
// lancar_sanidade (script 52) pelo executar_app, operação 'sanidade'. Tudo ou nada: um animal
// errado desfaz o lote inteiro (o banco diz qual).

const formSanidade = $("formSanidade");
const GRUPO_DOENCA = { pos_parto: "Pós-parto", mamaria: "Úbere", locomocao: "Casco e aprumos", respiratoria: "Respiratória",
  digestiva: "Digestiva", parasitaria: "Parasitária", bezerros: "Bezerros", outras: "Outras" };
const NOME_SAN = { aplicacao: "💉 Aplicação", ocorrencia: "🤒", exame: "🧪", procedimento: "✂️" };
let sanAnimais = [];
let sanCadastros = { produtos: [], doencas: [], exames: [], procedimentos: [] };
const sanMarcados = new Set(); // ids marcados (continua marcado ao trocar o filtro)

function preencherSanidade(rebanho, cadastros) {
  sanAnimais = [...(rebanho?.valor.animais ?? [])].sort(
    (a, b) => ORDEM.indexOf(a.categoria) - ORDEM.indexOf(b.categoria) || rotulo(a).localeCompare(rotulo(b), "pt-BR"));
  const c = cadastros?.valor ?? {};
  sanCadastros = { produtos: c.produtos ?? [], doencas: c.doencas ?? [], exames: c.exames ?? [], procedimentos: c.procedimentos ?? [] };
  for (const id of [...sanMarcados]) if (!sanAnimais.some((a) => a.animal_id === id)) sanMarcados.delete(id);
  const f = formSanidade.elements;
  const manter = (campo, html) => { const antes = campo.value; campo.innerHTML = html; if ([...campo.options].some((o) => o.value === antes)) campo.value = antes; };
  // filtro: todos + as categorias que existem
  const cats = ORDEM.filter((k) => sanAnimais.some((a) => a.categoria === k));
  manter(f.filtro, `<option value="">Todos os ativos</option>` + cats.map((k) => `<option value="${k}">${CATEGORIAS[k]}</option>`).join(""));
  manter(f.produto, `<option value="">Escolha</option>` +
    sanCadastros.produtos.map((p) => `<option value="${p.id}">${escapar(p.nome)} (leite ${p.carencia_leite_dias} d, carne ${p.carencia_carne_dias} d)</option>`).join("") +
    `<option value="novo">➕ Produto novo...</option>`);
  let grupo = "";
  manter(f.doenca, `<option value="">Escolha</option>` + sanCadastros.doencas.map((d) => {
    const abre = d.grupo !== grupo ? `${grupo ? "</optgroup>" : ""}<optgroup label="${GRUPO_DOENCA[d.grupo] || d.grupo}">` : "";
    grupo = d.grupo;
    return `${abre}<option value="${d.codigo}">${escapar(d.nome)}</option>`;
  }).join("") + (grupo ? "</optgroup>" : ""));
  manter(f.exame, `<option value="">Escolha</option>` + sanCadastros.exames.map((x) => `<option value="${x.codigo}">${escapar(x.nome)}</option>`).join(""));
  manter(f.procedimento, `<option value="">Escolha</option>` + sanCadastros.procedimentos.map((x) => `<option value="${x.codigo}">${escapar(x.nome)}</option>`).join(""));
  if (!f.data.value) f.data.value = hojeIso();
  f.data.max = hojeIso();
  ajustarSanidade();
}

function desenharSanLista() {
  const filtro = formSanidade.elements.filtro.value;
  const lista = sanAnimais.filter((a) => !filtro || a.categoria === filtro);
  $("sanLista").innerHTML = lista.length
    ? lista.map((a) => `<label class="marcar"><input type="checkbox" name="animal" value="${a.animal_id}"${sanMarcados.has(a.animal_id) ? " checked" : ""}>
        ${escapar(rotulo(a))} <span class="animal-cat">${CATEGORIAS[a.categoria] || a.categoria}${carenciasHoje.get(a.animal_id) ? " 💊" : ""}</span></label>`).join("")
    : `<p class="animal-cat">Nenhum animal.</p>`;
  $("sanContagem").textContent = `${sanMarcados.size} marcado(s)`;
}

// Mostra só os campos do tipo escolhido.
function ajustarSanidade() {
  const f = formSanidade.elements;
  const tipo = f.tipo.value;
  const comAplicacao = tipo === "aplicacao" || (tipo === "ocorrencia" && f.tratou.checked);
  for (const bloco of formSanidade.querySelectorAll("[data-san]")) {
    bloco.hidden = !(bloco.dataset.san === tipo || (bloco.dataset.san === "aplicacao" && comAplicacao));
  }
  const doenca = sanCadastros.doencas.find((d) => d.codigo === f.doenca.value);
  formSanidade.querySelector(".san-quartos").hidden = !doenca?.pede_quarto;
  const novo = f.produto.value === "novo";
  formSanidade.querySelector(".san-produto-novo").hidden = !novo;
  const produto = sanCadastros.produtos.find((p) => String(p.id) === f.produto.value);
  $("sanCarenciaBula").textContent = produto
    ? `Bula: leite ${produto.carencia_leite_dias} dia(s), carne ${produto.carencia_carne_dias} dia(s). Só aumente se o veterinário mandar.`
    : "";
  const exame = sanCadastros.exames.find((x) => x.codigo === f.exame.value);
  formSanidade.querySelector('[data-exame="pos_neg"]').hidden = exame?.tipo_resultado !== "pos_neg";
  formSanidade.querySelector('[data-exame="valor"]').hidden = exame?.tipo_resultado !== "valor";
  $("sanValorTitulo").textContent = exame?.unidade ? `Valor (${exame.unidade})` : "Valor";
  desenharSanLista();
}

formSanidade.addEventListener("change", (e) => {
  const f = formSanidade.elements;
  if (e.target.name === "animal") {
    const id = Number(e.target.value);
    if (e.target.checked) sanMarcados.add(id); else sanMarcados.delete(id);
    $("sanContagem").textContent = `${sanMarcados.size} marcado(s)`;
    return;
  }
  if (e.target.name === "produto") {
    // produto da lista: carência da bula já preenchida (pode aumentar)
    const p = sanCadastros.produtos.find((x) => String(x.id) === f.produto.value);
    f.car_leite.value = p ? p.carencia_leite_dias : "";
    f.car_carne.value = p ? p.carencia_carne_dias : "";
  }
  if (["tipo", "tratou", "doenca", "produto", "exame", "filtro"].includes(e.target.name)) ajustarSanidade();
});

formSanidade.addEventListener("click", (e) => {
  const acao = e.target.dataset?.marcar;
  if (!acao) return;
  for (const caixa of $("sanLista").querySelectorAll("input[name=animal]")) {
    caixa.checked = acao === "todos";
    if (caixa.checked) sanMarcados.add(Number(caixa.value)); else sanMarcados.delete(Number(caixa.value));
  }
  $("sanContagem").textContent = `${sanMarcados.size} marcado(s)`;
});

const numero = (texto) => (texto.trim() === "" ? null : Number(texto.trim().replace(",", ".")));

// Campos da aplicação (aplicação avulsa ou tratamento da doença). Devolve [dados, problema, nomeDoProduto].
function dadosAplicacao(f) {
  const dados = { dose: numero(f.dose.value), unidade: f.unidade.value, via: f.via.value || null,
    dias_tratamento: Number(f.dias.value) || 1, aplicado_por: f.aplicado_por.value.trim() || null };
  const leite = f.car_leite.value === "" ? null : Number(f.car_leite.value);
  const carne = f.car_carne.value === "" ? null : Number(f.car_carne.value);
  if (Number.isNaN(dados.dose) || (dados.dose != null && dados.dose <= 0)) return [null, "Dose: um número maior que zero (ou deixe vazio)."];
  if (dados.dias_tratamento < 1 || dados.dias_tratamento > 60) return [null, "Dias de tratamento: de 1 a 60."];
  if (f.produto.value === "novo") {
    const nome = f.novo_nome.value.trim();
    if (!nome) return [null, "Escreva o nome do produto novo."];
    if (leite == null || carne == null) return [null, "Produto novo: informe a carência do leite e da carne (0 se a bula não tiver)."];
    dados.produto_novo = { nome, tipo: f.novo_tipo.value, carencia_leite_dias: leite, carencia_carne_dias: carne };
    return [dados, "", nome];
  }
  const p = sanCadastros.produtos.find((x) => String(x.id) === f.produto.value);
  if (!p) return [null, "Escolha o produto."];
  if ((leite != null && leite < p.carencia_leite_dias) || (carne != null && carne < p.carencia_carne_dias)) {
    return [null, `A carência não pode ser menor que a da bula (leite ${p.carencia_leite_dias} d, carne ${p.carencia_carne_dias} d).`];
  }
  Object.assign(dados, { produto_id: p.id, carencia_leite_dias: leite, carencia_carne_dias: carne });
  return [dados, "", p.nome];
}

formSanidade.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formSanidade.elements;
  const erro = $("erroSanidade");
  const ok = $("okSanidade");
  ok.hidden = true;
  const tipo = f.tipo.value;
  const animais = sanAnimais.filter((a) => sanMarcados.has(a.animal_id));
  let problema = "";
  let evento = { tipo, data: f.data.value, animais: animais.map((a) => a.animal_id), observacoes: f.observacoes.value.trim() || null };
  let oque = "";
  if (!animais.length) problema = "Marque pelo menos um animal.";
  else if (!f.data.value) problema = "Informe a data.";
  else if (f.data.value > hojeIso()) problema = "A data não pode ser no futuro.";
  else if (tipo === "aplicacao") {
    const [dados, p, nome] = dadosAplicacao(f);
    problema = p;
    Object.assign(evento, dados);
    oque = nome;
  } else if (tipo === "ocorrencia") {
    const doenca = sanCadastros.doencas.find((d) => d.codigo === f.doenca.value);
    const quartos = [...formSanidade.querySelectorAll("input[name=quarto]:checked")].map((x) => x.value);
    if (!doenca) problema = "Escolha a doença.";
    else if (doenca.pede_quarto && !quartos.length) problema = "Marque o(s) quarto(s).";
    else {
      // sem quartos = sem o campo (o "quartos": null do JSON não é o vazio do SQL e o banco recusava)
      Object.assign(evento, { doenca: doenca.codigo, ...(doenca.pede_quarto ? { quartos } : {}), gravidade: Number(f.gravidade.value) || null });
      oque = doenca.nome + (doenca.pede_quarto ? ` (${quartos.join(", ")})` : "");
      if (f.tratou.checked) {
        const [dados, p, nome] = dadosAplicacao(f);
        problema = p;
        evento.tratamento = dados;
        oque += `, tratado com ${nome}`;
      }
    }
  } else if (tipo === "exame") {
    const exame = sanCadastros.exames.find((x) => x.codigo === f.exame.value);
    const valor = numero(f.valor.value);
    if (!exame) problema = "Escolha o exame.";
    else if (exame.tipo_resultado === "pos_neg" && !f.resultado.value) problema = "Escolha o resultado.";
    else if (exame.tipo_resultado === "valor" && (valor == null || Number.isNaN(valor))) problema = `Informe o valor (${exame.unidade}).`;
    else {
      Object.assign(evento, { exame: exame.codigo, resultado: exame.tipo_resultado === "pos_neg" ? f.resultado.value : null,
        valor: exame.tipo_resultado === "valor" ? valor : null, detalhe: f.detalhe.value.trim() || null });
      oque = `${exame.nome}${evento.resultado ? ` ${evento.resultado}` : ""}${evento.valor != null ? ` ${evento.valor.toLocaleString("pt-BR")} ${exame.unidade}` : ""}`;
    }
  } else {
    const proc = sanCadastros.procedimentos.find((x) => x.codigo === f.procedimento.value);
    if (!proc) problema = "Escolha o procedimento.";
    else {
      evento.procedimento = proc.codigo;
      oque = proc.nome;
    }
  }
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const quem = animais.length === 1 ? rotulo(animais[0]) : `${animais.length} animais`;
  const resumo = `${NOME_SAN[tipo]} ${oque} em ${quem} (${dataBr(f.data.value)})`;
  await lancar(fazendaDoRebanho, "sanidade", evento, resumo);
  // limpa os animais marcados; mantém tipo, data e produto (para o próximo lote)
  sanMarcados.clear();
  for (const caixa of formSanidade.querySelectorAll("input[name=quarto]")) caixa.checked = false;
  f.observacoes.value = "";
  f.detalhe.value = "";
  f.valor.value = "";
  desenharSanLista();
  ok.textContent = navigator.onLine ? "Na fila: enviando..." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await desenharFila();
  if (navigator.onLine) {
    await atualizarRebanho(fazendaDoRebanho);
    ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }
}));

// ---------- Senha ----------

function abrirSenha(titulo) {
  $("tituloFazendaSenha").textContent = titulo;
  formSenha.hidden = false;
  $("btnFazendaTrocarSenha").hidden = true;
  $("okFazendaSenha").hidden = true;
  $("erroFazendaSenha").hidden = true;
  formSenha.elements.nova.focus();
}

function fecharSenha() {
  formSenha.reset();
  formSenha.hidden = true;
  $("btnFazendaTrocarSenha").hidden = false;
  if (linkDeSenha()) {
    marcarLink(null); // a senha do link já foi criada: daqui em diante vale a regra da mesma pessoa
    mostrar();
  }
}

$("btnFazendaTrocarSenha").addEventListener("click", () => abrirSenha("Trocar minha senha"));
$("btnFazendaSenhaCancelar").addEventListener("click", fecharSenha);

formSenha.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nova = formSenha.elements.nova.value;
  const erro = $("erroFazendaSenha");
  let problema = "";
  if (nova.length < MIN_SENHA) problema = `A senha precisa ter pelo menos ${MIN_SENHA} caracteres.`;
  else if (nova !== formSenha.elements.repetir.value) problema = "As duas senhas não são iguais.";
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  const botao = formSenha.querySelector("button[type=submit]");
  botao.disabled = true;
  try {
    await trocarSenha(nova);
    fecharSenha();
    $("okFazendaSenha").textContent = "✅ Senha trocada. Use a senha nova da próxima vez que entrar.";
    $("okFazendaSenha").hidden = false;
  } catch (falha) {
    erro.textContent = falha.message;
    erro.hidden = false;
  } finally {
    botao.disabled = false;
  }
});

// Esqueci a senha (na tela de entrar)
function mostrarEsqueci(sim) {
  formCriar.hidden = true;
  formEntrar.hidden = sim;
  formEsqueci.hidden = !sim;
  $("erroFazendaEsqueci").hidden = true;
  $("okFazendaEsqueci").hidden = true;
  if (sim) formEsqueci.elements.email.value = formEntrar.elements.email.value;
}
$("btnFazendaEsqueci").addEventListener("click", () => mostrarEsqueci(true));
$("btnFazendaVoltarEntrar").addEventListener("click", () => mostrarEsqueci(false));

// ---------- Criar conta (cadastro aberto desde 26/12/2026) ----------
// Nome e celular vêm do login da calculadora (já conferidos pela senha dela) e não se mudam aqui:
// o Minha Fazenda exige que as duas contas sejam da mesma pessoa (conferirIdentidade).
const formCriar = $("formFazendaCriar");
function mostrarCriar(sim) {
  formEntrar.hidden = sim;
  formEsqueci.hidden = true;
  formCriar.hidden = !sim;
  if (!sim) return;
  limparAvisos(formCriar);
  $("okFazendaCriar").hidden = true;
  const calc = loginAtivo() ? sessaoAtual() : null;
  $("fazendaCriarSemCalc").hidden = !!calc;
  $("fazendaCriarCampos").hidden = !calc;
  if (!calc) return;
  $("fazendaCriarNome").textContent = calc.nome || "(sem nome)";
  $("fazendaCriarCelular").textContent = calc.celular || "";
  if (!formCriar.elements.email.value) formCriar.elements.email.value = formEntrar.elements.email.value;
}
$("btnFazendaCriar").addEventListener("click", () => mostrarCriar(true));
$("btnCriarVoltarEntrar").addEventListener("click", () => mostrarCriar(false));
$("btnCriarEntrarCalc").addEventListener("click", () => {
  marcarLink(null);
  location.hash = "#/"; // o app mostra o login da calculadora
});
formCriar.addEventListener("input", () => limparAvisos(formCriar));
formCriar.addEventListener("submit", umDeCadaVez(async (e) => {
  e.preventDefault();
  const f = formCriar.elements;
  const aviso = (texto, el) => avisoPerto(el, texto, { area: formCriar });
  const calc = loginAtivo() ? sessaoAtual() : null;
  if (!calc) return mostrarCriar(true);
  const email = f.email.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return aviso("Digite um e-mail válido (ex.: nome@gmail.com).", f.email);
  if (f.senha.value.length < MIN_SENHA) return aviso(`A senha precisa ter pelo menos ${MIN_SENHA} caracteres.`, f.senha);
  if (f.senha.value !== f.senha2.value) return aviso("As duas senhas estão diferentes.", f.senha2);
  const botao = formCriar.querySelector("button[type=submit]");
  try {
    const r = await criarConta(email, f.senha.value, calc.nome || "", calc.celular || "", calc.comprovante || "");
    f.senha.value = "";
    f.senha2.value = "";
    if (r.entrou) return mostrar();
    $("fazendaCriarCampos").hidden = true;
    $("okFazendaCriar").textContent = `📧 Pronto! Mandei um link para ${email}. Abra o e-mail NESTE aparelho e toque no link para entrar (veja também o spam). Sem o link, a conta não funciona.`;
    $("okFazendaCriar").hidden = false;
  } catch (falha) {
    aviso(falha.message, botao);
  }
}));

formEsqueci.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = formEsqueci.elements.email.value.trim();
  const erro = $("erroFazendaEsqueci");
  const ok = $("okFazendaEsqueci");
  ok.hidden = true;
  if (!email.includes("@")) {
    erro.textContent = "Digite o seu e-mail.";
    erro.hidden = false;
    return;
  }
  const botao = formEsqueci.querySelector("button[type=submit]");
  botao.disabled = true;
  try {
    await pedirLinkSenha(email);
    erro.hidden = true;
    // a mesma frase com ou sem cadastro: não conta a ninguém quais e-mails existem
    ok.textContent = `📧 Se ${email} estiver cadastrado, o link chega em alguns minutos (veja também o spam).`;
    ok.hidden = false;
  } catch (falha) {
    erro.textContent = falha.message;
    erro.hidden = false;
  } finally {
    botao.disabled = false;
  }
});

// Voltou pelo link do e-mail: já entra e pede a senha nova.
async function conferirLink() {
  let r;
  try {
    r = await voltaDoLink();
  } catch (falha) {
    r = { erro: falha.message };
  }
  if (!r) return;
  marcarLink(r.ok ? (r.tipo === "signup" ? null : "senha") : "erro"); // antes de trocar o endereço: o app deixa abrir sem a calculadora
  location.hash = "#/fazenda";
  setTimeout(() => {
    if (r.ok && r.tipo === "signup") {
      marcarLink(null); // conta nova: entra normal (termos, conferência do celular, criar fazenda)
      mostrar();
      return;
    }
    mostrar();
    if (r.ok) abrirSenha("Crie a sua senha nova");
    else {
      marcarLink(null); // só mostra o aviso do link vencido
      $("erroFazendaEntrar").textContent = r.erro;
      $("erroFazendaEntrar").hidden = false;
    }
  });
}
conferirLink();

// ---------- Abrir a tela ----------

function aoNavegar() {
  if (location.hash.replace(/^#\/?/, "") === "fazenda" && !$("tela-fazenda").hidden) mostrar();
}
window.addEventListener("hashchange", () => setTimeout(aoNavegar)); // depois do app trocar a tela
setTimeout(aoNavegar);
// a tela também aparece sem o endereço mudar (ex.: depois do login da calculadora, que já estava
// em #/fazenda): desenha quando ela deixa de estar escondida
new MutationObserver(() => {
  if (!$("tela-fazenda").hidden) aoNavegar();
}).observe($("tela-fazenda"), { attributes: true, attributeFilter: ["hidden"] });
