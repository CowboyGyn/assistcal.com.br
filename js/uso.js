// Contagem de uso dos módulos: guarda os eventos no aparelho (funciona offline) e
// envia em lote para o Apps Script, que grava na aba "Uso" da planilha.
import { LOGIN_URL, PREFIXO_VERSAO } from "./config.js";
import { sessaoAtual } from "./ui/login.js";

const CHAVE_FILA = "ateg-cal:uso";
const MAX_FILA = 300; // offline por muito tempo: guarda só os eventos mais recentes
const LOTE = 100;
const ESPERA_ENVIO_MS = 5000;

let espera = null;
let enviando = false;

function lerFila() {
  try {
    const fila = JSON.parse(localStorage.getItem(CHAVE_FILA));
    return Array.isArray(fila) ? fila : [];
  } catch {
    return [];
  }
}

function gravarFila(fila) {
  try {
    localStorage.setItem(CHAVE_FILA, JSON.stringify(fila.slice(-MAX_FILA)));
  } catch {
    // Sem armazenamento: o uso deste aparelho não é contado.
  }
}

export function registrarUso(modulo, acao) {
  if (!LOGIN_URL) return;
  gravarFila([...lerFila(), { quando: new Date().toISOString(), modulo, acao }]);
  // Junta os eventos de alguns segundos num envio só.
  clearTimeout(espera);
  espera = setTimeout(enviarUso, ESPERA_ENVIO_MS);
}

// A versão em uso é o nome do cache do service worker deste endereço (ex.: "assist-cal-v34").
// Nome da cópia guardada: o MESMO do sw.js ("ateg-cal" no /ateg-cal/, senão "assist-cal").
// O que vai para a aba Uso usa o PREFIXO_VERSAO, que separa os endereços (assistcal.com.br = "assistcal").
const PREFIXO_COPIA = (globalThis.location?.pathname ?? "").startsWith("/ateg-cal/") ? "ateg-cal" : "assist-cal";

export async function versaoApp() {
  try {
    // durante a atualização há duas cópias (a velha e a nova): vale a de número maior
    const numeros = (await caches.keys())
      .filter((k) => k.startsWith(`${PREFIXO_COPIA}-v`))
      .map((k) => Number(k.slice(`${PREFIXO_COPIA}-v`.length)) || 0);
    return numeros.length ? `${PREFIXO_VERSAO}-v${Math.max(...numeros)}` : "";
  } catch {
    return "";
  }
}

// No computador de teste (localhost) não há service worker nem cópia: lê o número do sw.js.
export async function versaoDoArquivo() {
  try {
    const texto = await (await fetch("sw.js", { cache: "no-store" })).text();
    return texto.match(/const NUMERO = (\d+);/)?.[1] ?? "";
  } catch {
    return "";
  }
}

export async function enviarUso() {
  const sessao = sessaoAtual();
  if (enviando || !sessao || !navigator.onLine || !lerFila().length) return;
  enviando = true;
  try {
    for (;;) {
      const lote = lerFila().slice(0, LOTE);
      if (!lote.length) break;
      const resp = await fetch(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          acao: "uso",
          celular: sessao.celular,
          comprovante: sessao.comprovante,
          // Sem service worker vai só o prefixo: a planilha ainda sabe de qual endereço veio o uso.
          versaoApp: (await versaoApp()) || PREFIXO_VERSAO,
          eventos: lote,
        }),
      });
      const r = await resp.json();
      // Script antigo ou recusa: mantém a fila para tentar depois.
      if (!r.ok) break;
      gravarFila(lerFila().slice(lote.length));
    }
  } catch {
    // Sem conexão com o script: tenta de novo na próxima oportunidade.
  } finally {
    enviando = false;
  }
}
