// Minha Fazenda: sincronização = 1) sobe a fila (um por um, pelo executar_app do script 49)
// e 2) baixa tudo de novo (carga.js). O código único de cada item garante que um reenvio
// (resposta perdida no meio do caminho) não grava em dobro.
//
// Resultado de cada item:
//   ✅ gravado (ou já estava gravado: "repetida") → sai da fila;
//   ❌ o banco recusou (regra, repetido, sem permissão) → fica na fila como "recusada", com o motivo,
//      até a pessoa descartar;
//   📴 sem internet ou acesso vencido → para tudo e tenta de novo depois (o item continua pendente).
import { chamar, sessao } from "./api.js";
import { enfileirar, lerFila, tirarDaFila } from "./local.js";
import { baixarTudo } from "./carga.js";

let rodando = null; // uma sincronização de cada vez

// Novo lançamento: entra na fila (vale mesmo sem internet).
export async function lancar(fazenda, operacao, dados, resumo) {
  const s = sessao();
  if (!s) throw new Error("Entre com o seu login.");
  const item = {
    codigo: crypto.randomUUID(),
    usuario: s.usuario.id,
    fazenda,
    operacao,
    dados,
    resumo,
    criada_em: new Date().toISOString(),
    situacao: "pendente",
    erro: null,
  };
  await enfileirar(item);
  return item;
}

export async function descartar(codigo) {
  await tirarDaFila(codigo);
}

// Sobe a fila e baixa a fazenda. Devolve { enviados, recusados, parou, errosDownload }.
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
  const resultado = { enviados: [], recusados: [], parou: null, errosDownload: [] };
  if (!s) {
    resultado.parou = "sessao";
    return resultado;
  }
  // só os itens desta pessoa: se outra entrar no mesmo aparelho, não sobe nada no nome dela
  const pendentes = (await lerFila()).filter((i) => i.situacao === "pendente" && i.usuario === s.usuario.id);
  for (const item of pendentes) {
    try {
      const r = await chamar("executar_app", {
        p_codigo: item.codigo,
        p_fazenda_id: item.fazenda,
        p_operacao: item.operacao,
        p_dados: item.dados,
        p_criada_em: item.criada_em,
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
      resultado.errosDownload = await baixarTudo(fazenda);
    } catch (erro) {
      resultado.errosDownload = [erro];
    }
    if (resultado.errosDownload.some((e) => e?.semInternet)) resultado.parou = "internet";
  }
  return resultado;
}
