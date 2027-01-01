import { fail, filterForm, optionQueries, readFilters, WHERE } from "./filters.js";
import { esc, page } from "./page.js";

const MAX_USERS = 50;
const MAX_EVENTS = 3000;
const NEW_VISIT_MS = 30 * 60e3; // sem sessão gravada, 30 min parado conta como outra visita
// Mesmo visitante pelo identificador do navegador ou, sem ele, pelo IP.
const USER = "COALESCE(visitor, ip)";

const time = (ms) => new Date(ms - 3 * 36e5).toISOString();
const clock = (ms) => time(ms).slice(11, 19);
const day = (ms) => time(ms).slice(0, 10).split("-").reverse().join("/");
const duration = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const unique = (rows, pick) => [...new Set(rows.map(pick).filter(Boolean))].join(" · ");

/** Agrupa eventos, já em ordem, em usuários e visitas; o usuário mais recente vem primeiro. */
export function groupJourneys(events) {
  const users = new Map();
  for (const event of events) {
    const at = Date.parse(`${event.ts.replace(" ", "T")}Z`);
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
  const byIp = !all[0].visitor;
  const details = [unique(all, (e) => e.ip && `IP ${e.ip}`), unique(all, (e) => [e.city, e.country].filter(Boolean).join(", ")),
    unique(all, (e) => `${e.device}, ${e.model ?? e.os}, ${e.browser}`)].filter(Boolean);
  return `<section><h2>${esc(user)}</h2><small>${byIp ? "Agrupado por IP: pode ser mais de uma pessoa<br>" : ""}${details.map(esc).join("<br>")}</small>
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
  const [count, data, ...options] = await env.DB.batch([
    query(`SELECT COUNT(DISTINCT ${USER}) AS users, COUNT(*) FILTER (WHERE ${USER} IS NULL) AS unknown FROM events ${WHERE}`),
    // Pega os eventos mais recentes, para que um eventual corte atinja os antigos.
    query(`SELECT *, ${USER} AS user, COALESCE(utm_source, ad_click, referrer, 'direto') AS source FROM events ${WHERE}
           AND ${USER} IN (SELECT ${USER} FROM events ${WHERE} AND ${USER} IS NOT NULL GROUP BY 1 ORDER BY MAX(id) DESC LIMIT ${MAX_USERS})
           ORDER BY id DESC LIMIT ${MAX_EVENTS}`),
    ...optionQueries(env, filter),
  ]);
  const { users, unknown } = count.results[0];
  const notes = [
    `<b>${users}</b> usuários no período`,
    users > MAX_USERS && `mostrando os ${MAX_USERS} mais recentes`,
    data.results.length === MAX_EVENTS && `só os ${MAX_EVENTS} eventos mais recentes; escolha um período menor para ver tudo`,
    unknown && `${unknown} eventos sem identificador nem IP ficaram de fora`,
  ].filter(Boolean);
  return page(
    "Jornadas",
    `<nav><a href="/painel">← Métricas</a><a href="/painel/raw">Dados brutos</a></nav>${filterForm(filter, options)}
<section>${notes.join("<br>")}</section>${groupJourneys(data.results.reverse()).map(userCard).join("")}`,
  );
}
