// Minha Fazenda: a pessoa da calculadora (celular + senha da planilha) tem que ser a mesma do
// Minha Fazenda (perfil do Supabase, com o celular cadastrado). Decisão do Weder, 24/12/2026.
// Sem tela: testado no Node.

// "55 (62) 9 9117-6151", "62991176151", "556291176151" -> "6291176151" (DDD + 8 últimos)
// O 9 da frente é opcional (o WhatsApp e o banco aceitam com e sem). Inválido -> null.
export function chaveCelular(texto) {
  let d = String(texto ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
  return d.length === 10 ? d : null;
}

export function mesmoCelular(a, b) {
  const x = chaveCelular(a);
  return x !== null && x === chaveCelular(b);
}

// calc = sessão da calculadora ({nome, celular}) ou null; perfil = perfil guardado do Minha Fazenda
// ({nome, celular}); celular undefined = perfil antigo, ainda sem o campo (confere quando atualizar).
// Devolve null (pode usar) ou { motivo, texto }.
export function conferirIdentidade(calc, perfil) {
  if (!calc) {
    return { motivo: "sem_calculadora",
      texto: "Para usar o Minha Fazenda, entre primeiro no Assist Cal com o seu celular." };
  }
  if (!perfil || perfil.celular === undefined) return null;
  if (!chaveCelular(perfil.celular)) {
    return { motivo: "sem_celular",
      texto: `O seu cadastro do Minha Fazenda (${perfil.nome || "sem nome"}) não tem celular. ` +
        "Peça ao administrador para cadastrar o seu celular, o mesmo que você usa no Assist Cal." };
  }
  if (!mesmoCelular(calc.celular, perfil.celular)) {
    return { motivo: "outra_pessoa",
      texto: `O Assist Cal está no nome de ${calc.nome || "outra pessoa"} e o Minha Fazenda no de ` +
        `${perfil.nome || "outra pessoa"}. Os dois precisam ser da mesma pessoa (o mesmo celular). ` +
        "Saia de um deles e entre com o login certo." };
  }
  return null;
}
