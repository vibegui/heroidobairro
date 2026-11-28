<p align="center"><img src="docs/img/banner.webp" alt="Herói do Bairro: seu bairro precisa de você." width="100%"></p>

<div align="center">

# 🦸 Herói do Bairro

**Um agente de WhatsApp que transforma quem conhece o bairro no herói do comércio local.**

[![Quero ser o herói do meu bairro](https://img.shields.io/badge/Quero_ser_o_herói_do_meu_bairro-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/5521923696556)
[![heroidobairro.com.br](https://img.shields.io/badge/heroidobairro.com.br-111111?style=for-the-badge)](https://heroidobairro.com.br)

📱 **WhatsApp: [+55 21 92369-6556](https://wa.me/5521923696556?text=Quero%20ser%20her%C3%B3i%20do%20meu%20bairro!)**

<sub>Feito em um dia no **Builders Day Rio 2026** (1565 × Taicor) · 28 de novembro</sub>

</div>

---

Toda rua tem uma loja que ninguém acha na internet. A padaria com o melhor pão na chapa do bairro, o restaurante de frente pro mar sem cardápio online, o salão que ainda marca horário num caderno. E quase toda rua tem alguém que usa IA todo dia e ainda não ganhou um real com ela.

O Herói do Bairro junta os dois. Você manda o seu CEP no WhatsApp, a IA acha quem precisa de ajuda e monta a solução, e você atravessa a rua com ela pronta no celular. Você não chega com uma proposta. **Você chega com o site no ar.**

## 💡 Como funciona

<p align="center"><img src="docs/img/como-funciona.webp" alt="Quatro fotos: um celular na calçada (CEP), um restaurante na orla (raio-x), o site pronto (site) e um jovem sorrindo com o celular (Pix)." width="100%"></p>

1. **CEP.** Você manda o CEP ou a localização pelo WhatsApp. Sem app, sem cadastro, em qualquer bairro do Brasil.
2. **Raio-x.** O agente acha os negócios perto de você, confere se têm site e Instagram e lê as avaliações do Google pra entender o que os clientes pedem.
3. **Site.** Você escolhe quem quer ajudar e diz "faz". A solução sai pronta e no ar em minutos. Quem decide é sempre você.
4. **Pix.** Você recebe o preço sugerido e uma mensagem pronta pro dono, vai lá, mostra no celular e combina o valor. O que o dono paga é seu.

O trabalho pesado fica com a IA. A conversa com o dono, a venda e o mérito ficam com você.

## 💬 Como é na prática

<p align="center"><img src="docs/img/conversa.webp" alt="Três telas do WhatsApp com o Herói do Bairro: o pedido e o CEP, o card da Brisa de Copa sem site, e o site no ar com o Pix de R$ 350 recebido." width="100%"></p>

Uma conversa de verdade é curta assim:

1. Você escreve **"Quero ser herói do meu bairro!"** e manda o CEP **22021-001**.
2. O agente responde que achou a Av. Atlântica, em Copacabana, e manda um raio-x de cada negócio por perto: identidade visual, site, Instagram, avaliações e a oportunidade.
3. Um deles é a **Brisa de Copa**, um restaurante italiano a 10 m: nota 4,4 com 400 avaliações, nenhum site e clientes reclamando que os preços não são claros. A oportunidade é um cardápio online com preços.
4. Você responde **"Faz o da Brisa"**. O site vai pro ar em `brisa-de-copa.heroidobairro.com.br`, junto com o preço sugerido (**R$ 350**) e a mensagem pronta pro dono.
5. Você passa lá, mostra no celular e fecha. O Pix cai na sua conta.

<sub>Exemplo ilustrativo (negócio, fotos e valores). Cada conversa é gerada na hora, a partir do lugar que você mandar.</sub>

## 🛠️ O que o herói entrega

<p align="center"><img src="docs/img/entregas.webp" alt="Quatro exemplos: o logo carimbado numa sacola de padaria, o site no celular, um post de Instagram e uma agenda de encomendas." width="100%"></p>

Cada negócio precisa de uma coisa diferente, e o raio-x mostra qual. São quatro tipos de entrega:

| Entrega | O que é | Preço sugerido |
|---|---|---|
| 🎨 **Identidade visual** | Logo, cores e tipografia pra loja que só tem a placa da fachada. | a partir de R$ 100 |
| 🌐 **Site** | Endereço, horário, fotos, cardápio e botão de WhatsApp, no ar em minutos. | a partir de R$ 150 |
| 📣 **Posts da semana** | Arte e legenda prontas pro Instagram da loja. | a partir de R$ 150 |
| ⚙️ **Sistema simples** | Agenda, pedidos ou encomendas, escolhido a partir do que os clientes reclamam no Google. | a partir de R$ 300 |

O valor final você combina com o dono.

## 🌱 Por que existe

Todo bairro tem dois vizinhos que ainda não se conhecem.

<table>
<tr>
<td width="50%" valign="top">

### 🦸 Você, o herói

Usa IA todo dia e ainda não ganhou um real com ela. Pra conseguir cliente sozinho, teria que abrir o Maps, caçar loja sem site, montar proposta e ir lá conversar. São horas por proposta, e a maioria não fecha.

</td>
<td width="50%" valign="top">

### 🏪 O dono da loja da esquina

Tem cliente fiel, nota boa no Google e nenhuma presença na internet. Nunca vai abrir uma IA sozinho: falta tempo, paciência e confiança. Perde cliente todo dia porque ninguém o encontra.

</td>
</tr>
</table>

**O Herói do Bairro apresenta os dois.** Você ganha renda e vira empreendedor, o dono ganha clientes, e o dinheiro fica no bairro. O seu primeiro cliente está a poucos quarteirões de casa.

## ⚙️ Por dentro

```mermaid
flowchart LR
    A["🦸 Você manda<br/>a localização"] --> B["🔎 Busca em 3 km<br/>(dado aberto)"]
    B --> C["🩺 Diagnóstico<br/>do que falta"]
    C --> D{"🦸 Você decide:<br/>faço?"}
    D -- "sim" --> E["🛠️ Gera o site"]
    E --> F["☁️ Publica na<br/>Cloudflare"]
    F --> G["✅ Confere o link"]
    G --> H["🦸 Você recebe link,<br/>preço e mensagem<br/>e vai vender"]
    D -- "outro" --> C
```

O agente busca, avalia, constrói, publica e confere o próprio trabalho, mas **para e te chama na hora de decidir**. Cada passo fica registrado num log, com o que ele consultou e por quê.

### Os combinados

- **Sem scraping.** Os negócios vêm de dado aberto (OpenStreetMap/Overpass) ou da API oficial do Google Places.
- **Só dado público de negócio.** Nenhum dado pessoal.
- **Prévia até o dono comprar.** Todo site gerado sai com a faixa *"prévia feita pelo Herói do Bairro"* e `noindex`. Só vira oficial quando o dono compra de você.
- **Nada fixo no código.** O lugar pode ser qualquer um: é por isso que, na demo, quem escolhe é o júri.

## 🚦 Onde estamos

| | |
|---|---|
| ✅ | Número de WhatsApp no ar, com webhook assinado e conversas salvas |
| ✅ | Admin como MCP App: lista de conversas, histórico e envio de mensagem |
| 🚧 | Agente: busca em 3 km + diagnóstico |
| 🚧 | Gerador de site (seções deco, uma chamada de IA, prévia `noindex` no R2, `<slug>.heroidobairro.com.br`) pronto como MCP `generate_site`; falta ligar no WhatsApp + preço e mensagem de venda |
| ✅ | Landing em [`public/`](public/index.html), servida pelo próprio Worker |
| 🚧 | Domínio [heroidobairro.com.br](https://heroidobairro.com.br) apontando pro Worker |
| 🔭 | **Próximo passo:** o dono posta o problema dele com preço, e qualquer herói com duas horas livres pega. Um marketplace de bicos de IA no bairro. |

---

## 🧰 Para quem vai mexer no código

<p align="center"><img src="docs/img/arquitetura.webp" alt="Arquitetura: WhatsApp e deco.chat ligados a um único Worker (agente, sites, D1, R2), que fala com Places/OSM e OpenRouter e serve o site da loja." width="100%"></p>

Tudo roda num único Cloudflare Worker, feito com [Hono](https://hono.dev):

- **WhatsApp.** As mensagens chegam pela [Tyxter](https://tyxter.com) num webhook assinado (`/tyxter/webhook`), ficam salvas no D1 e são respondidas pelo agente em [`src/reply.ts`](src/reply.ts).
- **Agente e raio-x.** Os negócios vêm do Google Places e do OpenStreetMap. O raio-x de cada um e as respostas do agente usam um modelo via OpenRouter.
- **Sites.** O gerador monta seções e conteúdo e grava HTML estático no R2. Cada site sai em `<slug>.heroidobairro.com.br`, servido pelo próprio Worker, como prévia `noindex` até o dono comprar.
- **Créditos e Pix.** Pix copia e cola pela API de pagamentos da Tyxter (AbacatePay), confirmado pelo webhook da Tyxter.
- **Admin.** Um MCP App em `/mcp`, aberto dentro do deco.chat com login por JWT: conversas, sites, créditos e pagamentos.

```sh
bun install
cp .dev.vars.example .dev.vars   # preencha
bun run dev                      # http://localhost:8787
bun run check && bun test        # os dois têm que ficar verdes
```

| Arquivo | O que faz |
|---|---|
| [`public/index.html`](public/index.html) | A landing |
| [`src/index.ts`](src/index.ts) | Rotas: `/`, `/health`, `/tyxter/webhook`, `/mcp` |
| [`src/reply.ts`](src/reply.ts) | **O agente:** `reply(text, history)` |
| [`src/tyxter.ts`](src/tyxter.ts) | Cliente da Tyxter, verificação de assinatura |
| [`src/db.ts`](src/db.ts) | Schema e queries do D1 |
| [`src/mcp.ts`](src/mcp.ts) | Servidor MCP e a interface do admin |

Deploy e secrets estão em [AGENTS.md](AGENTS.md).

## Time

**Gui** · **Tavano** · **Valls**, e os Claudes de cada um.

<div align="center">
<br>

### Quem ainda não ganhou dinheiro com IA: o seu bairro precisa de você.

[![Mandar localização](https://img.shields.io/badge/Mandar_localização-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/5521923696556)

</div>
