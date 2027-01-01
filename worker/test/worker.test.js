import assert from "node:assert/strict";
import { test } from "node:test";
import { hasAccess } from "../src/access.js";
import { parseAgent, parseEvent } from "../src/collect.js";
import { csvCell } from "../src/raw.js";

const env = { ACCESS_TEAM: "time", ACCESS_AUD: "aud-certo" };
const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const b64 = (v) => Buffer.from(v).toString("base64url");
const { publicKey, privateKey } = await crypto.subtle.generateKey(alg, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const claims = { iss: "https://time.cloudflareaccess.com", aud: ["aud-certo"], exp: Date.now() / 1000 + 60, email: "josé@x" };
async function request(changes = {}, tamper = false) {
  const head = b64(JSON.stringify({ alg: "RS256", kid: "k1" }));
  const body = b64(JSON.stringify({ ...claims, ...changes }));
  const sig = b64(new Uint8Array(await crypto.subtle.sign(alg, privateKey, Buffer.from(`${head}.${body}`))));
  const sent = tamper ? b64(JSON.stringify({ ...claims, email: "outro" })) : body;
  return new Request("https://x/painel", { headers: { "Cf-Access-Jwt-Assertion": `${head}.${sent}.${sig}` } });
}

test("painel aceita só login válido", async () => {
  assert.equal(await hasAccess(await request(), env), true);
  assert.equal(await hasAccess(new Request("https://x/painel"), env), false);
  assert.equal(await hasAccess(await request({ aud: ["outro"] }), env), false);
  assert.equal(await hasAccess(await request({ iss: "https://mal.cloudflareaccess.com" }), env), false);
  assert.equal(await hasAccess(await request({ exp: 1 }), env), false);
  assert.equal(await hasAccess(await request({ exp: undefined }), env), false);
  assert.equal(await hasAccess(await request({}, true), env), false);
  assert.equal(await hasAccess(await request(), { ACCESS_TEAM: "", ACCESS_AUD: "" }), false);
});

test("eventos inválidos são recusados", () => {
  for (const bad of ["", "null", "[]", '{"type":"x","path":"/"}', '{"type":"visit","path":"http://x"}', '{"type":"click","path":"/"}'])
    assert.equal(parseEvent(bad), null, bad);
  const e = parseEvent(JSON.stringify({ type: "visit", path: "/", utm_source: "Instagram", utm_campaign: 5, referrer: "a".repeat(999) }));
  assert.equal(e.utm_source, "instagram");
  assert.equal(e.utm_campaign, null);
  assert.equal(e.referrer.length, 200);
});

test("reconhece o app do Instagram", () => {
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Mobile/15E148 Instagram 350.0";
  assert.deepEqual(parseAgent(ua), { browser: "Instagram (app)", os: "iOS", device: "Celular" });
});

test("CSV escapa separadores e fórmulas", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(-3), "-3");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
});
