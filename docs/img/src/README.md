# Imagens do README

Cada `docs/img/<nome>.webp` é um HTML daqui renderizado em 2x.

```sh
cd docs/img/src
./render.sh banner.html 1600 600 /tmp/banner.png      # largura altura em px CSS
cwebp -q 84 -m 6 /tmp/banner.png -o ../banner.webp
```

| HTML | Tamanho (px CSS) |
|---|---|
| `banner.html` | 1600×600 |
| `conversa.html` | 1600×600 |
| `como-funciona.html` | 1600×620 |
| `entregas.html` | 1600×660 |
| `arquitetura.html` | 1600×640 |

Regra: no GitHub as imagens aparecem com ~830 px de largura. Nada de texto pra ler dentro delas; no máximo um rótulo curto e grande. A explicação fica no README.

As fontes e fotos vêm de `public/assets/` (MEDIO VINTAGE, logo da capivara, raios, fotos). Negócios, fotos e valores são ilustrativos.
