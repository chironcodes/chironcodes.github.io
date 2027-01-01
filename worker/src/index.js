import { hasAccess } from "./access.js";
import { collect } from "./collect.js";
import { journey } from "./journey.js";
import { panel } from "./panel.js";
import { raw } from "./raw.js";

const PRIVATE = { "/painel": panel, "/painel/raw": raw, "/painel/jornada": journey };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/e") return collect(request, env);
    const view = PRIVATE[url.pathname];
    if (view) {
      const allowed = env.DEV_OPEN_PANEL === "true" || (await hasAccess(request, env));
      return allowed ? view(url, env) : new Response("Acesso negado", { status: 403 });
    }
    return new Response("Não encontrado", { status: 404 });
  },

  async scheduled(_event, env) {
    await env.DB.prepare("UPDATE events SET ip = NULL WHERE ip IS NOT NULL AND ts < datetime('now', ?1)")
      .bind(`-${Number(env.IP_RETENTION_DAYS)} days`)
      .run();
  },
};
