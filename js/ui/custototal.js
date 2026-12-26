// COT e CT no DRE do 📊 Gerencial (scripts 105 a 107) e as taxas de juros.
//   COT = COE + depreciação dos bens + mão de obra da família;
//   CT  = COT + juros sobre o capital (bens + rebanho) + remuneração da terra.
// Taxa PADRÃO (Tesouro IPCA+, igual para todas as fazendas: serve para comparar) e taxa
// PRÓPRIA da fazenda (se ela tiver). Mudar uma taxa vai direto ao banco (precisa de internet).
import { $, escapar } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { calcularCustoTotal } from "../fazenda/dre.js";

let h = null;
let custos = null; // valor do custo_total_app da última vez que desenhou

const pct = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");

// o pedaço do DRE depois da margem bruta. d = calcularDre; copia = custo_total_app; mes = "aaaa-mm-01"
export function htmlCustoTotal(d, copia, mes, valorBr, litroBr) {
  custos = copia || null;
  if (!copia) return `<p class="login-texto">Sincronize para ver o COT e o CT.</p>`;
  if (!copia.financeiro) return "";
  const doMes = (copia.meses || []).find((m) => m.mes === mes);
  if (!doMes) return `<p class="login-texto">O COT e o CT são calculados para os últimos 24 meses.</p>`;
  const c = calcularCustoTotal(d, doMes);
  const linha = (nome, v, classe = "", porLitro = null) =>
    `<tr class="${classe}"><td>${escapar(nome)}</td><td class="num">${valorBr(v)}</td><td class="num">${litroBr(porLitro)}</td></tr>`;
  const porL = (v) => (d.litros ? v / d.litros : null);
  const blocoCt = (t, titulo) => t ? `
      ${linha(`(−) Juros sobre o capital (${pct(t.taxa)}% ao ano)`, t.juros, "sub", porL(t.juros))}
      ${linha(`(−) Remuneração da terra (${pct(t.taxa)}% ao ano)`, t.terra, "sub", porL(t.terra))}
      ${linha(titulo, t.ct, "total", t.porLitro.ct)}
      ${linha("Lucro (resultado econômico)", t.lucro, "total", t.porLitro.lucro)}` : "";
  const avisos = [
    c.estimado && "⚠️ Rebanho pelo valor de hoje: não há foto do 💰 Inventário do rebanho até o fim deste mês.",
    !c.capital && !c.terraValor && !c.depreciacao && "Cadastre as instalações, as máquinas e a terra no 🏗️ Inventário de recursos.",
    doMes.taxa_padrao == null && "Sem taxa padrão para este mês: o CT padrão não é calculado.",
  ].filter(Boolean);
  return `
    <p class="login-texto"><b>Custo operacional total e custo total</b> (só os centros que entram no custo do leite; Particular e safras ficam fora).</p>
    <table class="tabela-dre">
      <tr><td></td><td class="num">R$</td><td class="num">R$/L</td></tr>
      ${linha("COE", d.coe, "total", d.porLitro.coe)}
      ${linha("(−) Depreciação", c.depreciacao, "sub", porL(c.depreciacao))}
      ${linha("(−) Mão de obra da família", c.maoObra, "sub", porL(c.maoObra))}
      ${linha("COT", c.cot, "total", c.porLitro.cot)}
      ${linha("Margem líquida", c.margemLiquida, "total", c.porLitro.margemLiquida)}
      ${blocoCt(c.padrao, "CT (taxa padrão)")}
      ${c.fazenda ? blocoCt(c.fazenda, "CT (taxa da fazenda)") : ""}
    </table>
    <p class="login-texto">Capital no fim do mês: bens e rebanho R$ ${valorBr(c.capital)} · terra R$ ${valorBr(c.terraValor)}. O resultado do mês acima é o de caixa; o lucro aqui desconta também o que não sai do caixa.</p>
    ${avisos.map((a) => `<p class="login-texto">${escapar(a)}</p>`).join("")}
    ${textoTaxas(copia)}`;
}

function textoTaxas(copia) {
  const padrao = (copia.taxas_padrao || [])[0];
  const propria = (copia.taxas_fazenda || [])[0];
  return `<p class="login-texto">Taxa padrão: ${padrao ? `<b>${pct(padrao.taxa_aa)}% ao ano</b> desde ${dataBr(padrao.vale_desde)} (${escapar(padrao.fonte)})` : "não definida"}
    · taxa da fazenda: ${propria && propria.taxa_aa != null ? `<b>${pct(propria.taxa_aa)}% ao ano</b> desde ${dataBr(propria.vale_desde)}` : "usa só a padrão"}.</p>
    <div class="revisar-linha">
      ${copia.pode ? `<button type="button" class="link" data-taxa="fazenda">✏️ Taxa da fazenda</button>` : ""}
      ${copia.admin ? `<button type="button" class="link" data-taxa="padrao">✏️ Taxa padrão (todas as fazendas)</button>` : ""}
    </div>`;
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroTaxa") : $("okTaxa");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroTaxa").hidden = true;
}

export function ligarTaxas(ajudantes) {
  h = ajudantes;
  const f = $("formTaxa");
  $("gerencialDre").addEventListener("click", (ev) => {
    const qual = ev.target.dataset?.taxa;
    if (!qual) return;
    f.hidden = false;
    f.dataset.qual = qual;
    f.elements.vale_desde.value = qual === "padrao" ? `${hoje().slice(0, 4)}-01-01` : `${hoje().slice(0, 7)}-01`;
    f.elements.taxa.value = "";
    f.elements.texto.value = "";
    $("tituloTaxa").textContent = qual === "padrao" ? "Taxa padrão (média do ano do Tesouro IPCA+, juro real)" : "Taxa própria da fazenda";
    $("taxaTextoNome").textContent = qual === "padrao" ? "Fonte" : "Observação (opcional)";
    $("taxaAjuda").textContent = qual === "padrao"
      ? "Vale para TODAS as fazendas a partir da data. Na mesma data, corrige."
      : "Vazio = a fazenda volta a usar só a padrão a partir da data. Os meses antes da data não mudam.";
    $("erroTaxa").hidden = true;
    $("okTaxa").hidden = true;
    f.elements.taxa.focus();
  });
  $("btnTaxaCancelar").addEventListener("click", () => { f.hidden = true; });
  f.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = f.elements;
    const qual = f.dataset.qual;
    const t = e.taxa.value.trim();
    const taxa = t === "" ? null : Number(t.replace(",", "."));
    if (!e.vale_desde.value) return mensagem("Informe a partir de quando vale.", true);
    if (taxa != null && (Number.isNaN(taxa) || taxa < 0 || taxa > 30)) return mensagem("A taxa vai de 0 a 30 (% ao ano), ex.: 7,5.", true);
    if (qual === "padrao" && taxa == null) return mensagem("Informe a taxa padrão.", true);
    if (qual === "padrao" && e.texto.value.trim().length < 3) return mensagem("Escreva a fonte (ex.: Tesouro IPCA+, média de 2027).", true);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para mudar a taxa.", true);
    try {
      if (qual === "padrao") {
        await chamar("definir_taxa_padrao", { p_vale_desde: e.vale_desde.value, p_taxa: taxa, p_fonte: e.texto.value.trim() });
      } else {
        await chamar("definir_taxa_fazenda", { p_fazenda_id: h.fazenda(), p_vale_desde: e.vale_desde.value, p_taxa: taxa, p_observacao: e.texto.value.trim() });
      }
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    f.hidden = true;
    mensagem("✅ Taxa gravada.");
    await h.depoisDeMudar();
  }));
}
