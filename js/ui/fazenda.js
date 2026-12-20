// Minha Fazenda (etapa A): login pelo Supabase, nome da pessoa e escolha da fazenda.
// A lista de fazendas e a escolhida ficam guardadas no aparelho (abre sem internet).
import { $, escapar } from "./comum.js";
import { entrar, sair, sessao, consultar, trocarSenha, pedirLinkSenha, voltaDoLink, ErroFazenda } from "../fazenda/api.js";
import { ler, apagarTudo, lerFila } from "../fazenda/local.js";
import { lancar, sincronizar, descartar, jaViNovidades } from "../fazenda/sincronizar.js";
import { GERAL } from "../fazenda/carga.js";
import { calcularDre, mesesDoDre } from "../fazenda/dre.js";
import { montarParcelas } from "../fazenda/parcelas.js";

const CHAVE_PERFIL = "minha-fazenda:perfil"; // { nome, fazendas: [{id, nome}], em }
const CHAVE_ESCOLHIDA = "minha-fazenda:fazenda"; // id da fazenda escolhida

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
  $("fazendaEntrar").hidden = !!s;
  $("fazendaPainel").hidden = !s;
  if (!s) return;

  const perfil = lerGuardado(CHAVE_PERFIL);
  $("fazendaNome").textContent = perfil?.nome || s.usuario.email;
  $("fazendaEmail").textContent = s.usuario.email;
  mostrarFazendas(perfil);
  atualizarPerfil(); // busca de novo (se houver internet) e redesenha
}

function mostrarFazendas(perfil) {
  const lista = perfil?.fazendas ?? [];
  const escolhida = lerGuardado(CHAVE_ESCOLHIDA);
  const caixa = $("fazendaLista");
  if (!perfil) {
    caixa.innerHTML = `<p class="login-texto">Buscando suas fazendas...</p>`;
    return;
  }
  if (!lista.length) {
    caixa.innerHTML = `<p class="aviso atencao">Você não tem acesso a nenhuma fazenda (ou a assinatura venceu).</p>`;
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
      consultar("perfis", { select: "nome", id: `eq.${s.usuario.id}` }),
      consultar("fazendas", { select: "id,nome", order: "nome" }),
    ]);
    const perfil = { nome: perfis[0]?.nome || s.usuario.email, fazendas, em: new Date().toISOString() };
    guardar(CHAVE_PERFIL, perfil);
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

$("btnFazendaSair").addEventListener("click", async () => {
  const pendentes = (await minhaFila()).filter((i) => i.situacao === "pendente").length;
  if (pendentes && !confirm(`Há ${pendentes} lançamento(s) que ainda NÃO subiram para o banco.\n` +
                            "Se sair agora, eles serão PERDIDOS. Sair mesmo assim?")) return;
  await sair();
  await apagarTudo().catch(() => {}); // as cópias da fazenda não ficam no aparelho
  try {
    localStorage.removeItem(CHAVE_PERFIL);
    localStorage.removeItem(CHAVE_ESCOLHIDA);
  } catch {
    // nada a fazer
  }
  mostrar();
});

// ---------- Rebanho (cópia no aparelho) ----------

const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const numBr = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const rotulo = (a) => [a.brinco, a.nome].filter(Boolean).join(" - ") || `nº ${a.animal_id}`;

let fazendaDoRebanho = null; // para não desenhar a fazenda errada se a pessoa trocar no meio
let baixando = null; // fazenda que está sendo baixada agora (não baixa a mesma duas vezes ao mesmo tempo)

async function carregarRebanho(fazenda) {
  $("fazendaSync").hidden = !fazenda;
  $("formLeite").hidden = !fazenda;
  $("formEvento").hidden = !fazenda;
  $("fazendaRebanho").hidden = !fazenda;
  $("fazendaDespesas").hidden = !fazenda;
  $("fazendaGerencial").hidden = !fazenda;
  if (!fazenda) return;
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
async function desenharTudo(fazenda) {
  const lerCopia = (f, assunto) => ler(f, assunto).catch(() => undefined);
  const [rebanho, despesas, plano, cadastros, gerencial, novidades] = await Promise.all([
    lerCopia(fazenda, "rebanho"), lerCopia(fazenda, "despesas"), lerCopia(GERAL, "plano"), lerCopia(fazenda, "cadastros"),
    lerCopia(fazenda, "gerencial"), lerCopia(fazenda, "novidades"),
  ]);
  if (fazendaDoRebanho !== fazenda) return; // trocou de fazenda no meio
  await desenharFila();
  desenharNovidades(novidades?.valor || []);
  desenharRebanho(rebanho);
  preencherVacas(rebanho);
  preencherEvento(rebanho, cadastros);
  await desenharDespesas(despesas, plano, cadastros);
  desenharGerencial(gerencial);
}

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
    : "";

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
    <p class="login-texto">⚠️ COT ainda não calculado (falta depreciação e pró-labore).</p>`;
}

$("gerencialMes").addEventListener("change", desenharDre);

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ORIGEM = { whatsapp: "WhatsApp", audio: "áudio", texto: "texto", foto: "foto", manual: "manual", extrato: "extrato" };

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
      if (i.situacao === "pendente" && i.operacao.startsWith("despesa_")) naFila[i.dados.despesa_id] = i.operacao;
    }
    if (despesaAberta && (!despesas.some((d) => d.id === despesaAberta) || naFila[despesaAberta])) despesaAberta = null;
    const total = despesas.reduce((s, d) => s + Number(d.valor_total), 0);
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
            ? formRevisar(d)
            : `<button type="button" class="link" data-revisar="${d.id}">Revisar e aprovar</button>`;
        }
        return `<div class="animal">
          <div class="animal-linha"><strong>nº ${d.id} ${escapar(nome)}</strong><span>R$ ${brl(d.valor_total)}</span></div>
          <span class="animal-cat">${escapar(quem)} · ${d.despesa_itens.length} item(ns)</span>${alertas}${acao}
        </div>`;
      })
      .join("");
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

const listaDespesas = $("despesasLista");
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
async function decidir(operacao, dados, resumo) {
  const fazenda = fazendaDoRebanho;
  await lancar(fazenda, operacao, dados, resumo);
  despesaAberta = null;
  await desenharTudo(fazenda);
  if (navigator.onLine) await atualizarRebanho(fazenda);
}

function desenharRebanho(copia) {
  const situacao = $("rebanhoSituacao");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando o rebanho..." : "📴 Sem internet e o rebanho ainda não foi baixado neste aparelho.";
    return;
  }
  const { animais, painel } = copia.valor;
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
  $("rebanhoResumo").innerHTML =
    `<div class="rebanho-numeros">${caixas.map(([n, t]) => `<div><b>${escapar(n)}</b><span>${escapar(t)}</span></div>`).join("")}</div>`;

  const ordenados = [...animais].sort(
    (a, b) => ORDEM.indexOf(a.categoria) - ORDEM.indexOf(b.categoria) || rotulo(a).localeCompare(rotulo(b), "pt-BR"),
  );
  $("rebanhoLista").innerHTML = ordenados
    .map((a) => {
      const extra = [
        `${a.meses} ${a.meses === 1 ? "mês" : "meses"}${a.nascimento_aproximado ? " (aprox.)" : ""}`,
        a.prenhe ? `🤰 parto ${dataBr(a.previsao_parto)}` : "",
      ].filter(Boolean).join(" · ");
      const alertas = (a.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("");
      return `<div class="animal">
        <div class="animal-linha"><strong>${escapar(rotulo(a))}</strong><span class="animal-cat">${escapar(CATEGORIAS[a.categoria] || a.categoria)}</span></div>
        <span class="animal-cat">${escapar(extra)}</span>${alertas}
      </div>`;
    })
    .join("");
}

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
  if (!pendentes.length) $("okLeite").hidden = $("okEvento").hidden = true; // "guardado no aparelho" já subiu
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
      return `<p class="aviso ok">✅ Gravado: ${escapar(item.resumo)}${alertas.map((a) => `<br>⚠️ ${escapar(a)}`).join("")}</p>`;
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
    vacasEmLactacao.map((a) => `<option value="${a.animal_id}">${escapar(rotulo(a))}</option>`).join("");
  if (vacasEmLactacao.some((a) => String(a.animal_id) === antes)) campo.value = antes;
  if (!formLeite.elements.data.value) formLeite.elements.data.value = hojeIso();
  formLeite.elements.data.max = hojeIso();
}

formLeite.addEventListener("submit", async (e) => {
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
  if (navigator.onLine) {
    await atualizarRebanho(fazendaDoRebanho);
    ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }
});

// ---------- Lançar no rebanho: cobertura, diagnóstico, parto/aborto, secagem, saída ----------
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
};
const NOME_EVENTO = { cobertura: "💉 Cobertura", diagnostico: "🔎 Diagnóstico", parto: "🍼 Parto", aborto: "⚠️ Aborto", secagem: "🛑 Secagem", saida: "🚪 Saída" };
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
  ajustarEvento();
}

// Mostra só os campos do tipo escolhido e a lista de animais certa.
function ajustarEvento() {
  const f = formEvento.elements;
  const tipo = f.tipo.value;
  for (const bloco of formEvento.querySelectorAll(".evento-campos")) {
    bloco.hidden = bloco.dataset.para !== tipo; // aborto não tem crias: o bloco do parto fica escondido
  }
  // animais
  const antes = f.animal.value;
  const lista = animaisDoRebanho.filter(ANIMAIS_DO_EVENTO[tipo])
    .sort((a, b) => (tipo === "parto" || tipo === "aborto" ? Number(!!b.prenhe) - Number(!!a.prenhe) : 0)
      || rotulo(a).localeCompare(rotulo(b), "pt-BR"));
  const vazio = tipo === "secagem" ? "nenhuma vaca em lactação" : "nenhum animal para este evento";
  f.animal.innerHTML = lista.length
    ? `<option value="">Escolha</option>` + lista.map((a) => `<option value="${a.animal_id}">${escapar(rotulo(a))} · ${CATEGORIAS[a.categoria] || a.categoria}${a.prenhe ? ` 🤰${a.previsao_parto ? ` parto prev. ${dataBr(a.previsao_parto)}` : ""}` : ""}</option>`).join("")
    : `<option value="">(${vazio})</option>`;
  if (lista.some((a) => String(a.animal_id) === antes)) f.animal.value = antes;
  $("eventoAnimalTitulo").textContent = tipo === "saida" ? "Animal" : tipo === "secagem" ? "Vaca (em lactação)" : "Fêmea";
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
  if (["tipo", "touro", "tipo_cobertura", "gemeos", "situacao"].includes(e.target.name)) ajustarEvento();
});

function criaDoForm(f, n) {
  return { sexo: f[`sexo${n}`].value, situacao_nascimento: f[`situacao${n}`].value, nome: f[`nome${n}`].value.trim() || null };
}
const NOME_SITUACAO_CRIA = { viva: "viva", natimorta: "natimorta", morreu_48h: "morreu em 48 h" };

formEvento.addEventListener("submit", async (e) => {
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
  }
  if (problema) {
    erro.textContent = problema;
    erro.hidden = false;
    return;
  }
  erro.hidden = true;
  const resumo = `${NOME_EVENTO[tipo]} de ${rotulo(animal)} em ${dataBr(f.data.value)}${detalhe ? `: ${detalhe}` : ""}`;
  if (tipo === "saida" && !confirm(`${resumo}\n\nO animal sai do rebanho ativo. Confirma?`)) return;
  await lancar(fazendaDoRebanho, "rebanho", evento, resumo);
  // limpa o que é de cada animal; mantém o tipo e a data (para lançar o próximo)
  for (const campo of ["animal", "touro_texto", "inseminador", "resultado", "sexo1", "situacao1", "nome1", "sexo2", "situacao2", "nome2", "observacoes"]) f[campo].value = "";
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
});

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
  formEntrar.hidden = sim;
  formEsqueci.hidden = !sim;
  $("erroFazendaEsqueci").hidden = true;
  $("okFazendaEsqueci").hidden = true;
  if (sim) formEsqueci.elements.email.value = formEntrar.elements.email.value;
}
$("btnFazendaEsqueci").addEventListener("click", () => mostrarEsqueci(true));
$("btnFazendaVoltarEntrar").addEventListener("click", () => mostrarEsqueci(false));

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
  location.hash = "#/fazenda";
  setTimeout(() => {
    mostrar();
    if (r.ok) abrirSenha("Crie a sua senha nova");
    else {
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
