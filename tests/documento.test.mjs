import { test } from "node:test";
import assert from "node:assert/strict";
import { tipoDoArquivo, conferirArquivo, tamanhoReduzido, extensaoDe, tituloDocumento, tamanhoBr, nomeDoDocumento } from "../js/fazenda/documento.js";

test("tipo pelo type ou pela extensão", () => {
  assert.equal(tipoDoArquivo({ type: "image/jpg", name: "a.jpg" }), "image/jpeg");
  assert.equal(tipoDoArquivo({ type: "", name: "Nota.PDF" }), "application/pdf");
  assert.equal(tipoDoArquivo({ type: "", name: "IMG_1.HEIC" }), "image/heic");
  assert.equal(tipoDoArquivo({ type: "", name: "planilha.xlsx" }), "");
});

test("conferir o arquivo", () => {
  assert.equal(conferirArquivo({ type: "image/jpeg", size: 5000 }), null);
  assert.equal(conferirArquivo({ type: "application/pdf", size: 1000 }), null);
  assert.match(conferirArquivo({ type: "video/mp4", size: 1000 }), /FOTO ou PDF/);
  assert.match(conferirArquivo({ type: "application/pdf", size: 25 * 1024 * 1024 }), /25,0 MB/);
  assert.match(conferirArquivo({ type: "image/png", size: 0 }), /vazio/);
  assert.match(conferirArquivo(null), /Escolha/);
  // foto grande passa: ela é reduzida antes de subir
  assert.equal(conferirArquivo({ type: "image/heic", size: 30 * 1024 * 1024 }), null);
});

test("reduzir a foto sem distorcer", () => {
  assert.deepEqual(tamanhoReduzido(4000, 3000), { largura: 2000, altura: 1500 });
  assert.deepEqual(tamanhoReduzido(3000, 4000), { largura: 1500, altura: 2000 });
  assert.deepEqual(tamanhoReduzido(1200, 900), { largura: 1200, altura: 900 });
});

test("extensão e tamanho", () => {
  assert.equal(extensaoDe("image/jpeg"), "jpg");
  assert.equal(extensaoDe("application/pdf"), "pdf");
  assert.equal(tamanhoBr(500), "1 KB");
  assert.equal(tamanhoBr(350 * 1024), "350 KB");
  assert.equal(tamanhoBr(2.5 * 1024 * 1024), "2,5 MB");
});

test("título da situação", () => {
  assert.equal(tituloDocumento({ situacao: "lancado", tipo_documento: "nota_fiscal", despesa_id: 74, despesa: { status: "pendente" } }),
    "✅ Gravado: nota fiscal → despesa nº 74 (pendente)");
  // o banco não deixou ver a despesa (funcionário e despesa rejeitada): sem situação, nunca "pendente" inventado
  assert.equal(tituloDocumento({ situacao: "lancado", tipo_documento: "nota_fiscal", despesa_id: 72, despesa: null }),
    "✅ Gravado: nota fiscal → despesa nº 72");
  assert.equal(tituloDocumento({ situacao: "lancado", tipo_documento: "demonstrativo_leite", receita_id: 9, receita: { status: "pendente" } }),
    "✅ Gravado: demonstrativo do leite → receita nº 9 (pendente)");
  assert.equal(tituloDocumento({ situacao: "lancado", tipo_documento: "nota_fiscal", despesa_id: 72, despesa: { status: "rejeitada" } }),
    "✅ Gravado: nota fiscal → despesa nº 72 (rejeitada)");
  assert.equal(tituloDocumento({ situacao: "lancado", tipo_documento: "extrato_bancario", extrato_id: 3 }),
    "✅ Gravado: extrato → extrato nº 3");
  assert.equal(tituloDocumento({ situacao: "recusado", tipo_documento: "outro" }), "❌ Não gravei: não reconheci o documento");
  assert.equal(tituloDocumento({ situacao: "esperando", aviso: "503" }), "🕐 A IA está ocupada: tento de novo sozinho");
  assert.equal(tituloDocumento({ situacao: "esperando" }), "🕐 Na fila da IA");
  assert.equal(tituloDocumento({ situacao: "lendo" }), "🔎 A IA está lendo");
});

test("nome da foto da câmera vira 'Foto dd/mm hh:mm'", () => {
  const agora = new Date(2026, 11, 24, 11, 58);
  assert.equal(nomeDoDocumento("1735139887123.jpg", "image/jpeg", false, agora), "Foto 24/12 11:58.jpg");
  assert.equal(nomeDoDocumento("IMG_20261224_115800.jpg", "image/jpeg", true, agora), "Foto 24/12 11:58.jpg");
  assert.equal(nomeDoDocumento("image.jpg", "image/jpeg", false, agora), "Foto 24/12 11:58.jpg");
  assert.equal(nomeDoDocumento("", "application/pdf", false, agora), "Documento 24/12 11:58.pdf");
  assert.equal(nomeDoDocumento("nota do posto.pdf", "application/pdf", false, agora), "nota do posto.pdf");
  assert.equal(nomeDoDocumento("Extrato Sicoob 12-2026.pdf", "application/pdf", false, agora), "Extrato Sicoob 12-2026.pdf");
});
