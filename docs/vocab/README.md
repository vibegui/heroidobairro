# Vocabulário visual dos sites

Nota de pesquisa por trás das 17 direções de arte (`src/site/personality.ts`) e da biblioteca de seções (`src/site/sections/`). Complementa `docs/site-refs.md`, que cobre as 7 primeiras.

## O que faz uma direção ser uma direção

Trocar a cor não cria um site novo. Olhando sites de comércio que têm cara própria (as referências de `docs/site-refs.md`, galerias do tipo SiteInspire e Awwwards na categoria restaurante e varejo) e a cultura gráfica de rua no Brasil, oito eixos separam um mundo visual de outro. Uma direção só existe quando muda pelo menos cinco deles ao mesmo tempo:

| Eixo | O que decide | Exemplos daqui |
|---|---|---|
| **Par tipográfico** | o contraste entre título e corpo (serifa didone × geométrica, slab de madeira × máquina de escrever, condensada × serifa de jornal) | azulejo: Bodoni Moda + Jost · cordel: Holtwood One SC + Courier Prime · jornal: Oswald + Source Serif 4 |
| **Grade** | de onde vem a estrutura da página: uma moldura central, colunas de jornal, um ingresso, o mapa da rua | frame, cover, ticket, map |
| **Densidade** | ar entre seções e quanto cabe numa dobra | jornal compacto, consultório e calçadão arejados |
| **Lógica de cor** | quanto da superfície é cor: contida (consultório), comprometida (jornal: vermelho e amarelo de tabloide), encharcada (tropicália: o papel É amarelo) | `palette` + `tint` + o CSS da direção |
| **Tratamento de imagem** | o que acontece com a foto do Google | cordel: preto e branco duro com `multiply`, como xilogravura · jornal: meio-tom levemente dessaturado · tropicália: borda grossa e canto redondo · type: a foto vira uma pílula dentro do nome |
| **Ornamento** | o que desenha a página quando não há foto | ladrilho de azulejo, fio duplo de cordel, raios de sol, ondas do calçadão de Copacabana, perfuração de ingresso |
| **Movimento** | pouco e com intenção: faixa que corre, neon que acende, acordeão que abre | sempre com `prefers-reduced-motion` |
| **Voz** | como o dono fala: manchete em terceira pessoa, verso de cordel, recepção de consultório | o campo `voice` de cada direção |

## Cultura gráfica de rua que virou direção

- **Azulejo português** (padarias e tascas portuguesas do Rio, Saúde, Centro). O painel de azulejo é modular: um ladrilho que gira e espelha forma faixas e molduras ([Porto: sistema tipográfico a partir de padrões de azulejo](https://recipp.ipp.pt/handle/10400.22/24091); [o azulejo como meio de design urbano](https://repositorio-aberto.up.pt/handle/10216/109376)). Virou: o ladrilho desenhado em CSS (círculo central, quartos de anel que se juntam entre ladrilhos, diagonais) como moldura do Hero, faixa (Divider `tiles`) e fundo da chamada; serviços como ladrilhos (`tiles`); didone azul sobre branco frio, nunca creme.
- **Cordel e xilogravura** (casas do Norte, feira de São Cristóvão, forró). O folheto é um sistema gráfico completo: papel barato colorido, título em tipo de madeira, xilogravura em preto chapado, moldura de fio ([Gilmar de Carvalho, a xilogravura incorporada pela editoração popular nordestina](https://repositorio.ufc.br/ri/bitstream/riufc/41875/1/1995_art_fgccarvalho.pdf); [500 capas de cordel como sistema de design](https://www.diariodepernambuco.com.br/viver/2026/10/11726110-designer-lanca-livro-que-ressalta-sofisticacao-da-xilogravura-em-mais-de-500-capas-de-cordel.html)). Virou: papel tingido pela cor da marca (cada site é um folheto de outra cor), foto em preto e branco duro com `multiply`, moldura dupla, corpo em máquina de escrever, voz com ritmo de verso.
- **Tropicália** (casas de suco, sorveterias, bares de samba, brechós). As capas de Rogério Duarte e da época: cor chapada, letra gorda desenhada, colagem ([Rogério Duarte como pilar gráfico do movimento](https://revistas.ucm.es/index.php/ARIS/article/view/66113); [as capas de Caetano e Gil, 1968](https://doaj.org/article/79bccc4bf70d4739b12de836877f7dd4)). Virou: o papel do site é amarelo-sol (estratégia encharcada), raios de sol no Hero, o nome de ponta a ponta com a foto em pílula entre as palavras, etiquetas penduradas, selos carimbados, botão redondo único de WhatsApp no celular.
- **Jornal de bairro e banca** (papelarias, mercadinhos, despachantes). Manchete condensada, fio duplo, lide, classificados em caixas, capitular. Virou: cabeçalho de jornal (`masthead`), Hero `cover`, serviços como classificados (`columns`), números da casa em linha de placar (`Stats`), cupom picotado (`Cta ticket`), barra de contato de ponta a ponta.
- **Calçadão** (quiosques, barracas, frutos do mar). As ondas de pedra portuguesa de Copacabana são a assinatura gráfica mais reconhecível do Rio. Virou: a onda desenhada em CSS (Divider `calcadao`), Hero que começa pelo mapa (em quiosque o "onde" é o produto), tira de filme nas fotos, depoimentos e chamada como conversa de WhatsApp.
- **Consultório** (clínicas, veterinários, pet shops, cursos). Não é rua, é a recepção: confiança vem de clareza. Virou: Hero como cartão de consulta (`ticket`: o canhoto traz nota, endereço e "aberto agora"), passos de como marcar (`Timeline steps`), equipe só com nomes que estão nos dados (`Team`), perguntas respondidas pelos dados (`Faq`), Atkinson Hyperlegible no corpo.

Ficaram de fora de propósito: pixo (lido como vandalismo pelo dono que vai comprar o site), rádio AM (não tem forma gráfica própria além do letreiro, que já existe) e chita como estampa de fundo (vira papel de parede e briga com a foto).

## Princípios

1. **Fato antes de enfeite, inclusive nas seções novas.** Stats, Faq, Badges: os números e as respostas saem dos dados em código (`generate.ts`, `ground()`). Timeline, Team e Schedule só existem com as palavras do dono (info, site antigo, bio) ou o que os depoimentos dizem, e todo número tem de estar nos dados.
2. **Uma direção, vários layouts.** Cada direção tem variantes alternativas e seções extras (`alts`); `grammarFor()` roda por nome do negócio, então duas padarias em azulejo não saem com a mesma página.
3. **Sem HTML custom.** O vocabulário cobre o que antes pedia o escape (`Custom`): agenda, perguntas, história, equipe, números, selos, divisórias. O prompt agora diz pra evitar o Custom.
4. **Sem JS novo.** Acordeão é `details`, carrossel é `scroll-snap`, ornamentos são gradientes CSS. Toda animação tem a versão parada.
5. **Painéis que pintam o próprio fundo protegem o próprio texto.** Quadro de letras, ingresso e quadro-negro forçam a cor do título e dos botões, porque as direções colorem `h1`/`h2` e o botão fantasma.
