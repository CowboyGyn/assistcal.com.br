// Cartão 🐮 Cadastrar animal (script 87, operação animal_novo): um animal por vez, pela fila
// (funciona sem internet). A conferência e o pacote moram em ../fazenda/animalnovo.js (testado).
// Elite só aparece para quem vê o financeiro. O animal novo só pode receber eventos depois de
// subir (o número dele vem do banco).
import { $, escapar } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { montarAnimal, RACAS, FRACOES, ORIGENS, TIPOS_COBERTURA } from "../fazenda/animalnovo.js";

const form = $("formAnimalNovo");
let h = null;
let touros = [];
let femeas = [];

const opcao = (valor, texto) => `<option value="${escapar(String(valor))}">${escapar(texto)}</option>`;

function opcoesTouro(vazio) {
  return opcao("", vazio) + touros.map((t) => opcao(t.id, `${t.nome}${t.codigo ? ` (${t.codigo})` : ""}`)).join("")
    + opcao("texto", "Outro (sem cadastro)...");
}

// Mostra só o que vale para o que já foi escolhido.
function ajustar() {
  const f = form.elements;
  const femea = f.sexo.value === "femea";
  const origem = f.origem.value;
  const compra = origem === "comprado";
  form.querySelector("[data-chegada]").hidden = origem === "nascido";
  for (const el of form.querySelectorAll("[data-compra]")) el.hidden = !compra;
  form.querySelector("[data-despesa]").hidden = !(compra && f.despesa.checked);
  form.querySelector("[data-mae-texto]").hidden = f.mae.value !== "texto";
  form.querySelector("[data-pai-texto]").hidden = f.pai.value !== "texto";
  form.querySelector("[data-femea]").hidden = !femea;
  form.querySelector("[data-pariu]").hidden = !f.pariu.checked;
  form.querySelector("[data-seca]").hidden = f.situacaoHoje.value !== "seca";
  form.querySelector("[data-prenhe]").hidden = !f.prenhe.checked;
  form.querySelector("[data-touro-cob-texto]").hidden = f.touroCobertura.value !== "texto";
  for (const el of form.querySelectorAll("[data-liberacao]")) el.hidden = !femea || f.pariu.checked;
  for (const el of form.querySelectorAll("[data-elite-campos]")) el.hidden = !f.elite.checked;
}

// Chamado a cada desenho (cópia do aparelho): listas de mães e touros, e se vê o financeiro.
export function preencherAnimalNovo(rebanho, cadastros, despesas) {
  if (!h) return;
  form.hidden = h.fazenda() == null;
  const f = form.elements;
  touros = cadastros?.valor.touros ?? [];
  femeas = (rebanho?.valor.animais ?? []).filter((a) => a.sexo === "femea")
    .sort((a, b) => h.rotulo(a).localeCompare(h.rotulo(b), "pt-BR"));
  if (!f.raca.options.length) {
    f.raca.innerHTML = opcao("", "Não informada") + Object.entries(RACAS).map(([k, v]) => opcao(k, v)).join("");
    f.fracao.innerHTML = opcao("", "Não informada") + FRACOES.map((x) => opcao(x, x === "desconhecido" ? "não sei" : x)).join("");
    f.origem.innerHTML = Object.entries(ORIGENS).map(([k, v]) => opcao(k, v)).join("");
    f.tipoCobertura.innerHTML = Object.entries(TIPOS_COBERTURA).map(([k, v]) => opcao(k, v)).join("");
    f.forma.innerHTML = opcao("", "não sei") + h.FORMAS.map((x) => opcao(x, h.NOME_FORMA[x] || x)).join("");
  }
  const antes = { mae: f.mae.value, pai: f.pai.value, touroCobertura: f.touroCobertura.value };
  f.mae.innerHTML = opcao("", "Não informada") + femeas.map((a) => opcao(a.animal_id, h.rotulo(a))).join("")
    + opcao("texto", "Outra (sem cadastro)...");
  f.pai.innerHTML = opcoesTouro("Não informado");
  f.touroCobertura.innerHTML = opcoesTouro("Não informado");
  for (const [campo, valor] of Object.entries(antes)) {
    if ([...f[campo].options].some((o) => o.value === valor)) f[campo].value = valor;
  }
  for (const campo of ["nascimento", "entrada", "ultimoParto", "secaEm", "cobertura", "desmama", "liberacao"]) f[campo].max = h.hoje();
  form.querySelector("[data-elite]").hidden = !despesas?.valor.financeiro;
  if (form.querySelector("[data-elite]").hidden) f.elite.checked = false;
  ajustar();
}

function camposDoForm() {
  const f = form.elements;
  const c = {};
  for (const el of f) {
    if (!el.name) continue;
    c[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return c;
}

export function ligarAnimalNovo(ajudantes) {
  h = ajudantes;
  form.addEventListener("change", (e) => {
    if (["sexo", "origem", "despesa", "mae", "pai", "pariu", "situacaoHoje", "prenhe", "touroCobertura", "elite"].includes(e.target.name)) ajustar();
  });
  form.addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const erro = $("erroAnimalNovo");
    const ok = $("okAnimalNovo");
    ok.hidden = true;
    const r = montarAnimal(camposDoForm(), { hoje: h.hoje(), touros });
    if (r.problema) {
      erro.textContent = r.problema;
      erro.hidden = false;
      return;
    }
    erro.hidden = true;
    if (!confirm(`${r.resumo}\n\nCadastrar?`)) return;
    await lancar(h.fazenda(), "animal_novo", r.dados, r.resumo);
    // próximo animal: mantém origem, chegada, forma e fornecedor (ex.: vários da mesma compra)
    const f = form.elements;
    const manter = new Set(["origem", "entrada", "forma", "fornecedor"]);
    for (const el of f) {
      if (!el.name || manter.has(el.name)) continue;
      if (el.type === "checkbox") el.checked = false;
      else el.value = "";
    }
    f.tipoCobertura.value = "ia";
    form.querySelector("[data-recria]").open = false;
    ajustar();
    ok.textContent = navigator.onLine
      ? "Na fila: enviando..."
      : "📴 Guardado no aparelho: sobe quando a internet voltar. Lançar eventos neste animal só depois de subir.";
    ok.hidden = false;
    await h.depoisDeLancar();
    if (navigator.onLine) ok.hidden = true; // o resultado aparece no quadro 🔄 Sincronização
  }));
}
