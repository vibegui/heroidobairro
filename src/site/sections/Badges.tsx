export interface Props {
	/** @title Variação */
	variant?: "row" | "stamps" | "tags";
	/** @title Selos (fatos curtos: "Nota 4,7 no Google", "Aberto 24 horas", "Pedido no WhatsApp") */
	items: string[];
}

/**
 * A row of short proofs as seals, between sections. Facts only (generate.ts adds the ones it can
 * prove: rating, 24 hours, WhatsApp; the model's items lose any number not in the data).
 * row (outlined pills on a rule) · stamps (round rubber stamps, tilted, in the brand ink) · tags
 * (price-tag shapes with a hole, like the labels on a feira stall).
 */
export default function Badges({ variant = "row", items }: Props) {
	const xs = (items ?? []).map((x) => x?.trim()).filter(Boolean).slice(0, 5);
	if (xs.length < 2) return "";
	return (
		<section class={`bd bd-${variant}`} aria-label="Destaques">
			<ul class="wrap bd-items">
				{xs.map((x) => (
					<li>{x}</li>
				))}
			</ul>
		</section>
	);
}

export const css = `
.bd{padding:var(--s6) 0}
.bd-items{list-style:none;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:var(--s3) var(--s4);margin-block:0}
.bd-items li{font:700 15px/1.2 var(--font-body)}
.bd-row .bd-items{padding-block:var(--s4);border-block:1px solid var(--line)}
.bd-row li{display:inline-flex;align-items:center;min-height:40px;padding:0 var(--s4);border:1.5px solid var(--line-strong);border-radius:999px}
.bd-stamps .bd-items{gap:var(--s5)}
.bd-stamps li{display:grid;place-items:center;width:132px;aspect-ratio:1;padding:var(--s3);border:2.5px dashed var(--primary-ink);border-radius:50%;color:var(--primary-ink);text-align:center;font-size:13px;letter-spacing:.04em;text-transform:uppercase;rotate:-8deg}
.bd-stamps li:nth-child(2n){rotate:6deg;border-style:solid;outline:1.5px solid var(--primary-ink);outline-offset:-8px}
.bd-tags li{position:relative;display:inline-flex;align-items:center;min-height:44px;padding:0 var(--s4) 0 calc(var(--s4) + 14px);background:var(--accent);color:var(--accent-contrast);clip-path:polygon(16px 0,100% 0,100% 100%,16px 100%,0 50%);rotate:-2deg}
.bd-tags li:nth-child(2n){rotate:2deg;background:var(--primary);color:var(--primary-contrast)}
.bd-tags li::before{content:"";position:absolute;left:12px;top:50%;width:7px;height:7px;translate:0 -50%;border-radius:50%;background:var(--bg)}
`;
