import { fail, filterForm, optionQueries, readFilters, WHERE } from "./filters.js";
import { esc, page } from "./page.js";

const MAX_USERS = 50;
const MAX_EVENTS = 3000;
const NEW_VISIT_MS = 30 * 60e3; // sem sessão gravada, 30 min parado conta como outra visita

const time = (ms) => new Date(ms - 3 * 36e5).toISOString();
const clock = (ms) => time(ms).slice(11, 19);
const day = (ms) => time(ms).slice(0, 10).split("-").reverse().join("/");
const duration = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const unique = (rows, pick) => [...new Set(rows.map(pick).filter(Boolean))].join(" · ");

const parse = (ts) => Date.parse(`${ts.replace(" ", "T")}Z`);

/** Em IPv6, só os 4 primeiros blocos (/64) identificam a rede; o resto pode mudar no mesmo aparelho. */
export function network(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::").map((part) => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** Identificador do navegador ou, sem ele, rede + aparelho + sistema + navegador + dia de Brasília. */
export function userKey(e) {
  if (e.visitor) return e.visitor;
  return e.ip ? [network(e.ip), e.device, e.os, e.browser, day(parse(e.ts))].map((v) => v ?? "?").join(" · ") : null;
}

/** Agrupa eventos, já em ordem, em usuários e visitas; o usuário mais recente vem primeiro. */
export function groupJourneys(events) {
  const users = new Map();
  for (const event of events) {
    const at = parse(event.ts);
    const visits = users.get(event.user) ?? [];
    users.delete(event.user);
    users.set(event.user, visits); // volta ao fim: fica na ordem do último evento
    // Com sessão, duas abas ao mesmo tempo são duas visitas; sem ela, vale o intervalo.
    let visit = event.session
      ? visits.find((v) => v.session === event.session)
      : visits.findLast((v) => !v.session && at - v.last <= NEW_VISIT_MS);
    if (!visit) visits.push((visit = { session: event.session, steps: [] }));
    visit.steps.push({ ...event, at });
    visit.last = at;
  }
  return [...users].reverse().map(([user, visits]) => ({ user, visits }));
}

const step = (s) =>
  s.type === "click"
    ? `<li class="click"><time>${clock(s.at)}</time>clicou em ${esc(s.target)}`
    : `<li><time>${clock(s.at)}</time>${esc(s.path)}${s.seconds == null ? "" : ` <small>(${duration(s.seconds)})</small>`}`;

function userCard({ user, visits }) {
  const all = visits.flatMap((v) => v.steps);
  const approximate = !all[0].visitor;
  const details = [unique(all, (e) => e.ip && `IP ${e.ip}`), unique(all, (e) => [e.city, e.country].filter(Boolean).join(", ")),
    unique(all, (e) => `${e.device}, ${e.model ?? e.os}, ${e.browser}`)].filter(Boolean);
  return `<section><h2>${esc(user)}</h2><small>${approximate ? "Agrupamento aproximado: pode ser mais de uma pessoa<br>" : ""}${details.map(esc).join("<br>")}</small>
${visits
  .map(({ steps }, i) => {
    const seconds = steps.reduce((sum, s) => sum + (s.seconds ?? 0), 0);
    const source = [steps[0].source, steps[0].utm_campaign].filter(Boolean).join(" / ");
    return `<h3>Visita ${i + 1} · ${day(steps[0].at)} · origem: ${esc(source)}${seconds ? ` · ${duration(seconds)}` : ""}</h3><ol>${steps.map(step).join("")}</ol>`;
  })
  .join("")}</section>`;
}

export async function journey(url, env) {
  const filter = readFilters(url, { bot: "0" });
  if (filter.error) return fail(filter.error);
  const query = (sql) => env.DB.prepare(sql).bind(...filter.values);
  const [data, ...options] = await env.DB.batch([
    // Pega os eventos mais recentes, para que um eventual corte atinja os antigos.
    query(`SELECT *, COALESCE(utm_source, ad_click, referrer, 'direto') AS source FROM events ${WHERE} ORDER BY id DESC LIMIT ${MAX_EVENTS}`),
    ...optionQueries(env, filter),
  ]);
  const events = data.results.reverse().map((e) => ({ ...e, user: userKey(e) }));
  const known = events.filter((e) => e.user);
  const unknown = events.length - known.length;
  const users = groupJourneys(known);
  const notes = [
    `<b>${users.length}</b> usuários no período`,
    users.length > MAX_USERS && `mostrando os ${MAX_USERS} mais recentes`,
    events.length === MAX_EVENTS && `só os ${MAX_EVENTS} eventos mais recentes; escolha um período menor para ver tudo`,
    unknown && `${unknown} eventos sem identificador nem IP ficaram de fora`,
  ].filter(Boolean);
  return page(
    "Jornadas",
    `<nav><a href="/painel">← Métricas</a><a href="/painel/raw">Dados brutos</a></nav>${filterForm(filter, options)}
<section>${notes.join("<br>")}</section>${users.slice(0, MAX_USERS).map(userCard).join("")}`,
  );
}
