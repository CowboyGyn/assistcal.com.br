import test from "node:test";
import assert from "node:assert/strict";
import { areaHa, distanciaM, projetar, centro } from "../js/fazenda/geo.js";

const QUADRADO = [[-16.68, -49.26], [-16.68, -49.25906], [-16.6809, -49.25906], [-16.6809, -49.26]];

test("areaHa: quadrado de ~100 m = 1,002 ha (igual ao banco, script 65)", () => {
  assert.equal(areaHa(QUADRADO), 1.002);
});

test("areaHa: menos de 3 pontos = null; sentido do desenho não importa", () => {
  assert.equal(areaHa(QUADRADO.slice(0, 2)), null);
  assert.equal(areaHa([...QUADRADO].reverse()), 1.002);
});

test("distanciaM: 0,0009° de latitude ≈ 100 m", () => {
  const d = distanciaM([-16.68, -49.26], [-16.6809, -49.26]);
  assert.ok(Math.abs(d - 100.08) < 0.5, d);
});

test("projetar: cabe na tela, norte em cima", () => {
  const { contornos } = projetar([QUADRADO], 300, 200, 10);
  for (const [x, y] of contornos[0]) {
    assert.ok(x >= 0 && x <= 300 && y >= 0 && y <= 200, `${x},${y}`);
  }
  // o 1º ponto (mais ao norte) fica acima do 3º (mais ao sul)
  assert.ok(contornos[0][0][1] < contornos[0][2][1]);
  const [cx, cy] = centro(contornos[0]);
  assert.ok(Math.abs(cx - 150) < 1 && Math.abs(cy - 100) < 1);
});
