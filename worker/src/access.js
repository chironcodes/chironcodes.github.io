// Confere o login do Cloudflare Access. Qualquer dúvida resulta em acesso negado.
const decode = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(decode(s)));

export async function hasAccess(request, { ACCESS_TEAM, ACCESS_AUD }) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !ACCESS_TEAM || !ACCESS_AUD) return false;
  try {
    const issuer = `https://${ACCESS_TEAM}.cloudflareaccess.com`;
    const [head, body, signature] = token.split(".");
    const { kid, alg } = json(head);
    const claims = json(body);
    if (alg !== "RS256" || claims.iss !== issuer || ![claims.aud].flat().includes(ACCESS_AUD)) return false;
    if (!(claims.exp > Date.now() / 1000)) return false;

    const { keys } = await (await fetch(`${issuer}/cdn-cgi/access/certs`)).json();
    const jwk = keys.find((k) => k.kid === kid);
    if (!jwk) return false;
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
    return await crypto.subtle.verify(algorithm, key, decode(signature), new TextEncoder().encode(`${head}.${body}`));
  } catch {
    return false;
  }
}
