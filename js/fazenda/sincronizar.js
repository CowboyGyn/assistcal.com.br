// Minha Fazenda: sincronização = 1) sobe a fila (um por um, pelo executar_app do script 49)
// e 2) baixa tudo de novo (carga.js). O código único de cada item garante que um reenvio
// (resposta perdida no meio do caminho) não grava em dobro.
//
// Resultado de cada item:
//   ✅ gravado (ou já estava gravado: "repetida") → sai da fila;
//   ❌ o banco recusou (regra, repetido, sem permissão) → fica na fila como "recusada", com o motivo,
//      até a pessoa descartar;
//   📴 sem internet ou acesso vencido → para tudo e tenta de novo depois (o item continua pendente).
import { chamar, sessao, subirArquivo } from "./api.js";
import { enfileirar, lerFila, tirarDaFila, guardar, ler } from "./local.js";
import { baixarTudo } from "./carga.js";
import { localDoLancamento } from "./gps.js";

let rodando = null; // uma sincronização de cada vez

// Recado de voz (F3, script 63): sobe o áudio para a pasta da pessoa e põe na fila da IA.
async function enviarRecado(item) {
  const tipo = (item.dados.tipo || "audio/webm").split(";")[0].trim(); // "audio/webm;codecs=opus" -> "audio/webm"
  const caminho = `${item.usuario}/${item.codigo}.${tipo.split("/")[1] || "webm"}`;
  await subirArquivo("recados", caminho, item.audio, tipo);
  return chamar("enviar_recado_app", {
    p_codigo: item.codigo,
    p_fazenda_id: item.fazenda,
    p_caminho: caminho,
    p_tipo: tipo,
    p_duracao_s: item.dados.duracao_s ?? null,
    p_gravado_em: item.criada_em,
  });
}

// Recado ESCRITO (script 89): só o texto, sem arquivo; vai para a mesma fila da IA do recado de voz.
function enviarTexto(item) {
  return chamar("enviar_texto_app", {
    p_codigo: item.codigo,
    p_fazenda_id: item.fazenda,
    p_texto: item.dados.texto,
    p_escrito_em: item.criada_em,
  });
}

// Documento (script 88): sobe a foto/PDF para a pasta da pessoa e põe na fila da IA.
async function enviarDocumento(item) {
  const tipo = item.dados.tipo;
  const caminho = `${item.usuario}/${item.codigo}.${item.dados.extensao}`;
  await subirArquivo("documentos", caminho, item.arquivo, tipo);
  return chamar("enviar_documento_app", {
    p_codigo: item.codigo,
    p_fazenda_id: item.fazenda,
    p_caminho: caminho,
    p_tipo: tipo,
    p_nome_arquivo: item.dados.nome_arquivo ?? null,
    p_legenda: item.dados.legenda ?? null,
    p_tirado_em: item.criada_em,
  });
}

// Novo lançamento: entra na fila (vale mesmo sem internet).
// local = onde a pessoa estava (script 60); vazio se ela desligou ou negou o GPS. O local da
// fazenda já vem nos dados (operação fazenda_local) e não precisa de outro.
// extra: campos a mais no item (ex.: { audio: Blob } no recado de voz, { arquivo: Blob } no documento).
// Fazenda só para consulta (script 99: fim do teste grátis ou assinatura vencida): texto 🔒 por fazenda.
// O banco trava de novo (gatilho _trava_bloqueio); aqui é para avisar NA HORA, sem esperar subir.
const bloqueios = new Map();
export function definirBloqueio(fazenda, texto) {
  if (texto) bloqueios.set(fazenda, texto);
  else bloqueios.delete(fazenda);
}

export async function lancar(fazenda, operacao, dados, resumo, extra = {}) {
  const s = sessao();
  if (!s) throw new Error("Entre com o seu login.");
  const descartar = operacao === "recado_decidir" && dados?.decisao === "descartado";
  if (bloqueios.has(fazenda) && !descartar) throw new Error(bloqueios.get(fazenda));
  const local = operacao === "fazenda_local" ? null : await localDoLancamento();
  const item = {
    codigo: crypto.randomUUID(),
    usuario: s.usuario.id,
    fazenda,
    operacao,
    dados,
    resumo,
    local,
    criada_em: new Date().toISOString(),
    situacao: "pendente",
    erro: null,
    ...extra,
  };
  await enfileirar(item);
  return item;
}

export async function descartar(codigo) {
  await tirarDaFila(codigo);
}

// Sobe a fila, busca as novidades dos outros e baixa a fazenda.
// Devolve { enviados, recusados, parou, errosDownload, novidades }.
export function sincronizar(fazenda) {
  if (!rodando) {
    rodando = executar(fazenda).finally(() => {
      rodando = null;
    });
  }
  return rodando;
}

async function executar(fazenda) {
  const s = sessao();
  const resultado = { enviados: [], recusados: [], parou: null, errosDownload: [], novidades: [] };
  if (!s) {
    resultado.parou = "sessao";
    return resultado;
  }
  // só os itens desta pessoa: se outra entrar no mesmo aparelho, não sobe nada no nome dela
  const pendentes = (await lerFila()).filter((i) => i.situacao === "pendente" && i.usuario === s.usuario.id);
  for (const item of pendentes) {
    try {
      const r = item.operacao === "recado_voz" ? await enviarRecado(item)
        : item.operacao === "documento" ? await enviarDocumento(item)
        : item.operacao === "recado_texto" ? await enviarTexto(item) : await chamar("executar_app", {
        p_codigo: item.codigo,
        p_fazenda_id: item.fazenda,
        p_operacao: item.operacao,
        p_dados: item.dados,
        p_criada_em: item.criada_em,
        p_local: item.local ?? null, // itens antigos da fila não têm
      });
      await tirarDaFila(item.codigo);
      resultado.enviados.push({ item, resposta: r });
    } catch (erro) {
      if (erro.semInternet || erro.sessaoVencida) {
        resultado.parou = erro.semInternet ? "internet" : "sessao";
        return resultado; // tenta de novo depois; nada é perdido
      }
      await enfileirar({ ...item, situacao: "recusada", erro: erro.message });
      resultado.recusados.push({ item, erro: erro.message });
    }
  }
  if (fazenda) {
    try {
      resultado.novidades = await buscarNovidades(fazenda);
    } catch (erro) {
      if (erro.semInternet) {
        resultado.parou = "internet";
        return resultado;
      }
      resultado.errosDownload.push(erro);
    }
    try {
      resultado.errosDownload.push(...(await baixarTudo(fazenda)));
    } catch (erro) {
      resultado.errosDownload = [erro];
    }
    if (resultado.errosDownload.some((e) => e?.semInternet)) resultado.parou = "internet";
  }
  return resultado;
}

// O que OS OUTROS lançaram desde a última sincronização (script 50: novidades_app).
// "ultima_sync" = hora da novidade mais nova já vista (hora do BANCO: não depende do relógio do celular).
// Na 1ª vez neste aparelho só marca o ponto de partida (não mostra o passado).
// As novidades ficam guardadas em "novidades" até a pessoa tocar em "Já vi".
async function buscarNovidades(fazenda) {
  const marca = await ler(fazenda, "ultima_sync");
  if (!marca) {
    await guardar(fazenda, "ultima_sync", new Date().toISOString());
    return [];
  }
  const lista = (await chamar("novidades_app", { p_fazenda_id: fazenda, p_desde: marca.valor })) || [];
  if (lista.length) {
    const guardadas = (await ler(fazenda, "novidades"))?.valor || [];
    await guardar(fazenda, "novidades", [...guardadas, ...lista].slice(-200));
    await guardar(fazenda, "ultima_sync", lista[lista.length - 1].quando);
  }
  return lista;
}

export async function jaViNovidades(fazenda) {
  await guardar(fazenda, "novidades", []);
}
