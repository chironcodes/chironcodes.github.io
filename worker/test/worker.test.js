import assert from "node:assert/strict";
import { test } from "node:test";
import { hasAccess } from "../src/access.js";
import { parseAgent, parseEvent, versions } from "../src/collect.js";
import { groupJourneys, network, userKey } from "../src/journey.js";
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
  assert.deepEqual(parseAgent(ua), { browser: "Instagram (app)", os: "iOS", device: "Celular", browser_version: "350.0", os_version: "18.0" });
});

test("CSV escapa separadores e fórmulas", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(-3), "-3");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-12.97,-38.5"), '"-12.97,-38.5"');
  assert.equal(csvCell("-1,-cmd()"), `"'-1,-cmd()"`);
});

test("campos novos são validados", () => {
  const view = crypto.randomUUID();
  const e = parseEvent(JSON.stringify({ type: "visit", path: "/", view, session: "x", language: "pt-BR", screen: "<b>", theme: "dark",
    ad_click: "outro", referrer_url: "https://a.com/p?token=1", visit_number: -2, webdriver: "sim" }));
  assert.equal(e.view, view);
  assert.equal(e.session, null);
  assert.equal(e.language, "pt-BR");
  assert.equal(e.screen, null);
  assert.equal(e.ad_click, null);
  assert.equal(e.referrer_url, "https://a.com/p");
  assert.equal(e.visit_number, null);
  assert.equal(e.webdriver, 0);
  assert.equal(parseEvent('{"type":"leave"}'), null);
  assert.deepEqual(parseEvent(JSON.stringify({ type: "leave", view, seconds: 1e9, scroll: 400 })),
    { type: "leave", view, seconds: 86400, scroll: 100, load_ms: null, error: null });
});

test("versões do app e do Windows 11", () => {
  const hint = { browser_version: "143.0.1", os_version: "15.0.0" };
  assert.deepEqual(versions(hint, { browser: "Chrome", os: "Windows" }), { browser_version: "143.0.1", os_version: "11" });
  assert.deepEqual(versions(hint, { browser: "Instagram (app)", browser_version: "350.0", os: "Android" }), { browser_version: "350.0", os_version: "15.0.0" });
});

test("jornadas ficam em ordem e separadas por usuário e visita", () => {
  const e = (user, session, ts, path) => ({ user, session, ts: `2027-01-01 ${ts}`, path, type: "visit" });
  const result = groupJourneys([
    e("a", "s1", "10:00:00", "/"),
    e("1.1.1.1", null, "10:00:01", "/x"),
    e("a", "s1", "10:00:05", "/about/"),
    e("a", "s2", "10:01:00", "/"),
    e("1.1.1.1", null, "10:20:00", "/y"),
    e("1.1.1.1", null, "11:00:00", "/z"),
  ]);
  const paths = result.map((u) => [u.user, u.visits.map((v) => v.steps.map((s) => s.path))]);
  assert.deepEqual(paths, [["1.1.1.1", [["/x", "/y"], ["/z"]]], ["a", [["/", "/about/"], ["/"]]]]);
});

test("sem visitor, agrupa por rede, aparelho, sistema, navegador e dia", () => {
  const base = { visitor: null, ip: "1.1.1.1", device: "Celular", os: "iOS", browser: "Safari", ts: "2027-01-01 12:00:00" };
  const same = (change) => userKey({ ...base, ...change }) === userKey(base);
  assert.equal(same({ ts: "2027-01-02 02:59:59" }), true); // ainda é dia 1 em Brasília
  for (const change of [{ ts: "2027-01-02 03:00:00" }, { ip: "1.1.1.2" }, { device: "Tablet" }, { os: "Android" }, { browser: "Chrome" }])
    assert.equal(same(change), false);
  assert.equal(userKey({ ...base, visitor: "v" }), "v");
  assert.equal(userKey({ ...base, ip: null }), null);
  assert.equal(network("2804:14c:1:2:aaaa:b:c:d"), network("2804:14c:1:2::9"));
  assert.notEqual(network("2804:14c:1:2::9"), network("2804:14c:1:3::9"));
  assert.equal(network("2804:14c::1"), "2804:14c:0:0::/64");
});
