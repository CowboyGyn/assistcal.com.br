// Gráficos simples em SVG, sem biblioteca (H6: telas de análise). Uma série por gráfico.
// Regras: linha de 2px, colunas de no máximo 24px com a ponta arredondada, grade fina e discreta,
// textos na cor de texto (nunca na cor da série), dica (tooltip) ao passar o mouse, ao tocar e
// pelo teclado (setas), e cada gráfico tem uma tabela com os mesmos números (quem chama monta).
// Cor da série: var(--serie-1) no CSS (conferida nos dois temas).

const NS = "http://www.w3.org/2000/svg";
const ALTURA = 230;
const M = { esq: 48, dir: 16, cima: 14, baixo: 30 };

function svgEl(tag, attrs, pai) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  pai?.appendChild(e);
  return e;
}

// marcas "redondas" do eixo Y; o zero sempre aparece (min < 0 = valores negativos, ex.: resultado)
function marcasY(max, inteiro = false, min = 0) {
  const fundo = Math.min(0, min);
  const topo = max > 0 ? max : fundo < 0 ? 0 : 1;
  const bruto = (topo - fundo) / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  let passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  if (inteiro) passo = Math.max(1, Math.round(passo)); // contagem: 0, 1, 2... (nunca 0,25)
  const fim = Math.ceil(topo / passo) * passo;
  const ini = Math.floor(fundo / passo) * passo;
  const marcas = [];
  for (let v = ini; v <= fim + passo / 1000; v += passo) marcas.push(Number(v.toFixed(6)) || 0);
  return marcas;
}

// moldura comum: área, grade do Y com os números, nome do eixo X, dica
function moldura(caixa, { maxY, minY = 0, fmtY, nomeX, rotulo, inteiro, baixo = M.baixo }) {
  caixa.replaceChildren();
  const largura = Math.max(280, caixa.clientWidth || 600);
  const embrulho = document.createElement("div");
  embrulho.className = "graf";
  const svg = svgEl("svg", { viewBox: `0 0 ${largura} ${ALTURA}`, width: "100%", height: ALTURA, role: "img", "aria-label": rotulo, tabindex: "0" });
  embrulho.appendChild(svg);
  const dica = document.createElement("div");
  dica.className = "graf-dica";
  dica.hidden = true;
  embrulho.appendChild(dica);
  caixa.appendChild(embrulho);

  const marcas = marcasY(maxY, inteiro, minY);
  const topo = marcas.at(-1), fundo = marcas[0];
  const area = { x0: M.esq, x1: largura - M.dir, y0: ALTURA - baixo, y1: M.cima };
  const y = (v) => area.y0 - ((v - fundo) / (topo - fundo)) * (area.y0 - area.y1);
  for (const v of marcas) {
    svgEl("line", { x1: area.x0, x2: area.x1, y1: y(v), y2: y(v), class: v === 0 && fundo < 0 ? "graf-zero" : "graf-grade" }, svg);
    const t = svgEl("text", { x: area.x0 - 6, y: y(v) + 4, "text-anchor": "end", class: "graf-texto" }, svg);
    t.textContent = fmtY(v);
  }
  if (nomeX) {
    const t = svgEl("text", { x: area.x1, y: ALTURA - 4, "text-anchor": "end", class: "graf-texto" }, svg);
    t.textContent = nomeX;
  }
  return { svg, dica, area, y, largura, embrulho };
}

// dica: o número em destaque e o resto embaixo (textContent: o texto vem dos dados)
function mostrarDica(m, px, py, linhas) {
  m.dica.replaceChildren();
  linhas.forEach((l, i) => {
    const p = document.createElement(i === 0 ? "strong" : "span");
    p.textContent = l;
    m.dica.appendChild(p);
  });
  m.dica.hidden = false;
  const escala = m.embrulho.clientWidth / m.largura || 1;
  const larg = m.dica.offsetWidth;
  const x = Math.min(Math.max(0, px * escala - larg / 2), m.embrulho.clientWidth - larg);
  m.dica.style.left = `${x}px`;
  m.dica.style.top = `${Math.max(0, py * escala - m.dica.offsetHeight - 12)}px`;
}

function pontoDoMouse(m, e) {
  const r = m.svg.getBoundingClientRect();
  return (e.clientX - r.left) * (m.largura / r.width);
}

// teclado: ← → passam de um ponto para o outro (mesma dica do mouse); Enter escolhe (filtro)
// clique: escolhe o item que a dica está mostrando (aoClicar recebe o ponto)
function ligarTeclado(m, n, mostrar, itens, aoClicar) {
  let i = n - 1;
  const mostrarE = (j) => {
    i = j;
    m.atual = j;
    mostrar(j);
  };
  m.svg.addEventListener("focus", () => mostrarE(i));
  m.svg.addEventListener("blur", () => (m.dica.hidden = true));
  m.svg.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && aoClicar) {
      e.preventDefault();
      aoClicar(itens[i]);
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    mostrarE(Math.min(n - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1))));
  });
  if (aoClicar) {
    m.svg.classList.add("clicavel");
    m.svg.addEventListener("click", () => {
      if (m.atual != null) aoClicar(itens[m.atual]);
    });
  }
  return mostrarE;
}

// algum item com destaque: os outros ficam apagados
const temDestaque = (pontos) => pontos.some((p) => p.destaque);

const tempo = (iso) => Date.parse(`${iso}T12:00:00Z`);
const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// marcas do eixo X de datas: até 6, sem encostar
function marcasX(m, pontos, x, sempreNoMeio = false) {
  const n = Math.min(6, pontos.length);
  const usados = new Set();
  for (let k = 0; k < n; k++) {
    const i = n === 1 ? 0 : Math.round((k * (pontos.length - 1)) / (n - 1));
    if (usados.has(i)) continue;
    usados.add(i);
    const t = svgEl("text", { x: x(pontos[i].x), y: m.area.y0 + 16, "text-anchor": sempreNoMeio ? "middle" : k === 0 ? "start" : k === n - 1 ? "end" : "middle", class: "graf-texto" }, m.svg);
    t.textContent = diaMes(pontos[i].x);
  }
}

// Linha no tempo. pontos = [{x: "AAAA-MM-DD", y, dica: [linhas]}]
export function graficoLinha(caixa, { pontos, fmtY, rotulo, aoClicar }) {
  if (!pontos.length) return vazio(caixa);
  const m = moldura(caixa, { maxY: Math.max(...pontos.map((p) => p.y)), fmtY, rotulo });
  const t0 = tempo(pontos[0].x), t1 = tempo(pontos.at(-1).x);
  const x = (iso) => (t1 === t0 ? (m.area.x0 + m.area.x1) / 2 : m.area.x0 + ((tempo(iso) - t0) / (t1 - t0)) * (m.area.x1 - m.area.x0));
  marcasX(m, pontos, x);
  const caminho = pontos.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${m.y(p.y).toFixed(1)}`).join("");
  if (pontos.length > 1) {
    svgEl("path", { d: `${caminho}L${x(pontos.at(-1).x).toFixed(1)},${m.area.y0}L${x(pontos[0].x).toFixed(1)},${m.area.y0}Z`, class: "graf-area" }, m.svg);
    svgEl("path", { d: caminho, class: "graf-linha" }, m.svg);
  }
  const ult = pontos.at(-1);
  svgEl("circle", { cx: x(ult.x), cy: m.y(ult.y), r: 4, class: "graf-ponto" }, m.svg);
  // ponto escolhido (filtro): anel grande
  for (const p of pontos.filter((q) => q.destaque)) svgEl("circle", { cx: x(p.x), cy: m.y(p.y), r: 7, class: "graf-escolhido" }, m.svg);
  const rot = svgEl("text", { x: Math.min(x(ult.x), m.area.x1) - 6, y: m.y(ult.y) - 10, "text-anchor": "end", class: "graf-valor" }, m.svg);
  rot.textContent = fmtY(ult.y);

  // mira: linha vertical que acha a data mais perto do mouse
  const mira = svgEl("line", { y1: m.area.y1, y2: m.area.y0, class: "graf-mira", visibility: "hidden" }, m.svg);
  const marca = svgEl("circle", { r: 4, class: "graf-ponto", visibility: "hidden" }, m.svg);
  let mostrar = (i) => {
    const p = pontos[i];
    for (const [el, at] of [[mira, { x1: x(p.x), x2: x(p.x) }], [marca, { cx: x(p.x), cy: m.y(p.y) }]]) {
      for (const [k, v] of Object.entries(at)) el.setAttribute(k, v);
      el.setAttribute("visibility", "visible");
    }
    mostrarDica(m, x(p.x), m.y(p.y), p.dica);
  };
  const esconder = () => {
    mira.setAttribute("visibility", "hidden");
    marca.setAttribute("visibility", "hidden");
    m.dica.hidden = true;
  };
  m.svg.addEventListener("pointermove", (e) => {
    const px = pontoDoMouse(m, e);
    let melhor = 0;
    pontos.forEach((p, i) => {
      if (Math.abs(x(p.x) - px) < Math.abs(x(pontos[melhor].x) - px)) melhor = i;
    });
    mostrar(melhor);
  });
  m.svg.addEventListener("pointerleave", esconder);
  mostrar = ligarTeclado(m, pontos.length, mostrar, pontos, aoClicar);
}

// Colunas (uma por item, na ordem). pontos = [{rotulo, y, dica: [linhas]}]; datas no rótulo = "AAAA-MM-DD"
export function graficoColunas(caixa, { pontos, fmtY, rotulo, datas = false, aoClicar, inteiro = false, topoMinimo = 0 }) {
  if (!pontos.length || pontos.every((p) => p.y == null)) return vazio(caixa); // nenhum valor: não desenha eixo vazio
  const duasLinhas = !datas && pontos.some((p) => String(p.rotulo).includes("\n"));
  const m = moldura(caixa, { maxY: Math.max(topoMinimo, ...pontos.map((p) => p.y || 0)), minY: Math.min(0, ...pontos.map((p) => p.y || 0)),
    fmtY, rotulo, inteiro, baixo: duasLinhas ? 44 : M.baixo });
  const faixa = (m.area.x1 - m.area.x0) / pontos.length;
  const larg = Math.min(24, faixa * 0.6);
  const meio = (i) => m.area.x0 + faixa * (i + 0.5);
  if (datas) marcasX(m, pontos.map((p) => ({ x: p.rotulo })), (iso) => meio(pontos.findIndex((p) => p.rotulo === iso)), true);
  else {
    // rótulo a cada `pulo` colunas quando não cabem todos (celular); o último sempre aparece.
    // "\n" no rótulo = duas linhas (nomes compridos); a largura vem da linha mais comprida
    const maiorLinha = Math.max(...pontos.flatMap((p) => String(p.rotulo).split("\n").map((l) => l.length)));
    const pulo = Math.max(1, Math.ceil(Math.max(44, maiorLinha * 5.6 + 4) / faixa));
    pontos.forEach((p, i) => {
      if ((pontos.length - 1 - i) % pulo) return; // conta do fim: o último (mês atual) sempre aparece
      const t = svgEl("text", { x: meio(i), y: m.area.y0 + 16, "text-anchor": "middle", class: "graf-texto" }, m.svg);
      String(p.rotulo).split("\n").forEach((linha, k) => {
        const ts = svgEl("tspan", { x: meio(i), dy: k ? 14 : 0 }, t);
        ts.textContent = linha;
      });
    });
  }
  const colunas = pontos.map((p, i) => {
    if (p.y == null) return null;
    const x0 = meio(i) - larg / 2, ponta = m.y(p.y), base = m.y(0);
    const s = p.y < 0 ? -1 : 1; // negativa: desce do zero
    const r = Math.min(4, Math.abs(base - ponta) / 2, larg / 2);
    // ponta arredondada (em cima, ou embaixo se negativa), base reta no zero
    return svgEl("path", {
      d: `M${x0},${base}V${ponta + s * r}Q${x0},${ponta} ${x0 + r},${ponta}H${x0 + larg - r}Q${x0 + larg},${ponta} ${x0 + larg},${ponta + s * r}V${base}Z`,
      class: `graf-coluna${temDestaque(pontos) && !p.destaque ? " apagada" : ""}`,
    }, m.svg);
  });
  // valor na ponta só quando são poucas colunas (senão fica só na dica e na tabela)
  if (pontos.length <= 8)
    pontos.forEach((p, i) => {
      if (p.y == null) return;
      const t = svgEl("text", { x: meio(i), y: p.y < 0 ? m.y(p.y) + 14 : m.y(p.y) - 6, "text-anchor": "middle", class: "graf-valor" }, m.svg);
      t.textContent = fmtY(p.y);
    });
  let mostrar = (i) => {
    colunas.forEach((c, j) => c?.classList.toggle("ativa", i === j));
    const p = pontos[i];
    mostrarDica(m, meio(i), p.y == null ? m.area.y0 : m.y(p.y), p.dica);
  };
  // a faixa inteira (mais larga que a coluna) é o alvo do mouse
  m.svg.addEventListener("pointermove", (e) => {
    const i = Math.floor((pontoDoMouse(m, e) - m.area.x0) / faixa);
    if (i >= 0 && i < pontos.length) mostrar(i);
  });
  m.svg.addEventListener("pointerleave", () => {
    colunas.forEach((c) => c?.classList.remove("ativa"));
    m.dica.hidden = true;
  });
  mostrar = ligarTeclado(m, pontos.length, mostrar, pontos, aoClicar);
}

// Pontos (x, y numéricos). pontos = [{x, y, dica: [linhas], fora}] (fora = ponto fora do padrão: outra cor)
// linhaY = {y, texto} ou linhasY = [...]: linhas tracejadas de referência na altura (ex.: a meta), com o nome na ponta
// linhasX = [{x, texto}]: linhas tracejadas de referência em pé (ex.: idade ideal), com o nome embaixo
export function graficoPontos(caixa, { pontos, fmtY, fmtX, nomeX, rotulo, maxX, aoClicar, topoMinimo = 0, linhaY = null, linhasY = [], linhasX = [] }) {
  if (!pontos.length) return vazio(caixa);
  const refY = [...(linhaY ? [linhaY] : []), ...linhasY];
  const m = moldura(caixa, { maxY: Math.max(topoMinimo, ...refY.map((l) => l.y), ...pontos.map((p) => p.y)), fmtY, nomeX, rotulo });
  for (const l of refY) {
    svgEl("line", { x1: m.area.x0, x2: m.area.x1, y1: m.y(l.y), y2: m.y(l.y), class: "graf-meta" }, m.svg);
    const t = svgEl("text", { x: m.area.x1, y: m.y(l.y) - 5, "text-anchor": "end", class: "graf-texto" }, m.svg);
    t.textContent = l.texto;
  }
  const marcas = marcasY(Math.max(maxX ?? Math.max(...pontos.map((p) => p.x)), ...linhasX.map((l) => l.x)));
  const topoX = marcas.at(-1);
  const x = (v) => m.area.x0 + (v / topoX) * (m.area.x1 - m.area.x0);
  for (const l of linhasX) {
    svgEl("line", { x1: x(l.x), x2: x(l.x), y1: m.area.y1, y2: m.area.y0, class: "graf-meta" }, m.svg);
    const t = svgEl("text", { x: x(l.x) - 4, y: m.area.y0 - 6, "text-anchor": "end", class: "graf-texto" }, m.svg);
    t.textContent = l.texto;
  }
  for (const v of marcas) {
    if (v === topoX) continue; // o último número dá lugar ao nome do eixo
    const t = svgEl("text", { x: x(v), y: m.area.y0 + 16, "text-anchor": v === 0 ? "start" : "middle", class: "graf-texto" }, m.svg);
    t.textContent = fmtX(v);
  }
  const ordem = [...pontos].sort((a, b) => a.x - b.x);
  const apagar = temDestaque(ordem);
  const bolas = ordem.map((p) => svgEl("circle", { cx: x(p.x), cy: m.y(p.y), r: p.destaque ? 7 : 5, class: `graf-ponto${p.fora ? " fora" : ""}${apagar && !p.destaque ? " apagada" : ""}` }, m.svg));
  let mostrar = (i) => {
    bolas.forEach((b, j) => b.classList.toggle("ativa", i === j));
    mostrarDica(m, x(ordem[i].x), m.y(ordem[i].y), ordem[i].dica);
  };
  // alvo do mouse: o ponto mais perto (até 24px), não só o desenho do ponto
  m.svg.addEventListener("pointermove", (e) => {
    const r = m.svg.getBoundingClientRect();
    const px = pontoDoMouse(m, e), py = (e.clientY - r.top) * (m.largura / r.width);
    let melhor = -1, dist = 24 * 24;
    ordem.forEach((p, i) => {
      const d = (x(p.x) - px) ** 2 + (m.y(p.y) - py) ** 2;
      if (d < dist) [melhor, dist] = [i, d];
    });
    if (melhor >= 0) mostrar(melhor);
    else {
      bolas.forEach((b) => b.classList.remove("ativa"));
      m.dica.hidden = true;
      m.atual = null; // clique longe de todo ponto não escolhe nada
    }
  });
  m.svg.addEventListener("pointerleave", () => (m.dica.hidden = true));
  mostrar = ligarTeclado(m, ordem.length, mostrar, ordem, aoClicar);
}

function vazio(caixa) {
  caixa.replaceChildren();
  const p = document.createElement("p");
  p.className = "animal-cat";
  p.textContent = "Sem dados neste período.";
  caixa.appendChild(p);
}
