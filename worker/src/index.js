import { hasAccess } from "./access.js";
import { collect } from "./collect.js";
import { panel } from "./panel.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/e") return collect(request, env);
    if (url.pathname === "/painel") {
      const allowed = env.DEV_OPEN_PANEL === "true" || (await hasAccess(request, env));
      return allowed ? panel(url, env) : new Response("Acesso negado", { status: 403 });
    }
    return new Response("Não encontrado", { status: 404 });
  },

  async scheduled(_event, env) {
    await env.DB.prepare("UPDATE events SET ip = NULL WHERE ip IS NOT NULL AND ts < datetime('now', ?1)")
      .bind(`-${Number(env.IP_RETENTION_DAYS)} days`)
      .run();
  },
};
