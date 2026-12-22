// Botão do tema (js/tema.js): a ordem das trocas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { proximoTema } from "../js/tema.js";

test("automático → claro → escuro → automático; valor estranho volta ao automático", () => {
  assert.equal(proximoTema("auto"), "claro");
  assert.equal(proximoTema("claro"), "escuro");
  assert.equal(proximoTema("escuro"), "auto");
  assert.equal(proximoTema("qualquer"), "auto");
});
