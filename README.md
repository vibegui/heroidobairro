<p align="center"><img src="docs/img/banner.webp" alt="Herói do Bairro: seu bairro precisa de você." width="100%"></p>

<div align="center">

# 🦸 Herói do Bairro

**Um agente de WhatsApp que transforma quem conhece o bairro no herói do comércio local.**

[![Quero ser o herói do meu bairro](https://img.shields.io/badge/Quero_ser_o_herói_do_meu_bairro-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/5521923696556)
[![heroidobairro.com.br](https://img.shields.io/badge/heroidobairro.com.br-111111?style=for-the-badge)](https://heroidobairro.com.br)

📱 **WhatsApp: [+55 21 92369-6556](https://wa.me/5521923696556?text=Quero%20ser%20her%C3%B3i%20do%20meu%20bairro!)**

<sub>Feito em um dia no **Builders Day Rio 2026** (1565 × Taicor) · 28 de novembro</sub>

</div>

| **Time** | Herói do Bairro |
|:--|:--|
| **Integrantes** | Guilherme Rodrigues ([@vibegui](https://github.com/vibegui)) · Guilherme Tavano ([@guitavano](https://github.com/guitavano)) · Rafael Valls ([@rafavalls](https://github.com/rafavalls)) |
| **Trilha** | Aberta |
| **Deploy** | WhatsApp [+55 21 92369-6556](https://wa.me/5521923696556) · landing [heroidobairro.com.br](https://heroidobairro.com.br) |

---

## 🧪 Teste você

No celular ou no [WhatsApp Web](https://web.whatsapp.com), sem cadastro. Todo número novo ganha 10 créditos, então não precisa pagar nada.

Mande **"Quero ser herói do meu bairro!"** para o **[+55 21 92369-6556](https://wa.me/5521923696556?text=Quero%20ser%20her%C3%B3i%20do%20meu%20bairro!)** e depois um CEP (por exemplo `22021-001`), a sua localização ou o nome do bairro. Escolha um dos negócios que o agente mostrar e, em poucos segundos, ele manda o link do site no ar e, logo depois, a proposta em PDF pra mostrar pro dono. Mande `kit` para ver como vender.

O admin (conversas, sites, créditos, pagamentos) é um MCP App no deco.chat. O acesso de demonstração vai aos jurados por canal privado.

---

## 🎯 O problema

Toda rua tem uma loja que ninguém acha na internet. A padaria com o melhor pão na chapa do bairro, o restaurante de frente pro mar sem cardápio online, o salão que ainda marca horário num caderno. E quase toda rua tem alguém que usa IA todo dia e ainda não ganhou um real com ela.

**Quem tem a dor (o nosso usuário): o herói.** Jovem, usa IA todo dia, quer renda extra e não sabe como começar.
<!-- TODO: um herói de verdade com nome (alguém que vocês conhecem) + 1 número com fonte: ex. % de pequenos negócios sem site no Brasil -->

**Quem ganha junto: o dono da loja da esquina.** Tem cliente fiel, nota boa no Google e nenhuma presença na internet. Nunca vai abrir uma IA sozinho: falta tempo, paciência e confiança. Perde cliente todo dia porque ninguém o encontra.

## 💡 A solução

Você manda o seu CEP no WhatsApp, o agente acha quem precisa de ajuda e monta a solução, e você atravessa a rua com ela pronta no celular. Você não chega com uma proposta. **Você chega com o site no ar.**

<p align="center"><img src="docs/img/como-funciona.webp" alt="Quatro fotos: um celular na calçada (CEP), um restaurante na orla (raio-x), o site pronto (site) e um jovem sorrindo com o celular (Pix)." width="100%"></p>

1. **CEP.** Você manda o CEP, a localização ou o bairro pelo WhatsApp. Sem app, sem cadastro, em qualquer lugar do Brasil.
2. **Raio-x.** O agente acha os negócios perto de você (priorizando quem não tem site), confere site e Instagram, olha a identidade visual pelas fotos e lê as avaliações do Google.
3. **Site.** Você escolhe quem quer ajudar. O site sai pronto e no ar, em modo prévia. **Quem decide é sempre você.**
4. **Proposta.** Junto com o site chega um PDF pronto pro dono: o site no celular, o que ele tem, os concorrentes do mesmo ramo por perto que já estão na internet, por que agora e o preço. Com `kit`, o roteiro de venda. Vai lá, mostra a proposta e combina. **O dono paga você direto, no seu Pix.** O Herói do Bairro só cobra os créditos de geração.

<p align="center"><img src="docs/img/conversa.webp" alt="Três telas do WhatsApp com o Herói do Bairro: o pedido e o CEP, o card da Brisa de Copa sem site, e o site no ar com o Pix de R$ 350 recebido." width="100%"></p>

<sub>Telas ilustrativas. Na conversa real, cada resposta é gerada na hora a partir do lugar que você mandar: nada é fixo no código.</sub>

---

## 🏗️ Arquitetura técnica

<p align="center"><img src="docs/img/arquitetura.webp" alt="Arquitetura: WhatsApp (via Tyxter, Pix AbacatePay) e o navegador falam com um único Cloudflare Worker em Hono (agente, raio-x, gerador de site, proposta, coach, créditos; D1, R2 e Browser Rendering), que usa OpenRouter com Claude, Google Places, OpenStreetMap e Apify." width="100%"></p>

Tudo roda num **único Cloudflare Worker**, sem servidor para manter.

### Engenharia

- **Webhook de produção.** Assinatura verificada (fecha sem o segredo), responde rápido e trabalha em `waitUntil` (a Tyxter dá 10 s), dedupe por id do evento (entrega at-least-once).
- **Créditos sem furo.** Ledger no D1 (saldo = soma), gasto em **um INSERT…SELECT atômico** que falha no zero, crédito do Pix concedido uma vez por pagamento, reembolso se a publicação falhar.
- **Nada quebra porque um fornecedor caiu.** Sem Google, a busca usa o OpenStreetMap (com espelhos em corrida). Sem modelo, o raio-x sai em texto simples e o site sai de um template por categoria. Sem Apify, o raio-x segue sem o Instagram.
- **Dado ruim não vira resposta.** Papo não vira endereço: o geocoding exige uma palavra do texto no resultado. A busca por nome exige uma palavra distintiva em comum. Listagens a 0 m (sem endereço próprio) são descartadas. Um toque numa lista antiga não é confundido com a atual.
- **Site seguro e editável.** Seções com variantes tipadas (formato deco blocks) e tema em variáveis CSS, com contraste corrigido em código. O bloco livre tem o HTML sanitizado (sem script, handlers ou iframes fora do Maps) e o CSS com escopo.
- **Admin fechado por padrão.** `/mcp` só abre com o JWT do deco.chat de um e-mail admin ou com token.
- **71 testes** (`bun test`) e typecheck (`bun run check`), os dois verdes.

---

## 📦 O que veio pronto (não foi feito no dia)

Todo o código deste repositório foi escrito em 28/11/2026, a partir das 11h ([histórico de commits](https://github.com/vibegui/heroidobairro/commits/main)). Veio de fora:

| | O que usamos |
|---|---|
| **Bibliotecas** | [Hono](https://hono.dev), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Zod](https://zod.dev), `@cloudflare/puppeteer`, Wrangler, TypeScript, Bun |
| **Infra** | Cloudflare Workers, D1, R2, Browser Rendering (o PDF) e DNS |
| **WhatsApp e Pix** | [Tyxter](https://tyxter.com) (WhatsApp Cloud API e Payments), [AbacatePay](https://abacatepay.com) (Pix) |
| **Modelos** | Claude Opus 5.5 e Haiku 5.5, via [OpenRouter](https://openrouter.ai) |
| **Dados** | Google Places API (New), OpenStreetMap (Overpass e Nominatim), [Apify](https://apify.com) |
| **Fontes** | Google Fonts e MEDIO VINTAGE (`public/assets/fonts`) |
| **Mídia** | Imagens do README e da landing geradas com IA no dia; jingle feito no [Suno](https://suno.com) no dia ([`demo/`](demo/README.md)) |

**Dados e combinados.**
- **Negócios** vêm da API oficial do Google Places ou do OpenStreetMap (dado aberto). Só dado público de negócio.
- **Instagram:** usamos o Apify para ler o perfil **público** do negócio (seguidores, posts, último post).
- **Dado pessoal:** o único é o número de WhatsApp de quem fala com o agente, guardado para manter a conversa e os créditos.

## 🛠️ Como a IA foi usada para construir

- **Três pessoas, vários agentes em paralelo.** Cada integrante tocou frentes separadas (WhatsApp e agente, gerador de site, raio-x, créditos e Pix, landing) com Claude Code, vários agentes em paralelo em workspaces isolados, um branch e um PR por frente: 30 PRs no dia.
- **Uma sala no deco.chat** foi o canal do time e dos agentes: cada agente postava o que terminou, o que estava bloqueado e o link do PR, e os humanos decidiam por ali.
- **`AGENTS.md`** é o mapa do código que todo agente lê antes de mexer, e `bun run check && bun test` é a régua que todo PR passa.
- **Humano decide o que vai pro ar:** regras de negócio (preço, créditos, o que é fato e o que o modelo escreve) foram definidas por nós, e a conversa foi testada no WhatsApp de verdade.

---

## 🧰 Rodar localmente

```sh
bun install
cp .dev.vars.example .dev.vars   # preencha as chaves
bun run dev                      # http://localhost:8787 · /dev = conversa com o agente no navegador (DEV_CHAT=1)
bun run check && bun test        # os dois têm que ficar verdes
```

| Arquivo | O que faz |
|---|---|
| [`src/index.ts`](src/index.ts) | Rotas: landing, sites por subdomínio, `/tyxter/webhook`, `/mcp` |
| [`src/reply.ts`](src/reply.ts) | **O agente de conversa** e as ferramentas que ele chama |
| [`src/places.ts`](src/places.ts) | Busca por perto, por nome e por tipo (Google Places / OSM) |
| [`src/raiox.ts`](src/raiox.ts) | Raio-x: identidade, site, Instagram e avaliações |
| [`src/pick.ts`](src/pick.ts) | A escolha na lista → dados do site |
| [`src/site/`](src/site) | Gerador de sites: seções, tema, render e publicação no R2 |
| [`src/proposal.ts`](src/proposal.ts) | Proposta em PDF pro dono |
| [`src/sales.ts`](src/sales.ts) | Coach de vendas e deals |
| [`src/credits.ts`](src/credits.ts) | Créditos e Pix |
| [`src/location.ts`](src/location.ts) | Localização do WhatsApp e geocoding reverso |
| [`src/mcp.ts`](src/mcp.ts) · [`src/admin-ui.ts`](src/admin-ui.ts) | Servidor MCP e o admin |
| [`src/tyxter.ts`](src/tyxter.ts) · [`src/db.ts`](src/db.ts) | Cliente da Tyxter, schema e queries do D1 |

Deploy e secrets estão em [AGENTS.md](AGENTS.md).

<div align="center">
<br>

### Quem ainda não ganhou dinheiro com IA: o seu bairro precisa de você.

[![Mandar localização](https://img.shields.io/badge/Mandar_localização-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/5521923696556)

</div>
