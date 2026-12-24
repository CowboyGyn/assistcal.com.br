// A mesma pessoa na calculadora e no Minha Fazenda (identidade.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveCelular, mesmoCelular, conferirIdentidade } from "../js/fazenda/identidade.js";

test("chaveCelular: com e sem 55, com e sem o 9, com máscara", () => {
  assert.equal(chaveCelular("62991176151"), "6291176151");
  assert.equal(chaveCelular("5562991176151"), "6291176151");
  assert.equal(chaveCelular("556291176151"), "6291176151");
  assert.equal(chaveCelular("(62) 9 9117-6151"), "6291176151");
  assert.equal(chaveCelular("6291176151"), "6291176151");
  assert.equal(chaveCelular(""), null);
  assert.equal(chaveCelular(null), null);
  assert.equal(chaveCelular("12345"), null);
});

test("mesmoCelular", () => {
  assert.ok(mesmoCelular("62991176151", "556291176151"));
  assert.ok(!mesmoCelular("62991176151", "5562991176152"));
  assert.ok(!mesmoCelular("", ""));
});

test("conferirIdentidade", () => {
  const calc = { nome: "Weder", celular: "62991176151" };
  assert.equal(conferirIdentidade(calc, { nome: "Weder", celular: "5562991176151" }), null);
  assert.equal(conferirIdentidade(null, { nome: "Weder", celular: "5562991176151" }).motivo, "sem_calculadora");
  assert.equal(conferirIdentidade(calc, { nome: "Weder" }), null); // perfil antigo: confere depois
  assert.equal(conferirIdentidade(calc, null), null); // ainda buscando o perfil
  assert.equal(conferirIdentidade(calc, { nome: "Robô", celular: null }).motivo, "sem_celular");
  const r = conferirIdentidade(calc, { nome: "Maria", celular: "5564999990000" });
  assert.equal(r.motivo, "outra_pessoa");
  assert.match(r.texto, /Weder.*Maria/);
});
