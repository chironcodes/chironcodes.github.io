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

## Antes de publicar

1. `npx wrangler login` e `npx wrangler d1 create site-stats`; copie o
   `database_id` para `wrangler.toml`.
2. Proteja `stats.adilton.com/painel` no Cloudflare Access e preencha
   `ACCESS_TEAM` e `ACCESS_AUD`. Sem eles, o painel nega todo acesso.
3. `npm run deploy`.
4. Inclua no site o aviso de consentimento e a página de privacidade.
5. Só então defina `analyticsEndpoint = "https://stats.adilton.com/e"` em
   `[params]` no `hugo.toml` da raiz.
