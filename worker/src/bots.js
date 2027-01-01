// Redes de datacenter: visitas de pessoas quase nunca saem delas. Calculado na consulta, então
// mudar esta lista vale também para os dados antigos. Ficam de fora Cloudflare, Akamai e Fastly,
// por onde passa o iCloud Private Relay, usado por pessoas no iPhone.
const DATACENTERS = [
  16509, 14618, // Amazon
  15169, 396982, // Google
  8075, // Microsoft
  32934, // Meta (prévia de links)
  14061, // DigitalOcean
  16276, // OVH
  24940, // Hetzner
  63949, // Linode
  20473, // Vultr
  31898, // Oracle
  51167, // Contabo
  12876, // Scaleway
  45102, // Alibaba
  132203, // Tencent
];
export const BOT = `(COALESCE(webdriver, 0) = 1 OR COALESCE(asn, 0) IN (${DATACENTERS}))`;
