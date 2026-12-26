// Minha Fazenda: contas do INVENTÁRIO DE RECURSOS (script 105), iguais às do banco (view
// inventario_bens), para a prévia do formulário e os totais da tela. Cozinha pura (sem tela).
//   'novo'  = valor de um item novo + ano da compra + vida útil total (deprecia desde 1º/jan do ano);
//   'atual' = valor de hoje + quantos anos ainda dura (deprecia desde a data da avaliação);
//   depreciação linear por ano = (valor − valor residual) ÷ vida; terra não deprecia.
import { somarMeses } from "./parcelas.js";

export const GRUPOS = {
  instalacao: "🏠 Instalações e benfeitorias",
  maquina: "🚜 Máquinas",
  equipamento: "⚙️ Equipamentos",
  implemento: "🔧 Implementos",
  terra: "🌎 Terra",
};
export const ORDEM_GRUPOS = ["instalacao", "maquina", "equipamento", "implemento", "terra"];

const centavos = (v) => Math.round(v * 100) / 100;
const dias = (de, ate) => (Date.parse(ate) - Date.parse(de)) / 86400000;

// b = {grupo, metodo, ano, valor_novo, vida_util_anos, valor_atual, vida_restante_anos,
//      avaliado_em, residual_pct, situacao}; hoje = "aaaa-mm-dd"
// → {inicio, fim, residual, anual, valorHoje, mensal, totalmente}
export function contaBem(b, hoje) {
  if (b.grupo === "terra") {
    return { inicio: null, fim: null, residual: 0, anual: 0, valorHoje: Number(b.valor_atual) || 0, mensal: 0, totalmente: false };
  }
  const novo = b.metodo === "novo";
  const inicio = novo ? `${b.ano}-01-01` : b.avaliado_em;
  const base = Number(novo ? b.valor_novo : b.valor_atual);
  const vida = Number(novo ? b.vida_util_anos : b.vida_restante_anos);
  if (!inicio || !(base > 0) || !(vida > 0)) return null;
  const residual = centavos(base * (Number(b.residual_pct) || 0) / 100);
  const anual = centavos((base - residual) / vida);
  const fim = somarMeses(inicio, Math.round(vida * 12));
  const anos = Math.min(vida, Math.max(0, dias(inicio, hoje) / 365.25));
  const valorHoje = Math.max(residual, base - anual * anos);
  const ativo = (b.situacao ?? "ativo") === "ativo";
  const mensal = ativo && hoje >= inicio && hoje < fim ? centavos(anual / 12) : 0;
  return { inicio, fim, residual, anual, valorHoje, mensal, totalmente: hoje >= fim };
}

// soma dos percentuais do rateio (com 2 casas, para não errar 33,33 + 33,33 + 33,34)
export const somaRateio = (rateio) => centavos((rateio || []).reduce((s, r) => s + (Number(r.pct) || 0), 0));

// totais dos itens ATIVOS por grupo e no geral: {grupos: {grupo: {itens, valor, mensal}}, total}
export function resumoBens(bens) {
  const grupos = {};
  const total = { itens: 0, valor: 0, mensal: 0 };
  for (const b of bens || []) {
    if (b.situacao !== "ativo") continue;
    const g = (grupos[b.grupo] ??= { itens: 0, valor: 0, mensal: 0 });
    for (const alvo of [g, total]) {
      alvo.itens += 1;
      alvo.valor = centavos(alvo.valor + Number(b.valor_hoje || 0));
      alvo.mensal = centavos(alvo.mensal + Number(b.mensal_hoje || 0));
    }
  }
  return { grupos, total };
}
