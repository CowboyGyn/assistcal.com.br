// Mudança de endereço: o pacote do link leva os dados da calculadora e o endereço novo grava.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codificar, decodificar, montarPacote, lerPacote, gravarPacote, PREFIXO_LINK, CHAVE_LEVOU } from "../js/migrar.js";

// armazenamento de mentira, igual ao localStorage
function armazem(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    tudo: () => Object.fromEntries(m),
  };
}

test("codificar e decodificar com acento e emoji", () => {
  const t = 'Fazenda São João 🐄 {"a":"ç"}';
  const c = codificar(t);
  assert.match(c, /^[A-Za-z0-9_-]+$/); // só letras que podem ir no link
  assert.equal(decodificar(c), t);
});

test("o pacote leva só as chaves do app, sem a marca de 'já levou'", () => {
  const a = armazem({
    "ateg-cal:sessao": '{"nome":"José","celular":"5562999999999"}',
    "ateg-cal:silagem": '{"t":"10"}',
    "assist-cal:tema": "dark",
    [CHAVE_LEVOU]: "2026-12-23",
    "outro-site:x": "1",
  });
  const p = montarPacote(a);
  assert.ok(p.startsWith(PREFIXO_LINK));
  assert.deepEqual(lerPacote(p), {
    "ateg-cal:sessao": '{"nome":"José","celular":"5562999999999"}',
    "ateg-cal:silagem": '{"t":"10"}',
    "assist-cal:tema": "dark",
  });
});

test("sem espaço, o login vai e o maior fica de fora", () => {
  const a = armazem({ "ateg-cal:formulacao-alimentos": "x".repeat(50000), "ateg-cal:sessao": "s", "ateg-cal:agio": "a" });
  const d = lerPacote(montarPacote(a));
  assert.equal(d["ateg-cal:sessao"], "s");
  assert.equal(d["ateg-cal:agio"], "a");
  assert.equal(d["ateg-cal:formulacao-alimentos"], undefined);
});

test("link estragado ou de fora não grava nada", () => {
  assert.equal(lerPacote(undefined), null);
  assert.equal(lerPacote("#/fazenda"), null);
  assert.equal(lerPacote(PREFIXO_LINK), null);
  assert.equal(lerPacote(PREFIXO_LINK + "!!!"), null);
  assert.equal(lerPacote(PREFIXO_LINK + codificar('{"v":2,"dados":{}}')), null);
  assert.equal(lerPacote(PREFIXO_LINK + codificar("[1,2]")), null);
  // chave de fora e valor que não é texto são ignorados
  const d = lerPacote(PREFIXO_LINK + codificar(JSON.stringify({ v: 1, dados: { "minha-fazenda:x": "1", "ateg-cal:a": 5, "ateg-cal:b": "ok" } })));
  assert.deepEqual(d, { "ateg-cal:b": "ok" });
});

test("o endereço novo não apaga o que já tem", () => {
  const novo = armazem({ "ateg-cal:sessao": "nova" });
  const n = gravarPacote(novo, { "ateg-cal:sessao": "velha", "ateg-cal:silagem": "s" });
  assert.equal(n, 1);
  assert.deepEqual(novo.tudo(), { "ateg-cal:sessao": "nova", "ateg-cal:silagem": "s" });
});
