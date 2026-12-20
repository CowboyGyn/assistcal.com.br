// Minha Fazenda (etapa A): login pelo Supabase, nome da pessoa e escolha da fazenda.
// A lista de fazendas e a escolhida ficam guardadas no aparelho (abre sem internet).
import { $, escapar } from "./comum.js";
import { entrar, sair, sessao, consultar, trocarSenha, pedirLinkSenha, voltaDoLink, ErroFazenda } from "../fazenda/api.js";
import { ler, apagarTudo, lerFila } from "../fazenda/local.js";
import { lancar, sincronizar, descartar, jaViNovidades } from "../fazenda/sincronizar.js";
import { GERAL } from "../fazenda/carga.js";
import { calcularDre, mesesDoDre } from "../fazenda/dre.js";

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
  desenharDespesas(despesas, plano, cadastros);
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

function desenharDespesas(copia, plano, cadastros) {
  const situacao = $("despesasSituacao");
  if (!copia) {
    situacao.textContent = navigator.onLine ? "Baixando..." : "📴 Ainda não baixadas neste aparelho.";
    $("despesasLista").innerHTML = "";
  } else {
    const { despesas } = copia.valor;
    const total = despesas.reduce((s, d) => s + Number(d.valor_total), 0);
    situacao.textContent = despesas.length
      ? `${despesas.length} pendente(s), total R$ ${brl(total)} · cópia de ${quando(copia.em)}`
      : `Nenhuma despesa pendente 🎉 · cópia de ${quando(copia.em)}`;
    $("despesasLista").innerHTML = despesas
      .map((d) => {
        // despesa sem nota (áudio/texto) não tem fornecedor: mostra o item
        const nome = d.fornecedor_nome || d.despesa_itens.map((i) => i.descricao).join(", ") || "(sem descrição)";
        const quem = [d.lancado?.nome, ORIGEM[d.origem] || d.origem, dataBr(d.data_emissao)].filter(Boolean).join(" · ");
        const alertas = (d.alertas || []).map((x) => `<p class="animal-alerta">⚠️ ${escapar(x)}</p>`).join("");
        return `<div class="animal">
          <div class="animal-linha"><strong>nº ${d.id} ${escapar(nome)}</strong><span>R$ ${brl(d.valor_total)}</span></div>
          <span class="animal-cat">${escapar(quem)} · ${d.despesa_itens.length} item(ns)</span>${alertas}
        </div>`;
      })
      .join("");
  }
  const p = plano?.valor, c = cadastros?.valor;
  $("cadastrosResumo").textContent = p && c
    ? `No aparelho: ${p.plano.length} contas, ${p.centros.length} centros, ${c.touros.length} touro(s), ${c.motivos.length} motivos de saída, ${copia?.valor.contas.length ?? 0} conta(s) financeira(s).`
    : "";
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
  if (!pendentes.length) $("okLeite").hidden = true; // "guardado no aparelho" já subiu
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
