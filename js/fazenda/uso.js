// Teste grátis de 60 dias e "só consulta" (script 99). Contas puras: sem tela, sem banco.
// uso = o que a função situacao_uso devolve:
//   {pode_lancar, situacao: assinatura|tecnico|teste|bloqueada, ate, dias, texto, contato: {whatsapp, email}}

export const DIAS_AVISO_VENCER = 15; // assinatura paga: avisa nos últimos 15 dias

const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

// Link do WhatsApp (só os dígitos; sem o 55 na frente, põe) e do e-mail
export function linksContato(contato) {
  const digitos = String(contato?.whatsapp || "").replace(/\D/g, "");
  const numero = digitos && !digitos.startsWith("55") ? `55${digitos}` : digitos;
  return {
    whatsapp: numero ? `https://wa.me/${numero}` : null,
    email: contato?.email ? `mailto:${contato.email}` : null,
  };
}

// O que mostrar no alto: null (nada) ou {nivel: bloqueada|teste|vence, texto}
export function avisoDoUso(uso) {
  if (!uso) return null;
  if (!uso.pode_lancar) {
    return { nivel: "bloqueada", texto: uso.texto || "🔒 Esta fazenda está só para consulta." };
  }
  const dias = Number(uso.dias);
  const quando = dias === 0 ? "termina hoje" : dias === 1 ? "falta 1 dia" : `faltam ${dias} dias`;
  if (uso.situacao === "teste") {
    return { nivel: "teste", texto: `🆓 Teste grátis até ${dataBr(uso.ate)} (${quando}). Depois, os dados continuam para consulta e, para lançar, é preciso assinar.` };
  }
  if ((uso.situacao === "assinatura" || uso.situacao === "tecnico") && Number.isFinite(dias) && dias <= DIAS_AVISO_VENCER) {
    const de = uso.situacao === "tecnico" ? "A assinatura de técnico" : "A assinatura desta fazenda";
    return { nivel: "vence", texto: `⏰ ${de} vence em ${dataBr(uso.ate)} (${quando}). Para renovar, fale com a gente.` };
  }
  return null;
}
