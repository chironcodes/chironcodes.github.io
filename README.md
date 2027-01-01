# chironcodes.github.io

Código-fonte do site pessoal, feito com [Hugo](https://gohugo.io) e o tema
[hello-friend-ng](https://github.com/rhazdon/hugo-theme-hello-friend-ng).

## Rodar localmente

Requer Hugo e [Dart Sass](https://sass-lang.com/install) (`sass` no PATH), nas
versões indicadas em `.github/workflows/site.yml`.

```bash
git clone --recurse-submodules git@github.com:chironcodes/chironcodes.github.io.git
cd chironcodes.github.io
hugo server
```

Abra http://localhost:1313.

## Editar

| O quê | Onde |
|---|---|
| Nome, frase da home, links sociais, menu | `hugo.toml` |
| Página About | `content/about.md` |
| Posts | `hugo new content blog/meu-post.md` |
| Ícones e imagem de compartilhamento | `static/` |

O tema fica fixado em um commit de 2022, que corresponde ao visual do site.
`layouts/` sobrescreve os templates do tema que não funcionam no Hugo atual
(`partials/head.html` e `posts/single.html`, este sem os comentários Disqus e
Commento) ou tinham link quebrado (`404.html`).

## Publicar

Trabalhe na `develop`: cada push compila o site e guarda o resultado no artefato
`site-preview`. O merge na `main` publica no GitHub Pages.
