# Métricas do site

Worker do Cloudflare que recebe visitas e cliques do site, grava no banco D1 e
mostra um painel em `/painel`. O IP é apagado depois de 30 dias.

**Ainda em teste:** o site publicado não envia nada. O script só é incluído no
`hugo server` (`config/development/hugo.toml`).

## Testar localmente

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars
npm run dev        # Worker e banco locais, em http://localhost:8787
```

Em outro terminal, na raiz do repositório, rode `hugo server` e abra
http://localhost:1313/?utm_source=instagram&utm_campaign=bio. O painel fica em
http://localhost:8787/painel. `npm test` roda os testes.

## Publicação

O Worker já está em `stats.adilton.com`, com o banco `site-stats`. Para
atualizar: `npx wrangler login` e `npm run deploy`.

Falta, nesta ordem:

1. Proteger `stats.adilton.com/painel` no Cloudflare Access, preencher
   `ACCESS_TEAM` e `ACCESS_AUD` em `wrangler.toml` e publicar de novo. Sem eles,
   o painel nega todo acesso.
2. Incluir no site o aviso de consentimento e a página de privacidade.
3. Só então definir `analyticsEndpoint = "https://stats.adilton.com/e"` em
   `[params]` no `hugo.toml` da raiz.
