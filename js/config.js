// Configuração do app.

// Endereço do Apps Script de login (termina em /exec). Veja apps-script/LEIAME.md.
// Vazio = login desligado: o app abre direto, sem pedir celular e senha.
export const LOGIN_URL = "https://script.google.com/macros/s/AKfycbxlU0zdfpjTHpkIFxbK0FcIv58nPRKNrI6tUYRr70qT7UsBN146OytiR4WjdzKkM-ru/exec";

// Por quantos dias o login vale no aparelho (funciona offline nesse período).
// Ao mudar o texto dos Termos de uso, aumente a versão: o app pede um novo aceite a todos.
export const TERMOS_VERSAO = "1.1";

// Termos do Minha Fazenda: a MESMA versão da função versao_termos_fazenda() do banco (script 61).
// Mudou o texto? Aumente aqui e no banco: todos aceitam de novo.
export const TERMOS_FAZENDA_VERSAO = "1.0";

export const DIAS_SESSAO = 30;

// Endereço público do app, usado no convite pelo WhatsApp e no aviso de mudança de endereço.
export const APP_URL = "https://assistcal.com.br/";

// O mesmo código é publicado no endereço novo e nos antigos (cowboygyn.github.io/assist-cal/ e
// /ateg-cal/). Nos antigos o app funciona igual, mas mostra o aviso de mudança com o botão que
// leva os dados (js/migrar.js): cada endereço tem o próprio armazenamento.
export const ENDERECO_ANTIGO = (globalThis.location?.hostname ?? "") === "cowboygyn.github.io";

// Prefixo da versão enviada à aba Uso: separa os endereços.
const CAMINHO = globalThis.location?.pathname ?? "";
export const PREFIXO_VERSAO = CAMINHO.startsWith("/ateg-cal/") ? "ateg-cal"
  : ENDERECO_ANTIGO ? "assist-cal" : "assistcal";

// WhatsApp que recebe os pedidos de "Esqueci a senha".
export const WHATSAPP_SUPORTE = "5562991176151";

// ---------- Minha Fazenda (banco Supabase) ----------
// Endereço do projeto e chave PUBLICÁVEL (sb_publishable_...): foi feita para ficar no app.
// Quem protege os dados são as regras do banco (RLS) e o login de cada pessoa.
// NUNCA colocar aqui a chave secret/service_role.
export const SUPABASE_URL = "https://erkcqfdzerxjnskdkxka.supabase.co";
export const SUPABASE_CHAVE = "sb_publishable_0MrlGyVvD8z5ztWacyzauA_6r66s8Zn";
