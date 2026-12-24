// Minha Fazenda: ❓ Consultas rápidas (as perguntas de uma palavra do WhatsApp), sem internet.
// As respostas vêm das cópias do aparelho (fazenda/consultas.js); a data mostra de quando são.
import { $, escapar } from "./comum.js";
import { CONSULTAS, responderConsulta } from "../fazenda/consultas.js";

let copias = null;     // { rebanho, despesas, gerencial, gastos }: cada uma { valor, em }
let nomes = {};
let escolhida = null;

const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// de quando é a cópia que respondeu (financeiro: despesas/gerencial/gastos; rebanho: rebanho)
const ASSUNTO = { saldo: "gerencial", pendentes: "despesas", gastos: "gastos", secar: "rebanho", partos: "rebanho", carencia: "rebanho", rebanho: "rebanho" };

function responder() {
  if (!escolhida || !copias) return;
  const valores = Object.fromEntries(Object.entries(copias).map(([k, v]) => [k, v?.valor]));
  $("consultaResposta").textContent = responderConsulta(escolhida, valores, { hoje: hojeLocal(), nomes });
  $("consultaResposta").hidden = false;
  const em = copias[ASSUNTO[escolhida]]?.em;
  $("consultaQuando").textContent = em
    ? `${navigator.onLine ? "" : "📴 Sem internet. "}Dados de ${quando(em)} (última sincronização).` : "";
  $("consultaQuando").hidden = !em;
  for (const b of $("consultaBotoes").querySelectorAll("button")) b.classList.toggle("escolhida", b.dataset.consulta === escolhida);
}

export function desenharConsultas(c, nomesCategorias) {
  copias = c;
  nomes = nomesCategorias;
  const financeiro = c.despesas?.valor?.financeiro === true;
  $("consultaBotoes").innerHTML = CONSULTAS.filter((x) => !x.financeiro || financeiro)
    .map((x) => `<button type="button" class="secundario" data-consulta="${x.id}">${escapar(x.nome)}</button>`).join("");
  if (escolhida && CONSULTAS.find((x) => x.id === escolhida)?.financeiro && !financeiro) escolhida = null;
  if (escolhida) responder(); // a cópia mudou (sincronizou): a resposta aberta acompanha
  else {
    $("consultaResposta").hidden = true;
    $("consultaQuando").hidden = true;
  }
}

export function ligarConsultas() {
  $("consultaBotoes").addEventListener("click", (e) => {
    const id = e.target.closest("button")?.dataset.consulta;
    if (!id) return;
    escolhida = id;
    responder();
  });
}

export function esconderConsultas() {
  copias = null;
  escolhida = null;
  $("consultaBotoes").innerHTML = "";
  $("consultaResposta").hidden = true;
  $("consultaQuando").hidden = true;
}
