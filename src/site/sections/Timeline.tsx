/** @titleBy title */
export interface Step {
	/** @title Quando (ano ou etapa; só se estiver nos dados) */
	when?: string;
	/** @title Título */
	title: string;
	/**
	 * @title Texto
	 * @format textarea
	 */
	text?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "line" | "steps" | "years";
	/** @title Título */
	title?: string;
	/** @title Marcos (da história contada pelo dono) ou passos (como pedir) */
	items: Step[];
}

/**
 * A sequence where the order carries meaning. line (the house's story as a vertical rule with dots;
 * only from the owner's own words, years included) · years (the year huge beside each milestone) ·
 * steps (how it works, numbered 1-2-3, e.g. "Mande a foto", "Receba o orçamento"). generate.ts drops
 * any item with a number that isn't in the data.
 */
export default function Timeline({ variant = "line", title, items }: Props) {
	const xs = (items ?? []).filter((x) => x?.title).slice(0, 6);
	if (xs.length < 2) return "";
	title ||= variant === "steps" ? "Como funciona" : "A história";
	return (
		<section id="historia" class={`sec tl tl-${variant}`}>
			<div class="wrap">
				<h2>{title}</h2>
				<ol class="tl-items">
					{xs.map((x, i) => (
						<li>
							<span class="tl-when" aria-hidden={variant === "steps" ? "true" : undefined}>
								{variant === "steps" ? String(i + 1) : x.when}
							</span>
							<div class="tl-body">
								<h3>{x.title}</h3>
								{x.text && <p>{x.text}</p>}
							</div>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

export const css = `
.tl-items{list-style:none;margin:0;padding:0;display:grid}
.tl-body p{margin:var(--s2) 0 0;max-width:52ch;color:var(--muted)}
.tl-when:empty{display:none}
.tl-line .tl-items{max-width:760px;gap:0}
.tl-line li{position:relative;display:grid;gap:var(--s1);padding:0 0 var(--s6) var(--s6);border-left:2px solid var(--line-strong)}
.tl-line li:last-child{padding-bottom:0;border-left-color:transparent}
.tl-line li::before{content:"";position:absolute;left:-8px;top:4px;width:14px;height:14px;border-radius:50%;background:var(--primary);box-shadow:0 0 0 4px var(--bg)}
.tl-line .tl-when{font:700 14px/1.3 var(--font-body);color:var(--primary-ink);letter-spacing:.02em}
.tl-years .tl-items{gap:0;border-top:2px solid var(--text)}
.tl-years li{display:grid;gap:var(--s2) var(--s6);padding:var(--s5) 0;border-bottom:1px solid var(--line-strong)}
.tl-years .tl-when{font:var(--h-w) clamp(48px,8vw,104px)/.9 var(--font-heading);letter-spacing:var(--h-tr);color:var(--primary-ink);font-variant-numeric:tabular-nums}
.tl-steps .tl-items{gap:var(--s6);grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));counter-reset:tl}
.tl-steps li{display:grid;align-content:start;gap:var(--s3);padding-top:var(--s4);border-top:3px solid var(--text)}
.tl-steps .tl-when{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:var(--primary);color:var(--primary-contrast);font:var(--h-w) 26px/1 var(--font-heading)}
@media (min-width:860px){.tl-years li{grid-template-columns:minmax(0,1fr) minmax(0,2fr);align-items:baseline}}
`;
