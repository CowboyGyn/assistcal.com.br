// Minha Fazenda: conversa com o Supabase usando só fetch (sem biblioteca).
// - entrar / sair / sessão: login pelo Supabase Auth (e-mail e senha), guardado no aparelho;
// - consultar(tabela, filtros): lê uma tabela ou view (com as regras do banco, RLS);
// - chamar(funcao, parametros): chama uma função do banco (rpc).
// O acesso (access_token) vence em ~1 hora: antes de cada pedido, se estiver para vencer,
// é renovado com o refresh_token. Sem internet a sessão continua guardada.
import { SUPABASE_URL, SUPABASE_CHAVE } from "../config.js";

const CHAVE_SESSAO = "minha-fazenda:sessao";
const TEMPO_LIMITE_MS = 20000;
const FOLGA_S = 60; // renova se faltar menos de 1 minuto para vencer

// Erro com frase pronta para mostrar na tela. semInternet = não chegou ao servidor.
export class ErroFazenda extends Error {
  constructor(mensagem, { semInternet = false, sessaoVencida = false } = {}) {
    super(mensagem);
    this.semInternet = semInternet;
    this.sessaoVencida = sessaoVencida;
  }
}

// ---------- Sessão guardada no aparelho ----------

export function sessao() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO));
    if (s && s.access_token && s.refresh_token) return s;
  } catch {
    // dado inválido: trata como deslogado
  }
  return null;
}

function guardar(resposta) {
  const s = {
    access_token: resposta.access_token,
    refresh_token: resposta.refresh_token,
    expires_at: resposta.expires_at ?? Math.floor(Date.now() / 1000) + (resposta.expires_in ?? 3600),
    usuario: { id: resposta.user?.id, email: resposta.user?.email },
  };
  try {
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
  } catch {
    // sem armazenamento: vale só enquanto a página estiver aberta
  }
  return s;
}

function apagar() {
  try {
    localStorage.removeItem(CHAVE_SESSAO);
  } catch {
    // nada a fazer
  }
}

// ---------- O pedido pela internet ----------

async function pedir(caminho, { metodo = "GET", corpo, token, cabecalhos = {} } = {}) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}${caminho}`, {
      method: metodo,
      headers: {
        apikey: SUPABASE_CHAVE,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...cabecalhos,
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: controle.signal,
    });
  } catch {
    throw new ErroFazenda("Sem internet (ou o servidor não respondeu). Tente de novo.", { semInternet: true });
  } finally {
    clearTimeout(relogio);
  }
  const texto = await r.text();
  let dados = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = texto;
  }
  if (!r.ok) throw new ErroFazenda(fraseDoErro(r.status, dados), { sessaoVencida: r.status === 401 });
  return dados;
}

// Erros do Supabase em frases para a pessoa. As mensagens do banco (raise exception) já vêm em português.
function fraseDoErro(status, d) {
  const bruto = (d && (d.message || d.msg || d.error_description || d.error)) || "";
  if (/invalid login credentials/i.test(bruto)) return "E-mail ou senha errados.";
  if (/should be different from the old/i.test(bruto)) return "A senha nova precisa ser diferente da atual.";
  if (/password should be at least/i.test(bruto)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/weak|pwned|known to be/i.test(bruto)) return "Senha fraca demais (fácil de adivinhar). Escolha outra.";
  if (/not authorized/i.test(bruto))
    return "O Supabase ainda não pode mandar e-mail para este endereço (falta configurar o envio de e-mails).";
  if (/rate limit|security purposes/i.test(bruto)) return "Muitos pedidos seguidos. Espere alguns minutos e tente de novo.";
  if (/user already registered|already been registered/i.test(bruto)) return "Este e-mail já tem conta. Use Entrar ou \"Esqueci a senha\".";
  if (/database error saving new user/i.test(bruto))
    return "Não consegui criar a conta (celular não conferido ou já com conta). Saia da calculadora, entre de novo e tente outra vez; se continuar, fale com o administrador.";
  if (/signups? not allowed|signup is disabled/i.test(bruto)) return "O cadastro está fechado no momento. Fale com o administrador.";
  if (/unable to validate email|invalid format|email address .* is invalid/i.test(bruto)) return "Confira o e-mail: parece que está errado.";
  if (/email not confirmed/i.test(bruto)) return "E-mail ainda não confirmado. Veja a mensagem que chegou no seu e-mail.";
  if (status === 401 || /jwt expired/i.test(bruto)) return "Seu acesso venceu. Entre de novo.";
  if (status === 429) return "Muitas tentativas. Espere um pouco e tente de novo.";
  return bruto || `Erro ${status} no servidor.`;
}

// ---------- Login ----------

export async function entrar(email, senha) {
  const r = await pedir("/auth/v1/token?grant_type=password", {
    metodo: "POST",
    corpo: { email: email.trim().toLowerCase(), password: senha },
  });
  return guardar(r);
}

// Acesso válido para o próximo pedido (renova se estiver para vencer).
async function tokenValido() {
  const s = sessao();
  if (!s) throw new ErroFazenda("Entre com seu e-mail e senha.", { sessaoVencida: true });
  if (s.expires_at - FOLGA_S > Date.now() / 1000) return s.access_token;
  try {
    const r = await pedir("/auth/v1/token?grant_type=refresh_token", {
      metodo: "POST",
      corpo: { refresh_token: s.refresh_token },
    });
    return guardar(r).access_token;
  } catch (erro) {
    if (erro.semInternet) throw erro; // sem internet: a sessão continua guardada
    apagar(); // renovação recusada: precisa entrar de novo
    throw new ErroFazenda("Seu acesso venceu. Entre de novo.", { sessaoVencida: true });
  }
}

// ---------- Criar conta ----------

// Cadastro novo: o Supabase manda um e-mail de confirmação com um link que volta para este app.
// nome e celular vão nos dados do usuário: o banco cria o perfil com eles (script 06).
// Devolve { confirmar: true } (falta clicar no link) ou { entrou: true } (confirmação desligada).
// Com a confirmação ligada, e-mail que já tem conta também recebe { confirmar: true }: o Supabase
// não conta a ninguém quais e-mails existem.
// comprovante = o do login da calculadora: o banco confere com o Apps Script que o celular é
// mesmo desta pessoa (script 112) e apaga o comprovante logo depois.
export async function criarConta(email, senha, nome, celular, comprovante) {
  // antes: confere o celular (frase certa; o banco confere de novo ao criar o login)
  const c = await pedir("/rest/v1/rpc/conferir_cadastro", {
    metodo: "POST",
    corpo: { p_celular: celular, p_comprovante: comprovante || "" },
  });
  if (!c?.ok) throw new ErroFazenda(c?.texto || "Não consegui conferir o seu celular.");
  const volta = `${location.origin}${location.pathname}`;
  const r = await pedir(`/auth/v1/signup?redirect_to=${encodeURIComponent(volta)}`, {
    metodo: "POST",
    corpo: { email: email.trim().toLowerCase(), password: senha, data: { nome, celular, comprovante } },
  });
  if (r?.access_token) {
    guardar(r);
    return { entrou: true };
  }
  return { confirmar: true };
}

// ---------- Senha ----------

// Quem já entrou troca a senha.
export async function trocarSenha(nova) {
  const token = await tokenValido();
  await pedir("/auth/v1/user", { metodo: "PUT", corpo: { password: nova }, token });
}

// Esqueci a senha: o Supabase manda um e-mail com um link que volta para este app
// (o endereço precisa estar liberado no Supabase: Authentication → URL Configuration).
export async function pedirLinkSenha(email) {
  const volta = `${location.origin}${location.pathname}`;
  await pedir(`/auth/v1/recover?redirect_to=${encodeURIComponent(volta)}`, {
    metodo: "POST",
    corpo: { email: email.trim().toLowerCase() },
  });
}

// O link do e-mail volta com o acesso no endereço: #access_token=...&refresh_token=...&type=recovery
// (senha nova) ou type=signup (confirmou o cadastro); ou #error=...&error_code=otp_expired se o link
// venceu. Devolve null se não é a volta do link, { ok: true, tipo: "recovery" | "signup" } se entrou
// ou { erro: "frase" }.
export async function voltaDoLink() {
  const hash = location.hash.replace(/^#/, "");
  if (!/(^|&)(access_token|error)=/.test(hash)) return null;
  const p = new URLSearchParams(hash);
  history.replaceState(null, "", `${location.pathname}#/fazenda`); // tira o acesso do endereço
  if (p.get("error")) {
    return {
      erro: p.get("error_code") === "otp_expired"
        ? "O link venceu ou já foi usado. Se for da confirmação do cadastro, tente Entrar; se não der, use \"Esqueci a senha\"."
        : "Não consegui usar o link. Tente Entrar ou use \"Esqueci a senha\".",
    };
  }
  const tipo = p.get("type");
  if (tipo !== "recovery" && tipo !== "signup") return null;
  const token = p.get("access_token");
  const usuario = await pedir("/auth/v1/user", { token });
  guardar({
    access_token: token,
    refresh_token: p.get("refresh_token"),
    expires_at: Number(p.get("expires_at")) || undefined,
    expires_in: Number(p.get("expires_in")) || 3600,
    user: usuario,
  });
  return { ok: true, tipo };
}

export async function sair() {
  const s = sessao();
  apagar();
  if (s) {
    // avisa o servidor (se houver internet); sem internet, só esquece no aparelho
    // scope=local: sai só deste aparelho (sem ele, o Supabase desconecta a pessoa de TODOS os aparelhos)
    pedir("/auth/v1/logout?scope=local", { metodo: "POST", token: s.access_token }).catch(() => {});
  }
}

// ---------- Ler e chamar o banco ----------

// consultar("fazendas", { select: "id,nome", order: "nome" })
// Filtros no formato do Supabase (PostgREST): { status: "eq.pendente", id: "in.(1,2)" }.
export async function consultar(tabela, filtros = {}) {
  const token = await tokenValido();
  const busca = new URLSearchParams(filtros).toString();
  return pedir(`/rest/v1/${tabela}${busca ? `?${busca}` : ""}`, { token });
}

// chamar("aprovar_despesa", { p_despesa_id: 12, p_parcelas: [...] })
export async function chamar(funcao, parametros = {}) {
  const token = await tokenValido();
  return pedir(`/rest/v1/rpc/${funcao}`, { metodo: "POST", corpo: parametros, token });
}

// Sobe um arquivo para o Storage do Supabase (ex.: o áudio de um recado, etapa F3).
// Se o mesmo caminho já subiu antes (a resposta se perdeu), vale como subido.
export async function subirArquivo(pasta, caminho, arquivo, tipo) {
  const token = await tokenValido();
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), 120000); // áudio pode demorar com internet fraca
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/storage/v1/object/${pasta}/${caminho}`, {
      method: "POST",
      headers: { apikey: SUPABASE_CHAVE, Authorization: `Bearer ${token}`, "Content-Type": tipo },
      body: arquivo,
      signal: controle.signal,
    });
  } catch {
    throw new ErroFazenda("Sem internet (ou o servidor não respondeu). Tente de novo.", { semInternet: true });
  } finally {
    clearTimeout(relogio);
  }
  if (r.ok) return;
  const texto = await r.text();
  if (/duplicate|already exists/i.test(texto)) return; // já estava lá
  let dados = null;
  try {
    dados = JSON.parse(texto);
  } catch {
    dados = { message: texto };
  }
  throw new ErroFazenda(fraseDoErro(r.status, dados), { sessaoVencida: r.status === 401 });
}
