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
| `conversa.html` | 1600×1060 |
| `como-funciona.html` | 1600×690 |
| `entregas.html` | 1600×820 |
| `arquitetura.html` | 1600×700 |

As fontes e fotos vêm de `public/assets/` (MEDIO VINTAGE, logo da capivara, raios, fotos). Negócios, fotos e valores são ilustrativos.
