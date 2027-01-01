export const esc = (v) => String(v ?? "—").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `:root{color-scheme:dark}body{margin:0 auto;max-width:1100px;padding:24px;background:#232425;color:#a9a9b3;font:15px/1.5 system-ui,sans-serif}
h1{font-size:24px}h2{font-size:15px;margin:0 0 10px}h1,h2,b{color:#e6e6ea}a{color:inherit;margin-right:12px}a.on{color:#fe5186}
.cards,.grid{display:grid;gap:16px;margin:20px 0;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
section{background:#2b2c2e;border-radius:8px;padding:16px;min-width:0}.num{font-size:32px;color:#e6e6ea}
.bar{display:flex;justify-content:space-between;gap:8px;padding:3px 8px;margin:3px 0;border-radius:4px;background:linear-gradient(90deg,#fe518640 var(--w),transparent 0)}
.bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #3b3d42;white-space:nowrap}.empty{margin:0;opacity:.6}
section+section{margin-top:16px}form{display:flex;flex-wrap:wrap;gap:12px;align-items:center}input,select,button{font:inherit;color:#e6e6ea;background:#3b3d42;border:0;border-radius:4px;padding:6px 10px}button{cursor:pointer}
h3{font-size:13px;margin:14px 0 6px}ol{margin:0;padding-left:28px}li{padding:2px 0}li time{opacity:.6;margin-right:8px}.click{color:#fe5186}nav{margin-bottom:16px}`;

export const page = (title, body) =>
  new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style>
<h1>${esc(title)}</h1>${body}</html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
