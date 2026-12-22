// Minha Fazenda: leitura de valor em reais digitado pela pessoa (sem tela: testado no Node).
// "9.000" / "9000" / "9.000,50" -> 9000 / 9000.5 ; "" -> null ; inválido -> NaN
export function lerDinheiro(texto) {
  let t = String(texto ?? "").replace(/R\$|\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
