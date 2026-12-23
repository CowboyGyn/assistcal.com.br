// Análise da reprodução (H6): contas puras a partir da cópia do aparelho. Eventos do histórico
// (script 55): {a, d, t, x}, com t = cobertura, diagnostico, parto, aborto...; o texto x diz o tipo
// da cobertura ("❤️ IATF · ...") e o resultado do DG ("🔎 DG POSITIVO" / "🔎 DG negativo").
import { diasEntre, somarDias } from "./leiteanalise.js";

export const FEMEAS_REPRODUCAO = ["novilha_apta", "novilha_prenhe", "vaca_lactacao", "vaca_seca"];
export const SITUACOES = [
  ["prenhe", "Prenhes"],
  ["aguardando", "Cobertas, sem DG"],
  ["vazia", "Vazias"],
];
export const TIPOS = ["IA", "IATF", "Monta natural", "TE/FIV"];

export function tipoDaCobertura(x) {
  const t = (x || "").replace(/^❤️\s*/, "");
  if (t.startsWith("IATF")) return "IATF";
  if (t.startsWith("IA")) return "IA";
  if (t.startsWith("Monta")) return "Monta natural";
  return "TE/FIV";
}

const resultadoDoDg = (x) => (/POSITIVO/.test(x || "") ? "positivo" : "negativo");

// Cada cobertura com o resultado: o 1º DG depois dela (antes da próxima cobertura ou parto da vaca);
// sem DG, um parto de 240 a 300 dias depois confirma; outra cobertura 18 dias ou mais depois = repetiu o cio
// (negativa). Sem nada = null (ainda sem resultado). De novo em menos de 18 dias = mesmo cio (mesmo resultado).
export function coberturasComResultado(eventos) {
  const porVaca = new Map();
  for (const e of eventos) {
    if (!["cobertura", "diagnostico", "parto", "aborto"].includes(e.t)) continue;
    if (!porVaca.has(e.a)) porVaca.set(e.a, []);
    porVaca.get(e.a).push(e);
  }
  const lista = [];
  for (const [a, evs] of porVaca) {
    evs.sort((p, q) => p.d.localeCompare(q.d) || (p.t === "cobertura" ? -1 : 1));
    evs.forEach((e, i) => {
      if (e.t !== "cobertura") return;
      let resultado = null;
      for (const f of evs.slice(i + 1)) {
        if (f.t === "cobertura") {
          if (diasEntre(e.d, f.d) < 18) continue; // mesmo cio: fica com o resultado da seguinte
          resultado = "negativo";
          break;
        }
        if (f.t === "diagnostico") {
          resultado = resultadoDoDg(f.x);
          break;
        }
        if (f.t === "parto" || f.t === "aborto") {
          const dias = diasEntre(e.d, f.d);
          if (dias >= 240 && dias <= 300) resultado = "positivo";
          break;
        }
      }
      lista.push({ a, d: e.d, mes: e.d.slice(0, 7), tipo: tipoDaCobertura(e.x), resultado });
    });
  }
  return lista.sort((p, q) => p.d.localeCompare(q.d));
}

// taxa = positivas ÷ coberturas COM resultado (as sem DG ainda não entram)
function taxa(lista) {
  const com = lista.filter((c) => c.resultado);
  const pos = com.filter((c) => c.resultado === "positivo").length;
  return { coberturas: lista.length, comResultado: com.length, positivas: pos, taxa: com.length ? Math.round((pos / com.length) * 1000) / 10 : null };
}

// os últimos `n` meses (AAAA-MM), do mais antigo ao atual
export function ultimosMeses(hoje, n) {
  const [ano, mes] = hoje.split("-").map(Number);
  return Array.from({ length: n }, (_, k) => {
    const d = new Date(Date.UTC(ano, mes - 1 - (n - 1 - k), 1));
    return d.toISOString().slice(0, 7);
  });
}

export function porMes(coberturas, meses) {
  return meses.map((mes) => ({ mes, ...taxa(coberturas.filter((c) => c.mes === mes)) }));
}

export function porTipo(coberturas) {
  return TIPOS.map((tipo) => ({ tipo, ...taxa(coberturas.filter((c) => c.tipo === tipo)) }));
}

// Situação de cada fêmea em idade de reprodução, hoje: prenhe, coberta sem DG ou vazia,
// com o DEL (vacas) e quantas coberturas desde o último parto/aborto
export function situacaoFemeas(animais, eventos, hoje) {
  const coberturas = coberturasComResultado(eventos);
  return animais
    .filter((a) => FEMEAS_REPRODUCAO.includes(a.categoria))
    .map((a) => {
      const meus = eventos.filter((e) => e.a === a.animal_id);
      const ultParto = meus.filter((e) => e.t === "parto" || e.t === "aborto").reduce((m, e) => (!m || e.d > m ? e.d : m), null);
      const doCiclo = coberturas.filter((c) => c.a === a.animal_id && (!ultParto || c.d > ultParto));
      const ultima = doCiclo.at(-1) || null;
      const situacao = a.prenhe ? "prenhe" : ultima && !ultima.resultado ? "aguardando" : "vazia";
      const delHoje = a.categoria === "vaca_lactacao" && ultParto ? diasEntre(ultParto, hoje) : null;
      return { a: a.animal_id, categoria: a.categoria, situacao, del: delHoje, coberturas: doCiclo.length, ultima: ultima?.d || null, previsao: a.prenhe ? a.previsao_parto : null };
    });
}

// Partos previstos por mês, do mês atual em diante (`n` meses)
export function partosPorMes(animais, hoje, n = 10) {
  const [ano, mes] = hoje.split("-").map(Number);
  const meses = Array.from({ length: n }, (_, k) => new Date(Date.UTC(ano, mes - 1 + k, 1)).toISOString().slice(0, 7));
  return meses.map((m) => ({ mes: m, partos: animais.filter((a) => a.prenhe && a.previsao_parto?.slice(0, 7) === m).length }));
}

// Números do alto quando há filtro (calculados no aparelho com as fêmeas e coberturas escolhidas;
// sem filtro o cartão mostra os do painel do banco). Repetidora = vazia/aguardando com 3+ coberturas no ciclo.
export function numerosRepro(femeas, coberturas, hoje) {
  const conta = (s) => femeas.filter((f) => f.situacao === s).length;
  const ate30 = somarDias(hoje, 30);
  return {
    femeas: femeas.length,
    prenhes: conta("prenhe"),
    aguardando: conta("aguardando"),
    vazias: conta("vazia"),
    ...taxa(coberturas),
    partos30: femeas.filter((f) => f.previsao && f.previsao >= hoje && f.previsao <= ate30).length,
    repetidoras: femeas.filter((f) => f.situacao !== "prenhe" && f.coberturas >= 3).length,
  };
}

export { somarDias };
