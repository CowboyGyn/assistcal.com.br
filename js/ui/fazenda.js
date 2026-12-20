// Minha Fazenda (etapa A): login pelo Supabase, nome da pessoa e escolha da fazenda.
// A lista de fazendas e a escolhida ficam guardadas no aparelho (abre sem internet).
import { $, escapar } from "./comum.js";
import { entrar, sair, sessao, consultar, trocarSenha, pedirLinkSenha, voltaDoLink, ErroFazenda } from "../fazenda/api.js";
import { ler, apagarTudo } from "../fazenda/local.js";
import { baixarRebanho } from "../fazenda/carga.js";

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
  const caixa = $("fazendaRebanho");
  caixa.hidden = !fazenda;
  if (!fazenda) return;
  if (fazendaDoRebanho !== fazenda) {
    $("rebanhoResumo").innerHTML = "";
    $("rebanhoLista").innerHTML = "";
  }
  fazendaDoRebanho = fazenda;
  // 1) a cópia do aparelho, na hora (funciona sem internet)
  const copia = await ler(fazenda, "rebanho").catch(() => undefined);
  if (fazendaDoRebanho !== fazenda) return;
  desenharRebanho(copia);
  // 2) com internet, baixa de novo e redesenha
  if (navigator.onLine) await atualizarRebanho(fazenda);
}

async function atualizarRebanho(fazenda) {
  if (baixando === fazenda) return;
  baixando = fazenda;
  const situacao = $("rebanhoSituacao");
  const botao = $("btnFazendaAtualizar");
  botao.disabled = true;
  botao.textContent = "Atualizando...";
  try {
    await baixarRebanho(fazenda);
    if (fazendaDoRebanho === fazenda) desenharRebanho(await ler(fazenda, "rebanho"));
  } catch (erro) {
    if (fazendaDoRebanho === fazenda) {
      situacao.textContent = (erro.semInternet ? "📴 Sem internet. " : `❌ ${erro.message} `) + situacao.textContent;
    }
  } finally {
    baixando = null;
    botao.disabled = false;
    botao.textContent = "Atualizar agora";
  }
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
