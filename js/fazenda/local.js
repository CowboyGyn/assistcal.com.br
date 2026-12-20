// Minha Fazenda: o banco NO APARELHO (IndexedDB do navegador, sem biblioteca).
// Guarda cópias dos dados da fazenda para abrir sem internet.
// - "dados": uma cópia por fazenda e por assunto, com a hora em que foi baixada
//   (chave "2:rebanho" = rebanho da fazenda 2). Valor: { valor, em }.
// - "fila": o que foi lançado sem internet, esperando para subir (usado na etapa D).
const NOME_BANCO = "minha-fazenda";
const VERSAO_BANCO = 1; // aumentar só quando criar uma "gaveta" (object store) nova

let aberto = null; // o banco é aberto uma vez só

function abrir() {
  if (!aberto) {
    aberto = new Promise((ok, falha) => {
      const pedido = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
      pedido.onupgradeneeded = () => {
        const db = pedido.result;
        if (!db.objectStoreNames.contains("dados")) db.createObjectStore("dados");
        if (!db.objectStoreNames.contains("fila")) db.createObjectStore("fila", { keyPath: "codigo" });
      };
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => falha(pedido.error);
    });
  }
  return aberto;
}

// Faz uma operação numa gaveta e devolve o resultado (o IndexedDB avisa por eventos; aqui vira Promise).
async function operar(gaveta, modo, fazer) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const transacao = db.transaction(gaveta, modo);
    const pedido = fazer(transacao.objectStore(gaveta));
    transacao.oncomplete = () => ok(pedido?.result);
    transacao.onerror = () => falha(transacao.error);
    transacao.onabort = () => falha(transacao.error);
  });
}

const chave = (fazenda, assunto) => `${fazenda}:${assunto}`;

// guardar(2, "rebanho", {...}) → grava a cópia com a hora de agora
export function guardar(fazenda, assunto, valor) {
  return operar("dados", "readwrite", (g) => g.put({ valor, em: new Date().toISOString() }, chave(fazenda, assunto)));
}

// ler(2, "rebanho") → { valor, em } ou undefined (nunca baixou)
export function ler(fazenda, assunto) {
  return operar("dados", "readonly", (g) => g.get(chave(fazenda, assunto)));
}

// Ao sair do Minha Fazenda: apaga as cópias E a fila do aparelho (outra pessoa pode usar o mesmo celular).
export async function apagarTudo() {
  await operar("dados", "readwrite", (g) => g.clear());
  await operar("fila", "readwrite", (g) => g.clear());
}

// ---------- Fila: o que foi lançado no aparelho e ainda não subiu ----------
// Item: { codigo (uuid), usuario, fazenda, operacao, dados, resumo (texto para a tela),
//         criada_em, situacao: "pendente" | "recusada", erro (motivo do banco) }

export function enfileirar(item) {
  return operar("fila", "readwrite", (g) => g.put(item));
}

// A fila inteira, na ordem em que foi lançada.
export async function lerFila() {
  const itens = (await operar("fila", "readonly", (g) => g.getAll())) ?? [];
  return itens.sort((a, b) => a.criada_em.localeCompare(b.criada_em));
}

export function tirarDaFila(codigo) {
  return operar("fila", "readwrite", (g) => g.delete(codigo));
}
