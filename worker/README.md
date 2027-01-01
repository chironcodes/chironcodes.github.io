# Métricas do site

Worker do Cloudflare que recebe visitas e cliques do site, grava no banco D1 e
mostra um painel em `/painel`. O IP é apagado depois de 30 dias.

**Ainda em teste:** o site publicado não envia nada. O script só é incluído no
`hugo server` (`config/development/hugo.toml`).

## Testar

Na raiz do repositório, rode `hugo server` e abra
http://localhost:1313/?utm_source=instagram&utm_campaign=bio. As visitas e os
cliques vão para o Worker publicado e aparecem em
https://stats.adilton.com/painel.

Para mexer no Worker sem tocar nos dados publicados:

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars
npm run dev        # Worker e banco locais, em http://localhost:8787
HUGO_PARAMS_ANALYTICSENDPOINT=http://localhost:8787/e hugo server -s ..   # em outro terminal
```

`npm test` roda os testes.

## Publicação

O Worker já está em `stats.adilton.com`, com o banco `site-stats`. Para
atualizar: `npx wrangler login` e `npm run deploy`.

Em `/painel/jornada` está o caminho de cada visitante, em ordem. Em `/painel/raw` dá para filtrar por data, robô, sistema, aparelho e
país e baixar os dados em CSV ou JSON (até
10.000 registros por arquivo).

O painel exige login pelo Cloudflare Access (`ACCESS_TEAM` e `ACCESS_AUD`).

A coleta no site publicado é ligada por `analyticsEndpoint`, no `hugo.toml` da
raiz. Falta incluir no site o aviso de consentimento e a página de privacidade.
