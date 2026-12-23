// Centros de custo da fazenda (script 85): os gerais (Pecuária de Leite, Recria, Particular)
// valem para todas e só o admin mexe; os da fazenda (ex.: "Safra 2025/2026") o dono, o
// gerente, o técnico financeiro ou o admin criam, corrigem e inativam (com motivo).
// Vai direto ao banco, sem fila (precisa de internet): o centro novo tem que existir no banco
// antes de ser escolhido numa despesa.
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";

export const TIPOS_CENTRO = {
  custo: "Custo do leite (entra no DRE)",
  safra: "Safra / lavoura (fora do DRE até fechar a safra)",
  fora: "Fora do custo (ex.: particular)",
};

let h = null;
let lista = [];
let pode = false;

export function desenharCentros(cadastros) {
  if (!h) return;
  const c = cadastros?.valor;
  lista = c?.centros || [];
  pode = !!c?.podeCentro;
  const cartao = $("fazendaCentros");
  cartao.hidden = !pode || h.fazenda() == null;
  if (cartao.hidden) return;
  const linha = (x) => `<div class="animal">
      <div class="animal-linha"><strong>${x.fazenda_id == null ? "🔒 " : ""}${escapar(x.nome)}</strong>
        <span class="animal-cat">${escapar(TIPOS_CENTRO[x.tipo] || x.tipo)}</span></div>
      ${x.fazenda_id == null
        ? `<span class="animal-cat">Geral: vale para todas as fazendas (só o administrador muda).</span>`
        : x.ativo
          ? `<div class="san-botoes"><button type="button" class="link" data-centro-corrigir="${x.id}">Corrigir</button>
             <button type="button" class="link" data-centro-inativar="${x.id}">Inativar</button></div>`
          : `<span class="animal-cat">Inativo: ${escapar(x.motivo_inativo || "")}</span>`}
    </div>`;
  const ativos = lista.filter((x) => x.ativo);
  const inativos = lista.filter((x) => !x.ativo);
  $("centrosLista").innerHTML = ativos.map(linha).join("")
    + (inativos.length ? `<details class="manejo"><summary>Inativos (${inativos.length})</summary>${inativos.map(linha).join("")}</details>` : "");
}

function abrirForm(centro) {
  const f = $("formCentro");
  f.hidden = false;
  f.elements.id.value = centro?.id ?? "";
  f.elements.nome.value = centro?.nome ?? "";
  f.elements.tipo.value = centro?.tipo ?? "custo";
  $("tituloCentro").textContent = centro ? `Corrigir: ${centro.nome}` : "Novo centro de custo";
  $("erroCentro").hidden = true;
  f.elements.nome.focus();
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroCentro") : $("okCentro");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroCentro").hidden = true;
}

export function ligarCentros(ajudantes) {
  h = ajudantes;
  $("btnNovoCentro").addEventListener("click", () => {
    $("okCentro").hidden = true;
    abrirForm(null);
  });
  $("btnCentroCancelar").addEventListener("click", () => {
    $("formCentro").hidden = true;
  });

  $("formCentro").addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const f = $("formCentro").elements;
    const nome = f.nome.value.trim().replace(/\s+/g, " ");
    if (nome.length < 2) return mensagem("Escreva o nome do centro.", true);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para criar ou mudar centros de custo.", true);
    const dados = { nome, tipo: f.tipo.value };
    if (f.id.value) dados.id = Number(f.id.value);
    try {
      await chamar("salvar_centro_custo", { p_fazenda_id: h.fazenda(), p_dados: dados });
    } catch (erro) {
      const msg = /duplicate|centros_custo_nome_ativo/i.test(erro.message) ? `Já existe um centro ativo chamado "${nome}" nesta fazenda.` : erro.message;
      return mensagem(`❌ ${msg}`, true);
    }
    $("formCentro").hidden = true;
    mensagem(`✅ Centro "${nome}" ${dados.id ? "corrigido" : "criado"}.`);
    await h.depoisDeMudar();
  }));

  $("centrosLista").addEventListener("click", umDeCadaVez(async (e) => {
    const corrigir = Number(e.target.dataset?.centroCorrigir);
    if (corrigir) return abrirForm(lista.find((x) => x.id === corrigir));
    const inativar = Number(e.target.dataset?.centroInativar);
    if (!inativar) return;
    const centro = lista.find((x) => x.id === inativar);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para inativar.", true);
    const motivo = prompt(`Inativar o centro "${centro.nome}"?\nEle some das listas de escolha; o que já foi lançado nele continua igual.\n\nMotivo:`);
    if (motivo == null) return;
    try {
      await chamar("inativar_centro_custo", { p_centro_id: inativar, p_motivo: motivo });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    mensagem(`✅ Centro "${centro.nome}" inativado.`);
    await h.depoisDeMudar();
  }));
}
