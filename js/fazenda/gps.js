// Minha Fazenda: GPS do celular (etapa F, script 60).
// - pegarLocal: pergunta ao navegador onde o celular está (a 1ª vez o navegador pede permissão).
//   Nunca dá erro: devolve { lat, lon, precisao_m, em }, ou { erro } quando não conseguiu.
// - gpsLigado / ligarGps: a pessoa pode desligar, NESTE aparelho, o local de cada lançamento
//   (termos, item 6). O local da fazenda é sempre um pedido dela (botão).

const CHAVE = "minha-fazenda:gps"; // "nao" = desligado neste aparelho

export function gpsLigado() {
  try {
    return localStorage.getItem(CHAVE) !== "nao";
  } catch {
    return true;
  }
}

export function ligarGps(sim) {
  try {
    if (sim) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, "nao");
  } catch {
    // sem armazenamento: vale só enquanto a página estiver aberta
  }
}

const MOTIVO = {
  1: "o navegador não tem permissão para usar a localização",
  2: "o celular não achou a localização (GPS desligado ou sem sinal)",
  3: "o GPS demorou demais para responder",
};

// precisa: true = pede o GPS de verdade, agora (local da fazenda); false = aceita uma posição
// recente (até 2 min) para não atrasar o lançamento.
export function pegarLocal({ precisa = false, maximoMs = 5000 } = {}) {
  return new Promise((pronto) => {
    if (!("geolocation" in navigator)) return pronto({ erro: "este navegador não tem GPS" });
    // trava própria: enquanto a pergunta da permissão está na tela, o tempo do navegador não corre
    const fim = setTimeout(() => pronto({ erro: MOTIVO[3] }), maximoMs + (precisa ? 0 : 10000));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(fim);
        pronto({
          lat: Number(p.coords.latitude.toFixed(6)),
          lon: Number(p.coords.longitude.toFixed(6)),
          precisao_m: Math.round(p.coords.accuracy),
          em: new Date(p.timestamp).toISOString(),
        });
      },
      (e) => {
        clearTimeout(fim);
        pronto({ erro: MOTIVO[e.code] || "não consegui a localização", negado: e.code === 1 });
      },
      { enableHighAccuracy: precisa, maximumAge: precisa ? 0 : 120000, timeout: maximoMs },
    );
  });
}

// Para o livro de operações: só o que serve (sem o erro).
export async function localDoLancamento() {
  if (!gpsLigado()) return null;
  const l = await pegarLocal();
  return l.lat == null ? null : l;
}
