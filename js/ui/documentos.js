// Minha Fazenda: 📎 Enviar documento (script 88), igual à foto/PDF do WhatsApp.
// A pessoa tira a foto ou escolhe o arquivo (vale sem internet: fica na fila do aparelho).
// Ao subir, o servidor do PC lê com a IA e grava PENDENTE (nota → despesa, demonstrativo → receita,
// extrato → extrato a conciliar). A lista mostra o que aconteceu com cada um.
import { $, escapar } from "./comum.js";
import { lancar } from "../fazenda/sincronizar.js";
import { lerFila } from "../fazenda/local.js";
import { sessao } from "../fazenda/api.js";
import { baixarDocumentos } from "../fazenda/carga.js";
import {
  tipoDoArquivo, conferirArquivo, precisaConverter, extensaoDe, tamanhoReduzido, tamanhoBr, tituloDocumento,
  QUALIDADE_JPG, nomeDoDocumento,
} from "../fazenda/documento.js";

const ESPIAR_S = 20;              // enquanto algum está na fila da IA, olha de novo a cada 20 s
let opcoes = null;                // { fazenda(), depoisDeLancar() }
let escolhidos = [];              // [{ blob, tipo, nome, tamanho, previa }]
let copia = null;                 // { valor: [...], em }
let espiando = null;

const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function erroDoc(texto) {
  $("erroDoc").textContent = texto;
  $("erroDoc").hidden = !texto;
}

// Foto → JPG com no máximo 2000 px no lado maior (a IA não lê HEIC; foto menor sobe mais rápido).
async function fotoParaJpg(arquivo) {
  let imagem;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    imagem = await new Promise((ok, falhou) => {
      const img = new Image();
      const url = URL.createObjectURL(arquivo);
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); falhou(new Error("foto")); };
      img.src = url;
    }).catch(() => null);
  }
  if (!imagem) {
    throw new Error("Não consegui abrir esta foto (formato HEIC do iPhone?). Use 📷 Tirar foto ou mande a foto em JPG.");
  }
  const { largura, altura } = tamanhoReduzido(imagem.width, imagem.height);
  const tela = document.createElement("canvas");
  tela.width = largura;
  tela.height = altura;
  const pincel = tela.getContext("2d");
  pincel.fillStyle = "#fff";                     // PNG transparente vira fundo branco
  pincel.fillRect(0, 0, largura, altura);
  pincel.drawImage(imagem, 0, 0, largura, altura);
  const blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", QUALIDADE_JPG));
  if (!blob) throw new Error("Não consegui preparar a foto. Tente de novo.");
  return blob;
}

async function preparar(arquivos, daCamera = false) {
  erroDoc("");
  for (const arquivo of arquivos) {
    const problema = conferirArquivo(arquivo);
    if (problema) {
      erroDoc(`${arquivo.name || "Arquivo"}: ${problema}`);
      continue;
    }
    const tipoOriginal = tipoDoArquivo(arquivo);
    try {
      const blob = precisaConverter(tipoOriginal) ? await fotoParaJpg(arquivo) : arquivo;
      const tipo = precisaConverter(tipoOriginal) ? "image/jpeg" : tipoOriginal;
      escolhidos.push({
        blob, tipo, tamanho: blob.size,
        nome: nomeDoDocumento(arquivo.name, tipo, daCamera),
        previa: tipo.startsWith("image/") ? URL.createObjectURL(blob) : null,
      });
    } catch (falha) {
      erroDoc(falha.message);
    }
  }
  desenharEscolhidos();
}

function limpar() {
  escolhidos.forEach((e) => e.previa && URL.revokeObjectURL(e.previa));
  escolhidos = [];
  $("docLegenda").value = "";
  desenharEscolhidos();
}

function desenharEscolhidos() {
  $("docPrevia").hidden = !escolhidos.length;
  $("docEscolhidos").innerHTML = escolhidos.map((e, i) => `<div class="doc-escolhido">
      ${e.previa ? `<img src="${e.previa}" alt="">` : `<span class="doc-pdf">📄</span>`}
      <span>${escapar(e.nome)}<br><small>${tamanhoBr(e.tamanho)}</small></span>
      <button type="button" class="link" data-doc-tirar="${i}" aria-label="Tirar ${escapar(e.nome)}">✕</button>
    </div>`).join("");
  $("btnDocEnviar").textContent = escolhidos.length > 1 ? `📤 Enviar os ${escolhidos.length}` : "📤 Enviar";
}

async function enviar() {
  const fazenda = opcoes.fazenda();
  if (!escolhidos.length || fazenda == null) return;
  const botao = $("btnDocEnviar");
  botao.disabled = true;
  try {
    const legenda = $("docLegenda").value.trim();
    for (const e of escolhidos) {
      await lancar(fazenda, "documento",
        { tipo: e.tipo, extensao: extensaoDe(e.tipo), nome_arquivo: e.nome, legenda: legenda || null, tamanho: e.tamanho },
        `📎 ${e.nome} (${tamanhoBr(e.tamanho)})`, { arquivo: e.blob });
    }
    limpar();
    await desenharDocumentos(copia);
    await opcoes.depoisDeLancar(); // sobe agora, se houver internet
  } catch (falha) {
    erroDoc(falha.message);
  } finally {
    botao.disabled = false;
  }
}

// Lista: os que esperam internet (fila do aparelho) + os do banco (na fila da IA, gravados, recusados).
export async function desenharDocumentos(c) {
  copia = c || null;
  const fazenda = opcoes?.fazenda();
  const eu = sessao()?.usuario.id;
  const fila = (await lerFila().catch(() => []))
    .filter((i) => i.usuario === eu && i.fazenda === fazenda && i.operacao === "documento" && i.situacao === "pendente");
  const lista = copia?.valor || [];
  const linhas = [
    ...fila.map((i) => `<div class="animal"><strong>⏳ ${escapar(i.resumo)}</strong>
      <span class="animal-cat">${quando(i.criada_em)}: esperando internet para subir</span></div>`),
    ...lista.map((d) => {
      const fim = ["recusado", "erro"].includes(d.situacao)
        ? (d.resposta || "").trim().split("\n").filter(Boolean).pop() || "" : "";
      const leu = d.resposta && d.situacao !== "erro"
        ? `<details><summary>Ver o que a IA leu</summary><p class="voz-linha">${escapar(d.resposta)}</p></details>` : "";
      return `<div class="animal"><strong>${escapar(tituloDocumento(d))}</strong>
        <span class="animal-cat">${quando(d.enviado_em)}${d.nome_arquivo ? ` · ${escapar(d.nome_arquivo)}` : ""}</span>
        ${d.legenda ? `<p class="login-texto">📝 ${escapar(d.legenda)}</p>` : ""}
        ${fim ? `<p class="animal-alerta">${escapar(fim)}</p>` : ""}${leu}</div>`;
    }),
  ];
  const antiga = copia?.em && lista.length ? `<p class="login-texto">Situação de ${quando(copia.em)}.</p>` : "";
  $("docLista").innerHTML = linhas.length ? antiga + linhas.join("") : "";
  espiar(lista);
}

// Enquanto algum documento está na fila da IA, busca a situação de novo (só esta lista, sem sincronizar tudo).
function espiar(lista) {
  const esperando = lista.some((d) => ["esperando", "lendo"].includes(d.situacao));
  if (!esperando) {
    clearTimeout(espiando);
    espiando = null;
    return;
  }
  if (espiando) return;
  espiando = setTimeout(async () => {
    espiando = null;
    const fazenda = opcoes?.fazenda();
    if (fazenda == null || !navigator.onLine || $("fazendaDocumento").hidden) return;
    try {
      const docs = await baixarDocumentos(fazenda);
      if (opcoes.fazenda() === fazenda) await desenharDocumentos({ valor: docs, em: new Date().toISOString() });
    } catch {
      espiar(lista); // sem internet agora: tenta depois
    }
  }, ESPIAR_S * 1000);
}

export function ligarDocumentos(o) {
  opcoes = o;
  $("btnDocFoto").addEventListener("click", () => $("docCamera").click());
  $("btnDocArquivo").addEventListener("click", () => $("docArquivo").click());
  for (const id of ["docCamera", "docArquivo"]) {
    $(id).addEventListener("change", async (e) => {
      const arquivos = [...e.target.files];
      e.target.value = ""; // deixa escolher o mesmo arquivo de novo
      await preparar(arquivos, id === "docCamera");
    });
  }
  $("docEscolhidos").addEventListener("click", (e) => {
    const i = e.target.dataset.docTirar;
    if (i == null) return;
    const [tirado] = escolhidos.splice(Number(i), 1);
    if (tirado?.previa) URL.revokeObjectURL(tirado.previa);
    desenharEscolhidos();
  });
  $("btnDocEnviar").addEventListener("click", enviar);
  $("btnDocCancelar").addEventListener("click", () => { limpar(); erroDoc(""); });
}

export function esconderDocumentos() {
  limpar();
  clearTimeout(espiando);
  espiando = null;
  $("docLista").innerHTML = "";
}
