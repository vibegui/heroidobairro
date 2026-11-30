/** @titleBy title */
export interface Service {
	/** @title Nome */
	title: string;
	/**
	 * @title Descrição
	 * @format textarea
	 */
	description?: string;
	/** @title Preço (ex.: R$ 25) */
	price?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "cards" | "list" | "icons" | "menu" | "big";
	/** @title Título */
	title?: string;
	/** @title Serviços */
	items: Service[];
}

/**
 * What they sell, typeset like a menu: no cards, no numbers, no icons. cards / icons (a grid of
 * items under hairlines) · list (rows, price on the right) · menu (dotted leaders, two columns; the
 * boteco personality turns it into a chalkboard) · big (each item set huge, as type you read from the
 * street, the description and price beside it). Looks finished with or without prices.
 */
export default function Services({ variant = "cards", title, items }: Props) {
	if (!items?.length) return "";
	const priced = items.some((s) => s.price);
	const layout = variant === "icons" ? "cards" : variant;
	title ||= layout === "menu" ? "Cardápio" : "Serviços";
	const long = items.length > 6 ? " sv-long" : "";
	if (layout === "menu")
		return (
			<section id="servicos" class={`sec sv sv-menu${priced ? "" : " sv-noprice"}${long}`}>
				<div class="wrap">
					<div class="sv-board">
						<h2>{title}</h2>
						<ul class="sv-items">
							{items.map((s) => (
								<li>
									<p class="sv-line">
										<b>{s.title}</b>
										{s.price && (
											<>
												<span class="sv-dots" aria-hidden="true" />
												<span class="sv-price">{s.price}</span>
											</>
										)}
									</p>
									{s.description && <p class="sv-desc">{s.description}</p>}
								</li>
							))}
						</ul>
					</div>
				</div>
			</section>
		);
	return (
		<section id="servicos" class={`sec sv sv-${layout}${priced ? "" : " sv-noprice"}${long}`}>
			<div class="wrap">
				<h2>{title}</h2>
				<ul class="sv-items">
					{items.map((s) => (
						<li>
							<div class="sv-text">
								<h3>{s.title}</h3>
								{s.description && <p>{s.description}</p>}
							</div>
							{s.price && <span class="sv-price">{s.price}</span>}
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

export const css = `
.sv-items{list-style:none;margin:0;padding:0}
.sv h3{overflow-wrap:anywhere}
.sv-text p{margin:var(--s2) 0 0;color:var(--muted);font-size:16px;max-width:46ch}
.sv-price{font:var(--h-w) clamp(18px,1.8vw,21px)/1.2 var(--font-heading);white-space:nowrap;font-variant-numeric:tabular-nums}
.sv-cards .sv-items{display:grid;gap:0 var(--s6);grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.sv-cards li{display:flex;flex-direction:column;gap:var(--s3);padding:var(--s5) 0 var(--s6);border-top:1px solid var(--line-strong)}
.sv-cards .sv-text{flex:1}
.sv-list .sv-items{max-width:920px}
.sv-list li{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:var(--s4);padding:var(--s5) 0;border-top:1px solid var(--line)}
.sv-list li:last-child{border-bottom:1px solid var(--line)}
.sv-list h3{font-size:clamp(21px,2.4vw,27px)}
.sv-long.sv-list .sv-items{max-width:none;display:grid;column-gap:var(--s7)}
.sv-big .sv-items{border-top:3px solid var(--text)}
.sv-big li{display:grid;gap:var(--s2) var(--s6);padding:var(--s4) 0 var(--s5);border-bottom:3px solid var(--text)}
.sv-big h3{font-size:clamp(30px,6vw,76px);line-height:.95;overflow-wrap:normal;hyphens:auto;letter-spacing:var(--h-tr);text-transform:var(--h-case);transition:color .3s cubic-bezier(.2,.8,.2,1)}
.sv-big li:hover h3{color:var(--primary-ink)}
.sv-big .sv-text{display:contents}
.sv-big .sv-text p{margin:0;font-size:17px;color:var(--text)}
.sv-big .sv-price{justify-self:start;padding:var(--s1) var(--s3);background:var(--accent);color:var(--accent-contrast);rotate:-3deg}
.sv-long.sv-big h3{font-size:clamp(26px,4.2vw,52px)}
.sv-board h2{margin-bottom:var(--s6)}
.sv-menu .sv-items{display:grid;gap:var(--s5) var(--s8)}
.sv-line{display:flex;align-items:baseline;gap:var(--s2);margin:0}
.sv-line b{font:var(--h-w) clamp(19px,1.9vw,22px)/1.25 var(--font-heading);letter-spacing:var(--h-tr);overflow-wrap:anywhere}
.sv-dots{flex:1;min-width:24px;border-bottom:1.5px dotted var(--line-strong);translate:0 -5px}
.sv-desc{margin:var(--s1) 0 0;color:var(--muted);font-size:15px;max-width:46ch}
@media (min-width:860px){.sv-big li{grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;align-items:end}.sv-big .sv-text p{padding-bottom:.6em}.sv-big .sv-price{align-self:end;margin-bottom:.6em}}
@media (prefers-reduced-motion:reduce){.sv-big h3{transition:none}}
@media (min-width:760px){.sv-menu .sv-items{grid-template-columns:1fr 1fr}.sv-long.sv-list .sv-items{grid-template-columns:1fr 1fr}}
`;
