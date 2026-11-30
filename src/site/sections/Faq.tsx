/** @titleBy q */
export interface Item {
	/** @title Pergunta */
	q: string;
	/**
	 * @title Resposta
	 * @format textarea
	 */
	a: string;
}

export interface Props {
	/** @title Variação */
	variant?: "accordion" | "columns" | "chat";
	/** @title Título */
	title?: string;
	/** @title Perguntas (as respostas vêm dos dados: horário, endereço, contato) */
	items: Item[];
}

/**
 * Questions people really ask before coming, answered from the data only (generate.ts writes the
 * answers from the hours, the address and the contact; the model may add some only from the owner's
 * own words). accordion (details/summary, no JS, the first one open) · columns (all open, two
 * columns, question in the heading face) · chat (the question as the customer's WhatsApp bubble, the
 * answer as the shop's).
 */
export default function Faq({ variant = "accordion", title = "Perguntas", items }: Props) {
	const xs = (items ?? []).filter((x) => x?.q && x?.a).slice(0, 8);
	if (!xs.length) return "";
	const body =
		variant === "chat" ? (
			<ol class="fq-thread">
				{xs.map((x) => (
					<li>
						<p class="fq-ask">{x.q}</p>
						<p class="fq-ans">{x.a}</p>
					</li>
				))}
			</ol>
		) : variant === "columns" ? (
			<dl class="fq-cols">
				{xs.map((x) => (
					<div>
						<dt>{x.q}</dt>
						<dd>{x.a}</dd>
					</div>
				))}
			</dl>
		) : (
			<div class="fq-acc">
				{xs.map((x, i) => (
					<details open={i === 0}>
						<summary>{x.q}</summary>
						<p>{x.a}</p>
					</details>
				))}
			</div>
		);
	return (
		<section id="perguntas" class={`sec fq fq-${variant}`}>
			<div class="wrap fq-in">
				<h2>{title}</h2>
				{body}
			</div>
		</section>
	);
}

export const css = `
.fq-acc{max-width:820px;border-top:1px solid var(--line-strong)}
.fq-acc details{border-bottom:1px solid var(--line-strong)}
.fq-acc summary{display:flex;align-items:center;justify-content:space-between;gap:var(--s4);min-height:56px;padding:var(--s3) 0;cursor:pointer;list-style:none;font:var(--h-w) clamp(19px,2vw,23px)/1.3 var(--font-heading);letter-spacing:var(--h-tr)}
.fq-acc summary::-webkit-details-marker{display:none}
.fq-acc summary::after{content:"";flex:none;width:12px;height:12px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;rotate:45deg;translate:0 -3px;transition:rotate .3s cubic-bezier(.2,.8,.2,1)}
.fq-acc details[open] summary::after{rotate:225deg;translate:0 3px}
.fq-acc details p{margin:0;padding:0 0 var(--s5);max-width:60ch;color:var(--muted)}
.fq-cols{display:grid;gap:var(--s6) var(--s8);margin:0}
.fq-cols dt{font:var(--h-w) clamp(20px,2vw,24px)/1.25 var(--font-heading);letter-spacing:var(--h-tr)}
.fq-cols dd{margin:var(--s2) 0 0;color:var(--muted);max-width:46ch}
.fq-thread{list-style:none;display:grid;gap:var(--s5);max-width:680px;margin:0;padding:var(--s5);border-radius:var(--card-r);background:var(--tint)}
.fq-thread li{display:grid;gap:var(--s2)}
.fq-thread p{margin:0;max-width:82%;padding:var(--s2) var(--s3);border-radius:16px;font-size:16px;line-height:1.45;box-shadow:0 1px 0 var(--line)}
.fq-ask{justify-self:end;background:var(--primary);color:var(--primary-contrast);border-bottom-right-radius:4px}
.fq-ans{justify-self:start;background:var(--surface);color:var(--text);border-bottom-left-radius:4px}
@media (min-width:860px){.fq-cols{grid-template-columns:1fr 1fr}.fq-columns .fq-in,.fq-accordion .fq-in,.fq-chat .fq-in{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.6fr);gap:var(--s8);align-items:start}.fq-columns .fq-cols{grid-template-columns:1fr}.fq-thread{padding:var(--s6)}}
@media (min-width:1100px){.fq-columns .fq-cols{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.fq-acc summary::after{transition:none}}
`;
