// Minha Fazenda: baixa os dados do Supabase e guarda a cópia no aparelho (local.js).
// Cada "assunto" é baixado inteiro (etapa B). Na etapa D a sincronização passa a baixar
// só o que mudou e a subir a fila do que foi lançado sem internet.
import { consultar, chamar } from "./api.js";
import { guardar } from "./local.js";

// Rebanho: animais ativos com categoria/alertas (view categoria_animal) + o painel (script 44).
export async function baixarRebanho(fazenda) {
  const [animais, painel] = await Promise.all([
    consultar("categoria_animal", {
      select: "animal_id,brinco,nome,sexo,data_nascimento,nascimento_aproximado,meses,categoria,alertas,prenhe,previsao_parto",
      fazenda_id: `eq.${fazenda}`,
    }),
    chamar("painel_rebanho", { p_fazenda: fazenda }),
  ]);
  const rebanho = { animais, painel };
  await guardar(fazenda, "rebanho", rebanho);
  return rebanho;
}
