// Minha Fazenda: foto ou PDF de documento (nota, demonstrativo do leite, extrato), script 88.
// Contas puras (sem tela): o que é aceito, que nome o arquivo ganha e como mostrar a situação.

export const MAX_MB = 20;                 // igual ao limite da pasta 'documentos' no Storage
export const LADO_MAXIMO = 2000;          // foto maior que isso é reduzida (a IA lê bem e sobe rápido)
export const QUALIDADE_JPG = 0.85;

const EXTENSAO = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

// Que tipo de arquivo é? Alguns celulares mandam o tipo vazio: olha a extensão do nome.
export function tipoDoArquivo(arquivo) {
  const tipo = (arquivo?.type || "").toLowerCase();
  if (tipo) return tipo === "image/jpg" ? "image/jpeg" : tipo;
  const ext = (arquivo?.name || "").toLowerCase().split(".").pop();
  return { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf",
           heic: "image/heic", heif: "image/heif" }[ext] || "";
}

// Problema com o arquivo (frase para a pessoa) ou null se dá para mandar.
export function conferirArquivo(arquivo) {
  if (!arquivo) return "Escolha uma foto ou um PDF.";
  const tipo = tipoDoArquivo(arquivo);
  if (!tipo.startsWith("image/") && tipo !== "application/pdf") {
    return "Eu leio FOTO ou PDF. Este arquivo não é nenhum dos dois.";
  }
  if (tipo === "application/pdf" && arquivo.size > MAX_MB * 1024 * 1024) {
    return `O PDF tem ${(arquivo.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB; o máximo é ${MAX_MB} MB.`;
  }
  if (!arquivo.size) return "O arquivo está vazio.";
  return null;
}

// Foto sempre vira JPG (a IA não lê HEIC, do iPhone); PDF vai como está.
export const precisaConverter = (tipo) => tipo.startsWith("image/");

export const extensaoDe = (tipo) => EXTENSAO[tipo] || "bin";

// Novo tamanho da foto: o lado maior fica no máximo em LADO_MAXIMO, sem distorcer.
export function tamanhoReduzido(largura, altura, maximo = LADO_MAXIMO) {
  const maior = Math.max(largura, altura);
  if (maior <= maximo) return { largura, altura };
  const fator = maximo / maior;
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}

export const tamanhoBr = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const NOME_TIPO = { nota_fiscal: "nota fiscal", demonstrativo_leite: "demonstrativo do leite", extrato_bancario: "extrato" };

// Título da linha do documento na lista (situação no banco, script 88).
export function tituloDocumento(d) {
  if (d.situacao === "lancado") {
    const numero = d.despesa_id ? `despesa nº ${d.despesa_id}` : d.receita_id ? `receita nº ${d.receita_id}`
      : d.extrato_id ? `extrato nº ${d.extrato_id}` : "";
    // situação de hoje da despesa/receita (o financeiro pode já ter aprovado ou rejeitado). Vazia = extrato,
    // ou o banco não deixa esta pessoa ver (ex.: funcionário não vê despesa rejeitada): não inventa "pendente".
    const status = d.despesa?.status || d.receita?.status || "";
    return `✅ Gravado: ${NOME_TIPO[d.tipo_documento] || "documento"}${numero ? ` → ${numero}` : ""}${status ? ` (${status})` : ""}`;
  }
  if (d.situacao === "recusado") return `❌ Não gravei: ${NOME_TIPO[d.tipo_documento] || "não reconheci o documento"}`;
  if (d.situacao === "erro") return "❌ Não deu certo";
  if (d.situacao === "lendo") return "🔎 A IA está lendo";
  return d.aviso ? "🕐 A IA está ocupada: tento de novo sozinho" : "🕐 Na fila da IA";
}

// Nome que o documento ganha na lista. Foto da câmera (ou nome que é só número, como
// "1735139887123.jpg", ou "image.jpg") vira "Foto 24/12 11:58.jpg" (PDF: "Documento ...").
// Nome de verdade ("nota posto.pdf") fica como está.
export function nomeDoDocumento(nomeOriginal, tipo, daCamera = false, agora = new Date()) {
  const base = String(nomeOriginal || "").replace(/\.[^.]*$/, "").trim();
  const semNome = !base || !/[a-zà-ú]/i.test(base) || /^(image|img|photo|foto|imagem)$/i.test(base);
  if (!daCamera && !semNome) return String(nomeOriginal).trim();
  const dois = (n) => String(n).padStart(2, "0");
  const quando = `${dois(agora.getDate())}/${dois(agora.getMonth() + 1)} ${dois(agora.getHours())}:${dois(agora.getMinutes())}`;
  return `${tipo === "application/pdf" ? "Documento" : "Foto"} ${quando}.${extensaoDe(tipo)}`;
}
