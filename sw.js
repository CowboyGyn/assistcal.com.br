// Cache dos arquivos do app para uso offline no campo.
// Ao alterar qualquer arquivo listado, aumente a VERSAO_APP (PRINCIPAL.MÉDIO.PEQUENO, js/versao.js):
//   pequeno = correção/ajuste visual (1.0.0 → 1.0.1); médio = função nova (→ 1.1.0);
//   principal = mudança grande (→ 2.0.0). Quando um sobe, os da direita voltam a zero.
const VERSAO_APP = "1.0.0";
// O mesmo arquivo roda nos dois endereços (/ateg-cal/ e /assist-cal/). Os caches são do domínio,
// divididos pelos dois: cada endereço usa o próprio prefixo e só apaga os próprios caches.
const PREFIXO = self.location.pathname.startsWith("/ateg-cal/") ? "ateg-cal" : "assist-cal";
const VERSAO = `${PREFIXO}-v${VERSAO_APP}`;
const ARQUIVOS = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "js/tema.js",
  "js/config.js",
  "js/uso.js",
  "js/versao.js",
  "js/ranking.js",
  "js/ui/login.js",
  "js/ui/versenha.js",
  "js/ui/comum.js",
  "js/ui/rebanho.js",
  "js/ui/previsao.js",
  "js/ui/corte.js",
  "js/ui/volumoso.js",
  "js/ui/agio.js",
  "js/ui/capacidade.js",
  "js/ui/silagem.js",
  "js/ui/equilibrio.js",
  "js/ui/exigencia.js",
  "js/ui/formulacao.js",
  "js/ui/convite.js",
  "js/ui/fazenda.js",
  "js/fazenda/api.js",
  "js/fazenda/local.js",
  "js/fazenda/carga.js",
  "js/fazenda/dre.js",
  "js/fazenda/parcelas.js",
  "js/fazenda/sincronizar.js",
  "js/fazenda/gps.js",
  "js/fazenda/geo.js",
  "js/fazenda/trava.js",
  "js/fazenda/relatorio.js",
  "js/fazenda/dinheiro.js",
  "js/fazenda/identidade.js",
  "js/fazenda/animalnovo.js",
  "js/fazenda/documento.js",
  "js/fazenda/uso.js",
  "js/fazenda/consultas.js",
  "js/fazenda/colar.js",
  "js/ui/pastos.js",
  "js/ui/solo.js",
  "js/ui/relatorios.js",
  "js/ui/inventario.js",
  "js/ui/dietas.js",
  "js/ui/recolher.js",
  "js/ui/computador.js",
  "js/ui/leiteplanilha.js",
  "js/ui/leiteanalise.js",
  "js/ui/graficos.js",
  "js/fazenda/leiteanalise.js",
  "js/fazenda/reproanalise.js",
  "js/ui/reproanalise.js",
  "js/fazenda/recriaanalise.js",
  "js/ui/recriaanalise.js",
  "js/fazenda/financeanalise.js",
  "js/ui/financeanalise.js",
  "js/fazenda/pastosanalise.js",
  "js/ui/pastosanalise.js",
  "js/ui/centros.js",
  "js/ui/contas.js",
  "js/ui/bens.js",
  "js/ui/familia.js",
  "js/ui/custototal.js",
  "js/ui/planejar.js",
  "js/ui/planoexec.js",
  "js/fazenda/planoexec.js",
  "js/ui/leitediario.js",
  "js/fazenda/planejamento.js",
  "js/fazenda/bens.js",
  "js/ui/conciliacao.js",
  "js/ui/pagamentos.js",
  "js/ui/animalnovo.js",
  "js/ui/documentos.js",
  "js/ui/consultas.js",
  "js/ui/colar.js",
  "js/fazenda/leitelote.js",
  "js/migrar.js",
  "js/migrar-receber.js",
  "js/calc/rebanho.js",
  "js/calc/previsao.js",
  "js/calc/corte.js",
  "js/calc/volumoso.js",
  "js/calc/agio.js",
  "js/calc/capacidade.js",
  "js/calc/nasem.js",
  "js/calc/silagem.js",
  "js/calc/equilibrio.js",
  "js/calc/exigencia.js",
  "js/calc/simplex.js",
  "js/calc/formulacao.js",
  "js/dados/municipios.json",
  "manifest.webmanifest",
  "icons/favicon-64.png",
  "icons/logo-empresa.jpg",
  "icons/logo-96.png",
  "icons/logo-280.png",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "convite/instalar-android.png",
  "convite/instalar-iphone.png",
];

self.addEventListener("install", (e) => {
  // A versão na URL evita o cache do navegador e do GitHub, que podem misturar arquivos de versões
  // diferentes (o fetch abaixo ignora esse parâmetro).
  const urls = ARQUIVOS.map((a) => `${a}?v=${VERSAO}`);
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(urls)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((chaves) =>
        Promise.all(chaves.filter((k) => k.startsWith(`${PREFIXO}-v`) && k !== VERSAO).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? fetch(e.request)));
});
