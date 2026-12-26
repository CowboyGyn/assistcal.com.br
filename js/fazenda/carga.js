// Minha Fazenda: baixa os dados do Supabase e guarda a cópia no aparelho (local.js).
// Cada "assunto" é baixado inteiro (etapa B). Na etapa D a sincronização passa a baixar
// só o que mudou e a subir a fila do que foi lançado sem internet.
// As regras do banco (RLS) decidem o que cada pessoa recebe: quem não é do financeiro,
// por exemplo, recebe a lista de contas financeiras vazia.
import { consultar, chamar, sessao } from "./api.js";
import { guardar } from "./local.js";

// Plano de contas e centros valem para todas as fazendas: ficam guardados na "fazenda 0".
export const GERAL = 0;

// Rebanho: animais ativos com categoria/alertas (view categoria_animal) + o painel (script 44).
export async function baixarRebanho(fazenda) {
  const [animais, painel, carencias] = await Promise.all([
    consultar("categoria_animal", {
      select: "animal_id,brinco,nome,sexo,data_nascimento,nascimento_aproximado,meses,categoria,alertas,prenhe,previsao_parto",
      fazenda_id: `eq.${fazenda}`,
    }),
    chamar("painel_rebanho", { p_fazenda: fazenda }),
    // quem está em carência (script 52): o dia em que o leite/carne libera
    consultar("carencias_ativas", { select: "animal_id,leite_liberado_em,carne_liberada_em,produtos", fazenda_id: `eq.${fazenda}` }),
  ]);
  const rebanho = { animais, painel, carencias };
  await guardar(fazenda, "rebanho", rebanho);
  return rebanho;
}

// Histórico do rebanho para a ficha do animal (script 55): dados, eventos e leite do último ano.
export async function baixarHistorico(fazenda) {
  const historico = await chamar("historico_rebanho_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "historico", historico);
  return historico;
}

// Listas de manejo (script 56): quem secar, partos, DG pendente, vazias, repetidoras, desmama, liberar, abaixo da meta.
export async function baixarManejo(fazenda) {
  const manejo = await chamar("manejo_rebanho_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "manejo", manejo);
  return manejo;
}

// Gastos (script 57): itens de despesa dos últimos 24 meses, sem rejeitadas e sem financiamento.
// Só o financeiro recebe os itens; o app filtra período/palavra e agrupa sem internet.
export async function baixarGastos(fazenda) {
  const gastos = await chamar("gastos_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "gastos", gastos);
  return gastos;
}

// Fluxo de caixa (script 58): realizado + previsto por mês, vencidas e próximas parcelas. Só o financeiro.
export async function baixarFluxo(fazenda) {
  const fluxo = await chamar("fluxo_caixa_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "fluxo", fluxo);
  return fluxo;
}

// Despesas pendentes (com os itens e quem lançou) + contas financeiras ativas (para as parcelas).
export async function baixarDespesas(fazenda) {
  const [despesas, contas, financeiro, receitas] = await Promise.all([
    consultar("despesas", {
      select:
        "id,fornecedor_nome,numero_nota,data_emissao,valor_total,origem,alertas,observacoes_ia,lancado_em," +
        "lancado:perfis!lancado_por(nome)," +
        "despesa_itens(id,descricao,quantidade,unidade,valor,conta_id,centro_custo_id,sugerido_pela_ia)",
      fazenda_id: `eq.${fazenda}`,
      status: "eq.pendente",
      order: "id",
    }),
    consultar("contas_financeiras", { select: "id,nome,tipo", fazenda_id: `eq.${fazenda}`, ativa: "eq.true", order: "id" }),
    chamar("ve_financeiro", { p_fazenda_id: fazenda }), // true = pode aprovar/rejeitar
    // receitas pendentes (só para a consulta ⏳ Pendentes; quem não é do financeiro recebe vazio pelo RLS)
    consultar("receitas", { select: "id,cliente_nome,referencia,valor_liquido", fazenda_id: `eq.${fazenda}`, status: "eq.pendente", order: "id" }),
  ]);
  const dados = { despesas, contas, financeiro: financeiro === true, receitas };
  await guardar(fazenda, "despesas", dados);
  return dados;
}

// Cadastros: plano de contas e centros (gerais) + touros e motivos de saída (para lançar no rebanho).
export async function baixarCadastros(fazenda) {
  const [plano, centros, touros, motivos, produtos, doencas, exames, procedimentos, contas] = await Promise.all([
    consultar("plano_contas", { select: "id,codigo,nome,tipo,natureza", analitica: "eq.true", ativa: "eq.true", order: "codigo" }),
    // centros (script 85): os gerais + os DESTA fazenda, inclusive os inativos (para o nome no histórico)
    consultar("centros_custo", { select: "id,nome,tipo,fazenda_id,ativo,motivo_inativo", or: `(fazenda_id.is.null,fazenda_id.eq.${fazenda})`, order: "nome" }),
    consultar("touros", { select: "id,nome,codigo,raca,fracao_holandes", fazenda_id: `eq.${fazenda}`, ativo: "eq.true", order: "nome" }),
    consultar("motivos_saida", { select: "codigo,grupo,situacao,nome", ativo: "eq.true", order: "situacao,nome" }),
    // sanidade (script 52): produtos da fazenda e as listas padronizadas
    consultar("produtos_sanitarios", { select: "id,nome,tipo,carencia_leite_dias,carencia_carne_dias", fazenda_id: `eq.${fazenda}`, ativo: "eq.true", order: "nome" }),
    consultar("doencas_sanitarias", { select: "codigo,grupo,nome,pede_quarto", ativo: "eq.true", order: "grupo,nome" }),
    consultar("exames_sanitarios_lista", { select: "codigo,nome,tipo_resultado,unidade", ativo: "eq.true", order: "nome" }),
    consultar("procedimentos_lista", { select: "codigo,nome,sexo", ativo: "eq.true", order: "nome" }),
    // contas financeiras da fazenda, inclusive as inativas (script 94; só o financeiro recebe, pelo RLS)
    consultar("contas_financeiras", {
      select: "id,nome,tipo,instituicao,agencia,numero,saldo_inicial,data_saldo_inicial,dia_fechamento,dia_vencimento,ativa,motivo_inativacao,inativada_em",
      fazenda_id: `eq.${fazenda}`, order: "nome",
    }),
  ]);
  // GPS (script 60): o local gravado da fazenda e se a pessoa pode gravá-lo (dono, gerente ou admin)
  const eu = sessao()?.usuario.id;
  const [fazendas, papeis, perfil, uso] = await Promise.all([
    consultar("fazendas", { select: "latitude,longitude,precisao_m", id: `eq.${fazenda}` }),
    consultar("membros_fazenda", { select: "papel", fazenda_id: `eq.${fazenda}`, perfil_id: `eq.${eu}`, data_fim: "is.null" }),
    consultar("perfis", { select: "administrador_sistema", id: `eq.${eu}` }),
    // teste grátis / assinatura / só consulta (script 99). Falhou = null (sem aviso; o banco trava de qualquer jeito)
    chamar("situacao_uso", { p_fazenda_id: fazenda }).catch(() => null),
  ]);
  const local = fazendas[0] || {};
  const podeLocal = !!perfil[0]?.administrador_sistema || papeis.some((p) => ["dono", "gerente"].includes(p.papel));
  const admin = !!perfil[0]?.administrador_sistema; // consulta SQL (script 78)
  // centros da fazenda: dono, gerente, técnico financeiro ou admin criam e inativam (script 85)
  const podeCentro = admin || papeis.some((p) => ["dono", "gerente", "tecnico_financeiro_gerencial"].includes(p.papel));
  // lança no rebanho (dono, gerente, funcionário, técnico zootécnico ou admin): eventos do colar (script 91)
  const podeRebanho = admin || papeis.some((p) => ["dono", "gerente", "funcionario", "tecnico_zootecnico"].includes(p.papel));
  const cadastros = { touros, motivos, produtos, doencas, exames, procedimentos, local, podeLocal, admin, centros, podeCentro, podeRebanho, contas, podeConta: podeCentro, uso };
  const gerais = centros.filter((x) => x.fazenda_id == null && x.ativo);
  await Promise.all([guardar(GERAL, "plano", { plano, centros: gerais }), guardar(fazenda, "cadastros", cadastros)]);
  return { plano, centros: gerais, ...cadastros };
}

// Gerencial (só o financeiro recebe: para os outros as regras do banco devolvem listas vazias):
// DRE por mês (view dre_mensal), litros vendidos por mês e saldo de cada conta.
export async function baixarGerencial(fazenda) {
  const [dre, litros, saldos, concentrado, custos] = await Promise.all([
    consultar("dre_mensal", { select: "competencia,linha,centro_nome,valor", fazenda_id: `eq.${fazenda}` }),
    consultar("litros_competencia", { select: "competencia,litros", fazenda_id: `eq.${fazenda}` }),
    consultar("saldo_contas", { select: "id,nome,tipo,saldo_atual", fazenda_id: `eq.${fazenda}`, ativa: "eq.true", order: "id" }),
    // concentrado (protéico 2.01.01.01 + energético 2.01.01.02 + minerais/aditivos 2.01.01.03), aprovado e dentro do custo
    consultar("resultado_competencia", {
      select: "competencia,valor", fazenda_id: `eq.${fazenda}`, codigo: "in.(2.01.01.01,2.01.01.02,2.01.01.03)", entra_no_custo_producao: "is.true",
    }),
    // COT e CT (script 107): depreciação, família e capital por mês; erro = sem COT/CT (o resto continua)
    chamar("custo_total_app", { p_fazenda_id: fazenda }).catch(() => null),
  ]);
  const dados = { dre, litros, saldos, concentrado, custos };
  await guardar(fazenda, "gerencial", dados);
  return dados;
}

// Pastos (script 68): piquetes com o contorno, situação, lotes, pastejos, adubação e produtos.
export async function baixarPastos(fazenda) {
  const pastos = await chamar("pastos_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "pastos", pastos);
  return pastos;
}

// Tudo de uma vez. Um assunto que falha não impede os outros; devolve os erros (vazio = tudo certo).
// Recados de voz da pessoa (script 63): os que ainda não foram lançados nem descartados.
export async function baixarRecados(fazenda) {
  const eu = sessao()?.usuario.id;
  const recados = await consultar("recados_app", {
    select: "codigo,situacao,texto,escrito,proposta,erro,aviso,duracao_s,gravado_em,enviado_em,lido_em",
    fazenda_id: `eq.${fazenda}`,
    perfil_id: `eq.${eu}`,
    situacao: "in.(esperando,lendo,entendido,erro)",
    order: "enviado_em.desc",
  });
  await guardar(fazenda, "recados", recados);
  return recados;
}

// Documentos que a pessoa mandou pelo app (script 88): os dos últimos 30 dias (no máximo 20).
export async function baixarDocumentos(fazenda) {
  const eu = sessao()?.usuario.id;
  const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const documentos = await consultar("documentos_app", {
    select: "codigo,situacao,nome_arquivo,legenda,tirado_em,enviado_em,aviso,tipo_documento,resposta,despesa_id,receita_id,extrato_id,lido_em,"
      + "despesa:despesas(status),receita:receitas(status)", // a situação de hoje (pendente, aprovada, rejeitada)
    fazenda_id: `eq.${fazenda}`,
    perfil_id: `eq.${eu}`,
    enviado_em: `gte.${desde}`,
    order: "enviado_em.desc",
    limit: 20,
  });
  await guardar(fazenda, "documentos", documentos);
  return documentos;
}

// Inventário do rebanho (script 80): por categoria, elite, total e fotos. Só o financeiro.
export async function baixarInventario(fazenda) {
  const inventario = await chamar("inventario_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "inventario", inventario);
  return inventario;
}

// Inventário de recursos (script 105): instalações, máquinas, terra e a depreciação.
// Quem não é do financeiro recebe {financeiro: false}.
export async function baixarBens(fazenda) {
  const bens = await chamar("bens_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "bens", bens);
  return bens;
}

// Mão de obra da família (script 106): pessoas, valores com "vale desde" e o valor do mês.
// Quem não é do financeiro recebe {financeiro: false}.
export async function baixarFamilia(fazenda) {
  const familia = await chamar("familia_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "familia", familia);
  return familia;
}

// Dietas (script 83): alimentos da fazenda, lotes com os números para a formulação e o histórico.
// Quem não vê custo recebe sem preços (o funcionário vê só os kg).
export async function baixarDietas(fazenda) {
  const dietas = await chamar("dietas_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "dietas", dietas);
  return dietas;
}

// Eventos do colar (scripts 91 e 92): só os NOVOS (para lançar ou ignorar), mais recentes primeiro.
export async function baixarColar(fazenda) {
  const colar = await consultar("colar_eventos", {
    select: "id,animal_id,animal_texto,quando,tipo,dados,texto",
    fazenda_id: `eq.${fazenda}`,
    situacao: "eq.novo",
    order: "quando.desc",
    limit: 200,
  });
  await guardar(fazenda, "colar", colar);
  return colar;
}

// Conciliação bancária (script 95): extratos, linhas pendentes com os candidatos e a sugestão da IA,
// e as resolvidas de 90 dias. Só o financeiro recebe (os outros: {financeiro: false}).
export async function baixarConciliacao(fazenda) {
  const dados = await chamar("extratos_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "conciliacao", dados);
  return dados;
}

// Financeiro (script 98): contas com saldo, parcelas em aberto e movimentos de 120 dias.
// Só o financeiro recebe (os outros: {financeiro: false}).
export async function baixarFinanceiro(fazenda) {
  const dados = await chamar("financeiro_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "financeiro", dados);
  return dados;
}

// Leite do dia por destino (script 111): 400 dias, ativos (todo membro vê).
export async function baixarLeiteDiario(fazenda) {
  const dados = await chamar("leite_diario_app", { p_fazenda_id: fazenda });
  await guardar(fazenda, "leite_diario", dados);
  return dados;
}

// Planejamento anual (scripts 108 a 110): plano, histórico, executado e os números do rebanho.
// Só o financeiro recebe (os outros: {financeiro: false}).
export async function baixarPlanejamento(fazenda) {
  const [plano, rebanho] = await Promise.all([
    chamar("planejamento_app", { p_fazenda_id: fazenda }),
    chamar("planejamento_rebanho_app", { p_fazenda_id: fazenda }),
  ]);
  const dados = { plano, rebanho };
  await guardar(fazenda, "planejamento", dados);
  return dados;
}

export async function baixarTudo(fazenda) {
  const resultados = await Promise.allSettled([
    baixarRebanho(fazenda),
    baixarHistorico(fazenda),
    baixarManejo(fazenda),
    baixarDespesas(fazenda),
    baixarCadastros(fazenda),
    baixarGerencial(fazenda),
    baixarGastos(fazenda),
    baixarFluxo(fazenda),
    baixarRecados(fazenda),
    baixarDocumentos(fazenda),
    baixarPastos(fazenda),
    baixarInventario(fazenda),
    baixarBens(fazenda),
    baixarFamilia(fazenda),
    baixarDietas(fazenda),
    baixarColar(fazenda),
    baixarConciliacao(fazenda),
    baixarFinanceiro(fazenda),
    baixarPlanejamento(fazenda),
    baixarLeiteDiario(fazenda),
  ]);
  return resultados.filter((r) => r.status === "rejected").map((r) => r.reason);
}
