// Inventário de recursos da fazenda (script 105): instalações, máquinas, equipamentos,
// implementos e terra, com a depreciação de cada item (base do COT) e o valor (base do CT).
// Só o financeiro vê (dono, gerente, técnico financeiro, admin). Ver funciona sem internet
// (cópia do aparelho); cadastrar, corrigir e tirar vão direto ao banco, sem fila.
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";
import { GRUPOS, ORDEM_GRUPOS, contaBem, somaRateio, resumoBens } from "../fazenda/bens.js";

let h = null;
let copia = null;    // valor do bens_app
let centros = [];    // centros de custo ativos da fazenda (gerais + os dela)

const brl = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");
const lerNum = (t) => {
  const s = String(t ?? "").trim();
  if (!s) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
};
const ESTADOS = { bom: "bom", regular: "regular", ruim: "ruim" };

export function desenharBens(bens, plano) {
  if (!h) return;
  const cartao = $("fazendaBens");
  copia = bens?.valor || null;
  centros = plano?.valor.centros || [];
  cartao.hidden = !copia?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  $("btnNovoBem").hidden = !copia.pode;
  $("bensSituacao").textContent = `Valores de ${h.quando(bens.em)} (a conta é feita com a data de hoje no banco). Precisa de internet para cadastrar ou mudar.`;

  const lista = copia.bens || [];
  const { grupos, total } = resumoBens(lista);
  const linhasResumo = ORDEM_GRUPOS.filter((g) => grupos[g]).map((g) =>
    `<tr><td>${GRUPOS[g]}</td><td>${grupos[g].itens}</td><td>R$ ${brl(grupos[g].valor)}</td><td>${g === "terra" ? "—" : `R$ ${brl(grupos[g].mensal)}`}</td></tr>`).join("");
  const porCentro = (copia.depreciacao_mes || []).map((d) => `${escapar(d.centro)} R$ ${brl(d.valor)}`).join(" · ");
  $("bensResumo").innerHTML = lista.some((b) => b.situacao === "ativo")
    ? `<table class="tabela"><thead><tr><th>Grupo</th><th>Itens</th><th>Vale hoje</th><th>Depreciação/mês</th></tr></thead>
        <tbody>${linhasResumo}</tbody>
        <tfoot><tr><th>Total</th><th>${total.itens}</th><th>R$ ${brl(total.valor)}</th><th>R$ ${brl(total.mensal)}</th></tr></tfoot></table>
       ${porCentro ? `<p class="login-texto">Depreciação deste mês por centro de custo: ${porCentro}.</p>` : ""}`
    : `<p class="login-texto">Nenhum item cadastrado ainda. Comece pelas instalações e máquinas principais (curral, sala de ordenha, ordenhadeira, tanque, trator) e pela terra.</p>`;

  const linha = (b) => {
    const rateio = (b.rateio || []).map((r) => `${escapar(r.centro)} ${num(r.pct)}%`).join(", ");
    const jeito = b.grupo === "terra"
      ? `${num(b.area_ha)} ha, avaliada em ${dataBr(b.avaliado_em)}`
      : b.metodo === "novo"
        ? `novo R$ ${brl(b.valor_novo)}, de ${b.ano}, vida ${num(b.vida_util_anos)} anos`
        : `valia R$ ${brl(b.valor_atual)} em ${dataBr(b.avaliado_em)}, mais ${num(b.vida_restante_anos)} anos`;
    const detalhes = [
      b.tipo_nome && b.tipo_nome !== b.descricao && escapar(b.tipo_nome),
      Number(b.quantidade) !== 1 || b.unidade ? `${num(b.quantidade)} ${escapar(b.unidade || "")}`.trim() : "",
      jeito,
      b.grupo !== "terra" && `residual ${num(b.residual_pct)}%`,
      b.estado && `estado ${ESTADOS[b.estado]}`,
    ].filter(Boolean).join(" · ");
    const conta = b.situacao !== "ativo"
      ? `<span class="animal-cat">${b.situacao === "vendido" ? `Vendido por R$ ${brl(b.valor_venda)}` : "Baixado"} em ${dataBr(b.saida_em)}: ${escapar(b.motivo_saida || "")}</span>`
      : `<span class="animal-cat"><b>vale hoje R$ ${brl(b.valor_hoje)}</b>${b.grupo === "terra" ? "" : b.totalmente_depreciado
          ? " · ⚠️ já passou da vida útil: só entra no capital (CT)"
          : ` · deprecia R$ ${brl(b.mensal_hoje)}/mês até ${dataBr(b.fim)}`}</span>`;
    return `<div class="animal">
        <div class="animal-linha"><strong>${escapar(b.descricao)}</strong></div>
        <span class="animal-cat">${detalhes}</span>
        ${conta}
        <div class="animal-cat">Centros: ${rateio || "—"}</div>
        ${b.situacao === "ativo" && copia.pode
          ? `<div class="san-botoes"><button type="button" class="link" data-bem-corrigir="${b.id}">Corrigir</button>
             <button type="button" class="link" data-bem-saida="${b.id}">Vendido / baixado</button></div>` : ""}
      </div>`;
  };
  const ativos = lista.filter((b) => b.situacao === "ativo");
  const fora = lista.filter((b) => b.situacao !== "ativo");
  $("bensLista").innerHTML = ORDEM_GRUPOS.map((g) => {
    const doGrupo = ativos.filter((b) => b.grupo === g);
    return doGrupo.length ? `<details class="manejo" open><summary>${GRUPOS[g]} (${doGrupo.length})</summary>${doGrupo.map(linha).join("")}</details>` : "";
  }).join("") + (fora.length ? `<details class="manejo"><summary>Vendidos e baixados (${fora.length})</summary>${fora.map(linha).join("")}</details>` : "");
}

// ---------- formulário ----------
function opcoesTipos(grupo, atual) {
  const tipos = (copia?.tipos || []).filter((t) => t.grupo === grupo);
  return `<option value="">— outro (sem tipo da lista) —</option>` +
    tipos.map((t) => `<option value="${t.id}"${t.id === atual ? " selected" : ""}>${escapar(t.nome)}</option>`).join("");
}

function linhaRateio(centroId, pct) {
  const opcoes = centros.map((c) => `<option value="${c.id}"${c.id === centroId ? " selected" : ""}>${escapar(c.nome)}</option>`).join("");
  return `<div class="revisar-linha bem-rateio">
      <label class="campo"><span>Centro de custo</span><select name="rateio_centro">${opcoes}</select></label>
      <label class="campo"><span>%</span><input name="rateio_pct" type="text" inputmode="decimal" value="${pct ?? ""}" autocomplete="off"></label>
      <button type="button" class="link" data-rateio-tirar>Tirar</button>
    </div>`;
}

const lerRateio = () => [...$("bemRateio").querySelectorAll(".bem-rateio")].map((l) => ({
  centro_custo_id: Number(l.querySelector("[name=rateio_centro]").value),
  pct: lerNum(l.querySelector("[name=rateio_pct]").value),
}));

// mostra os campos do grupo e do jeito escolhidos; prévia da conta
function ajustar() {
  const e = $("formBem").elements;
  const terra = e.grupo.value === "terra";
  const metodo = terra ? "terra" : e.metodo.value;
  $("formBem").querySelectorAll("[data-bem-para]").forEach((el) => {
    el.hidden = !el.dataset.bemPara.split(" ").includes(metodo);
  });
  const soma = somaRateio(lerRateio());
  $("bemSomaRateio").textContent = `Soma: ${num(soma)}%${soma === 100 ? " ✓" : " (tem de dar 100%)"}`;
  const b = {
    grupo: e.grupo.value, metodo, ano: Number(e.ano.value) || null,
    valor_novo: lerDinheiro(e.valor_novo.value), vida_util_anos: lerNum(e.vida_util_anos.value),
    valor_atual: lerDinheiro(e.valor_atual.value), vida_restante_anos: lerNum(e.vida_restante_anos.value),
    avaliado_em: e.avaliado_em.value || hoje(), residual_pct: lerNum(e.residual_pct.value) || 0,
  };
  const c = contaBem(b, hoje());
  $("bemPrevia").textContent = !c ? "" : terra
    ? `A terra não deprecia: entra só no capital (CT) com R$ ${brl(c.valorHoje)}.`
    : `Deprecia R$ ${brl(c.anual)} por ano (R$ ${brl(c.anual / 12)} por mês) de ${dataBr(c.inicio)} a ${dataBr(c.fim)}; valor residual R$ ${brl(c.residual)}; vale hoje R$ ${brl(c.valorHoje)}.` +
      (c.totalmente ? " ⚠️ Já passou da vida útil: não entra mais no COT." : "");
}

// trocou o tipo: sugere a vida útil e o residual dele (só se o campo está vazio ou era a sugestão)
function aoTrocarTipo() {
  const e = $("formBem").elements;
  const t = (copia?.tipos || []).find((x) => x.id === Number(e.tipo_id.value));
  if (t) {
    if (!e.descricao.value.trim() || e.descricao.dataset.sugerida === "1") {
      e.descricao.value = t.nome;
      e.descricao.dataset.sugerida = "1";
    }
    e.residual_pct.value = num(t.residual_pct);
    if (t.vida_util_anos) e.vida_util_anos.value = num(t.vida_util_anos);
    $("bemVidaSugerida").textContent = t.vida_util_anos
      ? `Vida útil sugerida para ${t.nome}: ${num(t.vida_util_anos)} anos, residual ${num(t.residual_pct)}% (a confirmar: troque se souber a do item).` : "";
  } else {
    $("bemVidaSugerida").textContent = "";
  }
  ajustar();
}

function abrirForm(bem) {
  const f = $("formBem");
  const e = f.elements;
  f.hidden = false;
  e.id.value = bem?.id ?? "";
  e.grupo.value = bem?.grupo ?? "instalacao";
  e.tipo_id.innerHTML = opcoesTipos(e.grupo.value, bem?.tipo_id ?? null);
  e.descricao.value = bem?.descricao ?? "";
  e.descricao.dataset.sugerida = "";
  e.quantidade.value = bem ? num(bem.quantidade) : "1";
  e.unidade.value = bem?.unidade ?? "";
  e.estado.value = bem?.estado ?? "";
  e.ano.value = bem?.ano ?? "";
  e.ano.max = hoje().slice(0, 4);
  e.metodo.value = bem?.metodo ?? "atual";
  e.valor_novo.value = bem?.valor_novo != null ? brl(bem.valor_novo) : "";
  e.vida_util_anos.value = bem?.vida_util_anos != null ? num(bem.vida_util_anos) : "";
  e.valor_atual.value = bem?.valor_atual != null ? brl(bem.valor_atual) : "";
  e.vida_restante_anos.value = bem?.vida_restante_anos != null ? num(bem.vida_restante_anos) : "";
  e.avaliado_em.value = bem?.avaliado_em ?? hoje();
  e.avaliado_em.max = hoje();
  e.residual_pct.value = bem ? num(bem.residual_pct) : "";
  e.area_ha.value = bem?.area_ha != null ? num(bem.area_ha) : "";
  e.observacoes.value = bem?.observacoes ?? "";
  e.motivo.value = "";
  $("bemMotivo").hidden = !bem;
  const leite = centros.find((c) => /pecu[aá]ria de leite/i.test(c.nome)) || centros[0];
  const rateio = bem?.rateio?.length ? bem.rateio : [{ centro_custo_id: leite?.id, pct: 100 }];
  $("bemRateio").innerHTML = rateio.map((r) => linhaRateio(r.centro_custo_id, num(r.pct))).join("");
  $("tituloBem").textContent = bem ? `Corrigir: ${bem.descricao}` : "Novo item";
  $("bemVidaSugerida").textContent = "";
  $("erroBem").hidden = true;
  $("formBemSaida").hidden = true;
  ajustar();
  e.grupo.focus();
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroBem") : $("okBem");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroBem").hidden = true;
}

export function ligarBens(ajudantes) {
  h = ajudantes;
  const f = $("formBem");
  $("btnNovoBem").addEventListener("click", () => {
    $("okBem").hidden = true;
    abrirForm(null);
  });
  $("btnBemCancelar").addEventListener("click", () => { f.hidden = true; });
  f.elements.grupo.addEventListener("change", () => {
    f.elements.tipo_id.innerHTML = opcoesTipos(f.elements.grupo.value, null);
    aoTrocarTipo();
  });
  f.elements.tipo_id.addEventListener("change", aoTrocarTipo);
  f.elements.descricao.addEventListener("input", () => { f.elements.descricao.dataset.sugerida = ""; });
  f.addEventListener("input", ajustar);
  f.addEventListener("change", ajustar);
  $("btnBemMaisCentro").addEventListener("click", () => {
    const usados = new Set(lerRateio().map((r) => r.centro_custo_id));
    const livre = centros.find((c) => !usados.has(c.id));
    $("bemRateio").insertAdjacentHTML("beforeend", linhaRateio(livre?.id, ""));
    ajustar();
  });
  $("bemRateio").addEventListener("click", (ev) => {
    if (!ev.target.hasAttribute("data-rateio-tirar")) return;
    if ($("bemRateio").querySelectorAll(".bem-rateio").length > 1) ev.target.closest(".bem-rateio").remove();
    ajustar();
  });

  f.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = f.elements;
    const grupo = e.grupo.value;
    const terra = grupo === "terra";
    const descricao = e.descricao.value.trim().replace(/\s+/g, " ");
    if (descricao.length < 2) return mensagem("Escreva a descrição do item (ex.: Curral de 2010, Trator Valtra A950).", true);
    const rateio = lerRateio();
    if (rateio.some((r) => r.pct == null || Number.isNaN(r.pct) || r.pct <= 0)) return mensagem("Preencha a % de cada centro de custo.", true);
    if (new Set(rateio.map((r) => r.centro_custo_id)).size !== rateio.length) return mensagem("Um centro de custo está repetido na divisão.", true);
    if (somaRateio(rateio) !== 100) return mensagem(`A divisão entre os centros soma ${num(somaRateio(rateio))}%: tem de dar 100%.`, true);
    const quantidade = lerNum(e.quantidade.value) ?? 1;
    if (Number.isNaN(quantidade) || quantidade <= 0) return mensagem("Quantidade: escreva um número maior que zero.", true);
    const dados = {
      grupo, descricao, quantidade, rateio,
      tipo_id: e.tipo_id.value ? Number(e.tipo_id.value) : null,
      unidade: e.unidade.value.trim(),
      estado: e.estado.value,
      ano: e.ano.value ? Number(e.ano.value) : null,
      observacoes: e.observacoes.value.trim(),
    };
    const dinheiro = (campo, nome) => {
      const v = lerDinheiro(e[campo].value);
      if (v == null || Number.isNaN(v) || v <= 0) throw new Error(`${nome}: escreva só o valor (ex.: 150.000,00).`);
      return v;
    };
    const anos = (campo, nome) => {
      const v = lerNum(e[campo].value);
      if (v == null || Number.isNaN(v) || v <= 0 || v > 100) throw new Error(`${nome}: de 1 a 100 anos.`);
      return v;
    };
    try {
      if (terra) {
        dados.valor_atual = dinheiro("valor_atual", "Valor da terra");
        dados.area_ha = lerNum(e.area_ha.value);
        if (!(dados.area_ha > 0)) throw new Error("Terra: informe a área em hectares.");
        dados.avaliado_em = e.avaliado_em.value;
      } else {
        dados.metodo = e.metodo.value;
        const resid = lerNum(e.residual_pct.value);
        if (resid != null && (Number.isNaN(resid) || resid < 0 || resid > 100)) throw new Error("Valor residual: de 0 a 100%.");
        dados.residual_pct = resid;
        if (dados.metodo === "novo") {
          dados.valor_novo = dinheiro("valor_novo", "Valor de um item novo");
          dados.vida_util_anos = anos("vida_util_anos", "Vida útil total");
          if (!dados.ano) throw new Error("Informe o ano da construção ou da compra.");
        } else {
          dados.valor_atual = dinheiro("valor_atual", "Quanto vale hoje");
          dados.vida_restante_anos = anos("vida_restante_anos", "Quantos anos ainda dura");
          dados.avaliado_em = e.avaliado_em.value || hoje();
        }
      }
    } catch (erro) {
      return mensagem(erro.message, true);
    }
    if (dados.avaliado_em && dados.avaliado_em > hoje()) return mensagem("A data da avaliação não pode ser no futuro.", true);
    if (e.id.value) {
      dados.id = Number(e.id.value);
      dados.motivo = e.motivo.value.trim();
      if (dados.motivo.length < 3) return mensagem("Escreva o motivo da correção (ex.: avaliação nova, ano estava errado).", true);
    }
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para cadastrar ou mudar o inventário.", true);
    let resposta;
    try {
      resposta = await chamar("salvar_bem", { p_fazenda_id: h.fazenda(), p_dados: dados });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    f.hidden = true;
    const avisos = resposta?.avisos || [];
    mensagem(`✅ "${descricao}" ${dados.id ? "corrigido" : "cadastrado"}.${avisos.length ? ` ⚠️ ${avisos.join(" ")}` : ""}`);
    await h.depoisDeMudar();
  }));

  // vendido ou baixado
  const fs = $("formBemSaida");
  const ajustarSaida = () => { $("bemValorVenda").hidden = fs.elements.situacao.value !== "vendido"; };
  fs.elements.situacao.addEventListener("change", ajustarSaida);
  $("btnBemSaidaCancelar").addEventListener("click", () => { fs.hidden = true; });
  $("bensLista").addEventListener("click", (ev) => {
    const corrigir = Number(ev.target.dataset?.bemCorrigir);
    if (corrigir) return abrirForm((copia?.bens || []).find((b) => b.id === corrigir));
    const saida = Number(ev.target.dataset?.bemSaida);
    if (!saida) return;
    const bem = (copia?.bens || []).find((b) => b.id === saida);
    f.hidden = true;
    fs.hidden = false;
    fs.elements.id.value = saida;
    fs.elements.situacao.value = "vendido";
    fs.elements.data.value = hoje();
    fs.elements.data.max = hoje();
    fs.elements.valor_venda.value = "";
    fs.elements.motivo.value = "";
    $("tituloBemSaida").textContent = `Tirar do inventário: ${bem.descricao}`;
    $("erroBem").hidden = true;
    ajustarSaida();
    fs.scrollIntoView({ block: "nearest" });
  });
  fs.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = fs.elements;
    const motivo = e.motivo.value.trim();
    if (!e.data.value || e.data.value > hoje()) return mensagem("Informe a data (não pode ser no futuro).", true);
    if (motivo.length < 3) return mensagem("Escreva o motivo (ex.: vendi para o vizinho, quebrou sem conserto).", true);
    let valor = null;
    if (e.situacao.value === "vendido") {
      valor = lerDinheiro(e.valor_venda.value);
      if (valor == null || Number.isNaN(valor) || valor <= 0) return mensagem("Informe o valor da venda.", true);
    }
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para tirar itens do inventário.", true);
    let resposta;
    try {
      resposta = await chamar("saida_bem", { p_bem_id: Number(e.id.value), p_situacao: e.situacao.value,
        p_data: e.data.value, p_motivo: motivo, p_valor_venda: valor });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    fs.hidden = true;
    const avisos = resposta?.avisos || [];
    mensagem(`✅ Item tirado do inventário.${avisos.length ? ` ⚠️ ${avisos.join(" ")}` : ""}`);
    await h.depoisDeMudar();
  }));
}
