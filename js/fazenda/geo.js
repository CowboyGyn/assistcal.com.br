// Minha Fazenda: contas de mapa (etapa F4, pastos). Sem biblioteca, funciona sem internet.
// Pontos = [lat, lon] em graus. Para áreas de fazenda (até alguns km) a projeção plana em volta
// do centro tem erro desprezível; é a MESMA conta do banco (area_contorno_ha, script 65).

const R = 6371008.8; // raio médio da Terra (m)
const rad = (g) => (g * Math.PI) / 180;

// distância em metros entre dois pontos [lat, lon]
export function distanciaM(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// área em hectares do contorno (null com menos de 3 pontos)
export function areaHa(pontos) {
  if (!Array.isArray(pontos) || pontos.length < 3) return null;
  const lat0 = pontos.reduce((s, p) => s + p[0], 0) / pontos.length;
  const xy = pontos.map((p) => [R * rad(p[1]) * Math.cos(rad(lat0)), R * rad(p[0])]);
  let soma = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    soma += x1 * y2 - x2 * y1;
  }
  return Math.round((Math.abs(soma) / 2 / 10000) * 10000) / 10000;
}

// Transforma vários contornos em coordenadas de tela (SVG) dentro de largura x altura, com margem.
// Devolve { contornos: [[[x, y], ...], ...], escalaM } (escalaM = metros por unidade da tela).
export function projetar(contornos, largura, altura, margem = 10) {
  const todos = contornos.flat();
  if (!todos.length) return { contornos: contornos.map(() => []), escalaM: 1 };
  const lat0 = todos.reduce((s, p) => s + p[0], 0) / todos.length;
  const plano = (p) => [R * rad(p[1]) * Math.cos(rad(lat0)), -R * rad(p[0])]; // y para baixo = norte em cima
  const pts = todos.map(plano);
  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  const maxY = Math.max(...pts.map((p) => p[1]));
  const escalaM = Math.max((maxX - minX) / (largura - 2 * margem), (maxY - minY) / (altura - 2 * margem), 0.01);
  // centraliza o desenho
  const dx = (largura - (maxX - minX) / escalaM) / 2;
  const dy = (altura - (maxY - minY) / escalaM) / 2;
  const tela = (p) => {
    const [x, y] = plano(p);
    return [Math.round(((x - minX) / escalaM + dx) * 10) / 10, Math.round(((y - minY) / escalaM + dy) * 10) / 10];
  };
  return { contornos: contornos.map((c) => c.map(tela)), escalaM };
}

// centro (média dos pontos) de um contorno já na tela, para o nome
export function centro(pontosTela) {
  const n = pontosTela.length || 1;
  return [pontosTela.reduce((s, p) => s + p[0], 0) / n, pontosTela.reduce((s, p) => s + p[1], 0) / n];
}
