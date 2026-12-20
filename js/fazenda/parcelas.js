// Minha Fazenda: monta as parcelas de uma despesa (igual ao pedir_parcelas do terminal).
// Valor dividido em partes iguais; o centavo que sobra vai na ÚLTIMA. Datas de mês em mês
// a partir do 1º vencimento (31/01 → 28/02 → 31/03: conta sempre a partir da 1ª data).

// "2027-01-31" + 1 mês = "2027-02-28" (dia que não existe vira o último do mês)
export function somarMeses(iso, meses) {
  const [a, m, d] = iso.split("-").map(Number);
  const total = m - 1 + meses;
  const ano = a + Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

// total em reais (número), qtd ≥ 1, primeiro = "aaaa-mm-dd" → [{vencimento, valor}]
export function montarParcelas(total, qtd, primeiro) {
  const centavos = Math.round(Number(total) * 100);
  const parte = Math.round(centavos / qtd);
  return Array.from({ length: qtd }, (_, i) => ({
    vencimento: somarMeses(primeiro, i),
    valor: (i === qtd - 1 ? centavos - parte * (qtd - 1) : parte) / 100,
  }));
}
