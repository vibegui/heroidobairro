# Impeccable: auditoria dos componentes do site gerado

Impeccable (impeccable.style) é um conjunto de regras de design para agentes: um piso de ofício (sem eyebrow, sem card como estrutura, sem ícone de glifo, contraste, tamanho máximo de display), uma calibração contra os padrões de "cara de IA" e um detector que roda no HTML. Aqui ele serviu de checklist para a geral em `src/site` (modo Persuade, com o produto descrito em PRODUCT.md) e de detector no HTML renderizado das 10 lojas do lab.

## O que a auditoria encontrou e o que mudou

| Área | Antes | Depois | Commit |
|---|---|---|---|
| Espaçamento | valores soltos por seção | uma escala `--s1..--s10`, um gutter, `--sec-y` | #27 |
| Ícones | pin invisível, WhatsApp quebrado, emoji como ícone | SVG de traço único em `ui.tsx`, `currentColor`; `icon` saiu do schema | #27 |
| Hero | faixa grande antes do nome | nome, tipo e bairro, frase, botões, aberto agora e endereço na primeira dobra; texto numa coluna à esquerda, degradê só atrás dele; no mobile a foto vai em cima | #27, 661af41 |
| Header | inicial "B", bloco de CTA pesado | nome discreto, botão com contorno; logo da loja num quadro de 40 px | #27, #39 |
| Avaliações | estrelas e nota em destaque | citações primeiro, linha "4,4 · 400 avaliações no Google" | #27 |
| Onde fica | endereço repetido, mapa com overlay | endereço uma vez, tabela com hoje marcado, "12h à meia-noite", mapa estático | #27 |
| Eyebrows | em todas as seções | nenhum; só tipo e bairro no hero | #27 |
| Texto | títulos fofos, pergunta retórica, travessão | títulos funcionais; o prompt proíbe travessão, ~, setas, emoji, exclamação, pergunta retórica e frase espelhada; o `tidy()` limpa o que escapar | #39 |
| Contraste | rodapé na cor da marca 4,1:1; preço do delicado 4,1:1 | acima de 4,5:1 | ab680f2 |

## Detector (rodada final, 10 lojas)

Avisos que ficaram, e por quê:
- **cream-palette:** o papel quente vem da personalidade (clássico, boteco, feira), e o fundo leva um toque da cor da marca. É escolha da personalidade, não reflexo.
- **overused-font (Inter, Fraunces, Instrument Serif):** estão na lista curta de cada personalidade. Trocar a lista é outra rodada.
- **repeating-stripes-gradient:** a faixa amarela de prévia do Herói (marca do produto) e o toldo do boteco (6 px). Ficam de propósito.
- **hard-offset-shadow (oficina, mínima):** é a assinatura da personalidade moderno.
- **tight-leading:** só nos títulos grandes (1,04 a 1,2).
- **low-contrast no hero do Zeca:** falso positivo. O texto branco fica sobre a foto com degradê, e o detector estático não vê a imagem.

Emoji nas 10 páginas: nenhum.

## Verificação
- Primeira dobra conferida em 1440×900, 1280×800 e 390×844 para Brisa, Zeca e Lamego. Botões, "aberto agora" e endereço ficam sempre visíveis, sem overflow horizontal e sem pageerror.
- Shots: `scratchpad/impeccable-shots/before` (antes), `r6` e `r7` (depois), `marca` (logos).
