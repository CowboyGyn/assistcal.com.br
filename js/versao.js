// Versão do app em 3 números: PRINCIPAL.MÉDIO.PEQUENO (ex.: 1.2.3), desde 26/12/2026.
//   pequeno = correção ou ajuste visual; médio = função nova; principal = mudança grande.
// As versões antigas eram um número só (até 57): contam como 0.57.0, para a 1.0.0 ganhar delas.

// "1.2.3" → [1, 2, 3]; "57" → [0, 57, 0]; o que não é versão → null
export function lerVersao(texto) {
  const t = String(texto ?? "").trim();
  let m = t.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  m = t.match(/^(\d+)$/);
  if (m) return [0, Number(m[1]), 0];
  return null;
}

// negativo: a < b; zero: iguais; positivo: a > b (número por número, não como texto: 1.0.10 > 1.0.9)
export function compararVersoes(a, b) {
  const x = lerVersao(a) ?? [0, 0, 0];
  const y = lerVersao(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// Das cópias guardadas (ex.: "assist-cal-v57", "assist-cal-v1.0.0"), a versão mais nova deste prefixo.
export function maiorVersao(nomes, prefixo) {
  const versoes = nomes
    .filter((k) => k.startsWith(`${prefixo}-v`))
    .map((k) => k.slice(`${prefixo}-v`.length))
    .filter((v) => lerVersao(v));
  if (!versoes.length) return "";
  return versoes.reduce((maior, v) => (compararVersoes(v, maior) > 0 ? v : maior));
}
