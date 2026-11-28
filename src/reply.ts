import type { Message } from "./db.ts";

/**
 * THE agent. Given the inbound text and the conversation so far (oldest first,
 * including this message), return what to send back — or null to stay silent.
 * Placeholder echo; swap in an LLM call here.
 */
export async function reply(text: string, _history: Message[]): Promise<string | null> {
	return `Recebi: ${text}`;
}
