# heroidobairro.com.br

Herói do Bairro: agente no WhatsApp que acha os negócios do seu bairro sem presença digital e monta a solução pronta pra você vender. Feito no Builders Day Rio (1565 × Taicor), 28/nov/2026.

A WhatsApp agent on one Cloudflare Worker. Messages arrive through [Tyxter](https://tyxter.com), get stored in D1, and are answered by `reply()` in `src/reply.ts` (an echo for now). The admin view is an MCP App served at `/mcp`: list conversations, read a thread, send a message.

```sh
bun install && bun run dev    # local
bun run check && bun test
```

See [AGENTS.md](AGENTS.md) for the deploy steps and secrets.
