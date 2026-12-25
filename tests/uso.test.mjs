import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDoUso, linksContato } from "../js/fazenda/uso.js";

const contato = { whatsapp: "55 62 99117-6151", email: "x@y.com" };

test("sem situação ou assinatura longe = sem aviso", () => {
  assert.equal(avisoDoUso(null), null);
  assert.equal(avisoDoUso({ pode_lancar: true, situacao: "assinatura", ate: "2027-12-31", dias: 371, contato }), null);
});

test("teste grátis mostra a data e os dias", () => {
  const a = avisoDoUso({ pode_lancar: true, situacao: "teste", ate: "2027-02-22", dias: 59, contato });
  assert.equal(a.nivel, "teste");
  assert.match(a.texto, /22\/02\/2027 \(faltam 59 dias\)/);
  assert.match(avisoDoUso({ pode_lancar: true, situacao: "teste", ate: "2027-02-22", dias: 1 }).texto, /falta 1 dia/);
  assert.match(avisoDoUso({ pode_lancar: true, situacao: "teste", ate: "2027-02-22", dias: 0 }).texto, /termina hoje/);
});

test("assinatura nos últimos 15 dias avisa", () => {
  const a = avisoDoUso({ pode_lancar: true, situacao: "assinatura", ate: "2027-01-05", dias: 10 });
  assert.equal(a.nivel, "vence");
  assert.match(a.texto, /05\/01\/2027 \(faltam 10 dias\)/);
  assert.match(avisoDoUso({ pode_lancar: true, situacao: "tecnico", ate: "2027-01-05", dias: 3 }).texto, /de técnico/);
});

test("bloqueada usa o texto do banco", () => {
  const a = avisoDoUso({ pode_lancar: false, situacao: "bloqueada", texto: "🔒 venceu" });
  assert.deepEqual(a, { nivel: "bloqueada", texto: "🔒 venceu" });
  assert.equal(avisoDoUso({ pode_lancar: false }).nivel, "bloqueada");
});

test("links do contato", () => {
  assert.deepEqual(linksContato(contato), { whatsapp: "https://wa.me/5562991176151", email: "mailto:x@y.com" });
  assert.equal(linksContato({ whatsapp: "(62) 99117-6151" }).whatsapp, "https://wa.me/5562991176151");
  assert.deepEqual(linksContato(null), { whatsapp: null, email: null });
});
