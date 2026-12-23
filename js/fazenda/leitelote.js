// Planilha do leite (etapa H2): confere o que foi digitado e monta um lançamento por ordenha
// (o banco grava cada um "tudo ou nada"). As mesmas regras do banco (script 42), conferidas antes
// para quase nada voltar recusado: litros de 0 a 80, ordenha já lançada não se lança de novo e
// não se mistura "total do dia" com ordenhas na mesma vaca e no mesmo dia.

export const LIMITE_LITROS = 80;
export const AVISO_ORDENHA = 40;

// "total" = uma coluna (total do dia, ordenha vazia); "2" e "3" = uma coluna por ordenha
export function colunasDoModo(modo) {
  if (modo === "2") return [1, 2];
  if (modo === "3") return [1, 2, 3];
  return [null];
}

// "12", "12,5", "12.5" → número; vazio → null; outra coisa → NaN
export function lerLitros(texto) {
  const t = String(texto ?? "").trim().replace(",", ".");
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

// o que a vaca já tem no dia (cópia do aparelho + fila): {o1, o2, o3, total}
const jaTem = (dia, coluna) => (coluna == null ? dia?.total != null : dia?.[`o${coluna}`] != null);
const temOrdenha = (dia) => dia != null && [dia.o1, dia.o2, dia.o3].some((v) => v != null);

// valores: Map "vaca|coluna" → texto digitado (coluna "t" = total)
// existentes: Map vaca_id → {o1, o2, o3, total}
export function montarLotes({ modo, vacas, valores, existentes }) {
  const colunas = colunasDoModo(modo);
  const lotes = new Map(colunas.map((c) => [c, []]));
  const erros = [];
  const avisos = [];
  for (const vaca of vacas) {
    const dia = existentes.get(vaca.id);
    for (const coluna of colunas) {
      const texto = valores.get(`${vaca.id}|${coluna ?? "t"}`);
      const litros = lerLitros(texto);
      if (litros === null || jaTem(dia, coluna)) continue;
      const onde = { vaca_id: vaca.id, coluna };
      if (Number.isNaN(litros) || litros < 0 || litros > LIMITE_LITROS) {
        erros.push({ ...onde, msg: `${vaca.nome}: litros de 0 a ${LIMITE_LITROS}` });
      } else if (coluna == null && temOrdenha(dia)) {
        erros.push({ ...onde, msg: `${vaca.nome}: já tem ordenha neste dia (não se mistura com o total)` });
      } else if (coluna != null && dia?.total != null) {
        erros.push({ ...onde, msg: `${vaca.nome}: já tem o total do dia (não se mistura com ordenha)` });
      } else {
        lotes.get(coluna).push({ vaca_id: vaca.id, litros });
        if (coluna != null && litros > AVISO_ORDENHA) avisos.push(`${vaca.nome}: ${String(litros).replace(".", ",")} L numa ordenha (confira)`);
      }
    }
  }
  return {
    lotes: colunas.filter((c) => lotes.get(c).length).map((c) => ({ ordenha: c, pesagens: lotes.get(c) })),
    erros,
    avisos,
  };
}

// média do total diário nos 30 dias antes da data (para comparar na tela)
export function media30(leite, vacaId, data) {
  const fim = new Date(`${data}T12:00:00`);
  const inicio = new Date(fim.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const dias = leite.filter((x) => x.a === vacaId && x.d < data && x.d >= inicio && x.t > 0);
  if (!dias.length) return null;
  return dias.reduce((s, x) => s + x.t, 0) / dias.length;
}
