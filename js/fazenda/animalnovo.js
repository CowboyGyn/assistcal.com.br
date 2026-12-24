// Minha Fazenda: cadastro de UM animal (script 87, operação animal_novo). Sem tela: testado no Node.
// montarAnimal confere os campos com as mesmas regras do banco (que confere tudo de novo) e
// monta o pacote que vai para a fila. Devolve { problema } ou { dados, resumo }.
import { lerDinheiro } from "./dinheiro.js";

export const RACAS = {
  holandes: "Holandês", jersey: "Jersey", gir_leiteiro: "Gir Leiteiro", girolando: "Girolando", guzera: "Guzerá",
  pardo_suico: "Pardo-Suíço", jersolando: "Jersolando", sindi: "Sindi", mestica: "Mestiça", outra: "Outra",
};
export const FRACOES = ["1/4", "3/8", "1/2", "5/8", "3/4", "7/8", "15/16", "PO", "desconhecido"];
export const ORIGENS = { nascido: "Nascido na fazenda", comprado: "Comprado", doado: "Recebido em doação", outro: "Outro" };
export const TIPOS_COBERTURA = { ia: "IA (inseminação)", iatf: "IATF", monta: "Monta natural", te: "TE / FIV (embrião)" };
export const DIAS_LACTACAO = 305; // vaca seca sem a data da secagem: último parto + 305 dias (ou hoje), aproximada
export const FAIXA_DESMAMA = [20, 400];
export const FAIXA_LIBERACAO = [100, 900];
export const DG_MINIMO = 20; // o banco recusa diagnóstico com menos de 20 dias da cobertura
export const PRENHE_MAXIMO = 300;

// datas em "aaaa-mm-dd" (sem fuso: conta em UTC)
export function somarDias(iso, dias) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
export function diasEntre(de, ate) {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000);
}
const dataBr = (iso) => iso.split("-").reverse().join("/");
const peso = (texto) => {
  const t = String(texto ?? "").trim().replace(",", ".");
  return t === "" ? null : Number(t);
};

// c = campos do formulário (texto, como a pessoa digitou); hoje = "aaaa-mm-dd"; touros = [{id, nome}]
export function montarAnimal(c, { hoje, touros = [] }) {
  const erro = (problema) => ({ problema });
  const brinco = (c.brinco || "").trim();
  const nome = (c.nome || "").trim();
  if (!brinco && !nome) return erro("Informe o brinco ou o nome do animal.");
  if (!["femea", "macho"].includes(c.sexo)) return erro("Escolha o sexo.");
  if (!c.nascimento) return erro("Informe a data de nascimento (se não sabe o dia, marque \"aproximada\").");
  if (c.nascimento > hoje) return erro("A data de nascimento não pode ser no futuro.");
  const femea = c.sexo === "femea";
  const origem = c.origem || "nascido";

  const dados = {
    brinco: brinco || null, nome: nome || null, sexo: c.sexo,
    data_nascimento: c.nascimento, nascimento_aproximado: !!c.nascAprox,
    raca: c.raca || null, fracao_holandes: c.fracao || null, origem,
    observacoes: (c.obs || "").trim() || null,
  };
  const partes = [];

  // entrada e compra
  if (origem === "comprado" || origem === "doado") {
    if (!c.entrada) return erro(`Informe a data em que o animal chegou (${origem === "comprado" ? "compra" : "doação"}).`);
  }
  if (c.entrada && origem !== "nascido") { // nascido aqui: a chegada é o nascimento (campo escondido)
    if (c.entrada > hoje) return erro("A data de chegada não pode ser no futuro.");
    if (c.entrada < c.nascimento) return erro("A data de chegada é antes do nascimento.");
    dados.data_entrada = c.entrada;
  }
  if (origem === "comprado") {
    const valor = lerDinheiro(c.valor);
    if (Number.isNaN(valor) || (valor !== null && valor <= 0)) return erro("Valor da compra: um número maior que zero (ex.: 8.500,00).");
    if (valor !== null) dados.valor_compra = Math.round(valor * 100) / 100;
    if (c.despesa) {
      if (valor === null) return erro("Para lançar a despesa, informe o valor da compra.");
      dados.despesa = { forma_pagamento: c.forma || null, fornecedor_nome: (c.fornecedor || "").trim() || null };
    }
  }

  // mãe e pai
  if (c.mae === "texto") {
    if ((c.maeTexto || "").trim()) dados.mae_texto = c.maeTexto.trim();
  } else if (c.mae) dados.mae_id = Number(c.mae);
  if (c.pai === "texto") {
    if ((c.paiTexto || "").trim()) dados.pai_texto = c.paiTexto.trim();
  } else if (c.pai) {
    const t = touros.find((x) => String(x.id) === String(c.pai));
    if (!t) return erro("Touro não encontrado: escolha de novo.");
    dados.pai_touro_id = t.id;
  }

  // fêmea que já pariu: situação de hoje
  const pariu = femea && !!c.pariu;
  if (pariu) {
    const partos = Number(c.partos);
    if (!Number.isInteger(partos) || partos < 1 || partos > 15) return erro("Número de partos: de 1 a 15.");
    if (!c.ultimoParto) return erro("Informe a data do último parto (se não sabe o dia, marque \"aproximada\").");
    if (c.ultimoParto > hoje) return erro("O último parto não pode ser no futuro.");
    if (c.ultimoParto <= c.nascimento) return erro("O último parto precisa ser depois do nascimento.");
    const si = { partos, ultimo_parto: c.ultimoParto, parto_aproximado: !!c.partoAprox };
    if (c.situacaoHoje === "seca") {
      if (c.secaEm) {
        if (c.secaEm > hoje) return erro("A data da secagem não pode ser no futuro.");
        if (c.secaEm <= c.ultimoParto) return erro("A secagem precisa ser depois do último parto.");
        si.seca_em = c.secaEm;
        si.seca_aproximada = false;
      } else {
        const estimada = [somarDias(c.ultimoParto, DIAS_LACTACAO), hoje].sort()[0];
        if (estimada <= c.ultimoParto) return erro("Parto hoje e já seca? Confira as datas.");
        si.seca_em = estimada;
        si.seca_aproximada = true;
      }
    } else if (c.situacaoHoje !== "lactacao") {
      return erro("Ela está em lactação ou seca hoje?");
    }
    dados.situacao_inicial = si;
    partes.push(`${partos} parto(s), ${c.situacaoHoje === "seca" ? "seca" : "em lactação"}`);
  }

  // recria
  if (c.desmama) {
    if (c.desmama > hoje) return erro("A desmama não pode ser no futuro.");
    if (c.desmama <= c.nascimento) return erro("A desmama precisa ser depois do nascimento.");
    const kg = peso(c.pesoDesmama);
    if (kg !== null && !(kg >= FAIXA_DESMAMA[0] && kg <= FAIXA_DESMAMA[1])) {
      return erro(`Peso à desmama: entre ${FAIXA_DESMAMA[0]} e ${FAIXA_DESMAMA[1]} kg.`);
    }
    dados.data_desmama = c.desmama;
    if (kg !== null) dados.peso_desmama = kg;
    partes.push("desmamada");
  }
  if (femea && c.liberacao && !pariu) {
    if (c.liberacao > hoje) return erro("A liberação não pode ser no futuro.");
    if (c.liberacao <= c.nascimento) return erro("A liberação precisa ser depois do nascimento.");
    const kg = peso(c.pesoLiberacao);
    if (kg !== null && !(kg >= FAIXA_LIBERACAO[0] && kg <= FAIXA_LIBERACAO[1])) {
      return erro(`Peso na liberação: entre ${FAIXA_LIBERACAO[0]} e ${FAIXA_LIBERACAO[1]} kg.`);
    }
    dados.data_liberacao = c.liberacao;
    if (kg !== null) dados.peso_liberacao = kg;
    partes.push("liberada para cobertura");
  }

  // prenhe: cobertura (data, ou quantos dias de prenhez hoje) + diagnóstico positivo hoje
  if (femea && c.prenhe) {
    let cobertura = c.cobertura || "";
    const dias = String(c.diasPrenhe ?? "").trim();
    if (!cobertura && dias) {
      const n = Number(dias);
      if (!Number.isInteger(n) || n < DG_MINIMO || n > PRENHE_MAXIMO) {
        return erro(`Prenhe de quantos dias: de ${DG_MINIMO} a ${PRENHE_MAXIMO}.`);
      }
      cobertura = somarDias(hoje, -n);
    }
    if (!cobertura) return erro("Prenhe: informe a data da cobertura ou de quantos dias ela está prenhe.");
    if (cobertura > hoje) return erro("A data da cobertura não pode ser no futuro.");
    if (cobertura <= c.nascimento) return erro("A cobertura precisa ser depois do nascimento.");
    if (pariu && cobertura <= c.ultimoParto) return erro("A cobertura precisa ser depois do último parto.");
    if (diasEntre(cobertura, hoje) < DG_MINIMO) {
      return erro(`Cobertura há menos de ${DG_MINIMO} dias: ainda não dá para confirmar a prenhez. Cadastre sem a prenhez e lance a cobertura no 📝 Lançar no rebanho.`);
    }
    if (diasEntre(cobertura, hoje) > PRENHE_MAXIMO) return erro(`Cobertura há mais de ${PRENHE_MAXIMO} dias: confira a data.`);
    if (!TIPOS_COBERTURA[c.tipoCobertura]) return erro("Prenhe: escolha o tipo da cobertura.");
    const pr = { data_cobertura: cobertura, tipo: c.tipoCobertura, data_dg: hoje };
    if (c.touroCobertura === "texto") {
      if ((c.touroCoberturaTexto || "").trim()) pr.touro_texto = c.touroCoberturaTexto.trim();
    } else if (c.touroCobertura) pr.touro_id = Number(c.touroCobertura);
    dados.prenhez = pr;
    partes.push(`🤰 prenhe (cobertura ${dataBr(cobertura)})`);
  }

  // elite (só quem vê o financeiro: a tela só mostra para ele)
  if (c.elite) {
    const v = lerDinheiro(c.valorElite);
    if (v === null || Number.isNaN(v) || v <= 0) return erro("Animal elite: informe o valor (ex.: 16.000,00).");
    dados.elite = true;
    dados.valor_elite = Math.round(v * 100) / 100;
    dados.motivo_elite = (c.motivoElite || "").trim() || null;
  }

  if (dados.despesa) partes.push(`💸 despesa de R$ ${dados.valor_compra.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (pendente)`);
  const quem = [...new Set([brinco, nome].filter(Boolean))].join(" - ");
  const resumo = `🐮 Novo animal: ${quem} (${femea ? "fêmea" : "macho"}, ${ORIGENS[origem].toLowerCase()})`
    + (partes.length ? `: ${partes.join(", ")}` : "");
  return { dados, resumo };
}
