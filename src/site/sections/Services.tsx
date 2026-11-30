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
	variant?: "cards" | "list" | "icons" | "menu" | "big" | "board" | "tags" | "columns" | "tiles";
	/** @title Título */
	title?: string;
	/** @title Serviços */
	items: Service[];
}

/**
 * What they sell, typeset like a menu: no cards, no numbers, no icons. cards / icons (a grid of
 * items under hairlines) · list (rows, price on the right) · menu (dotted leaders, two columns; the
 * boteco personality turns it into a chalkboard) · big (each item set huge, as type you read from the
 * street, the description and price beside it) · board (the lanchonete letter board: white capitals on
 * grooved black felt, price at the right) · tags (each item a hanging price tag with its hole, tilted,
 * like a feira stall) · columns (newspaper classifieds: boxed small ads in columns) · tiles (square
 * tiles with a corner ornament, like azulejos on a wall). Looks finished with or without prices.
 */
export default function Services({ variant = "cards", title, items }: Props) {
	if (!items?.length) return "";
	const priced = items.some((s) => s.price);
	const layout = variant === "icons" ? "cards" : variant;
	title ||= layout === "menu" || layout === "board" ? "Cardápio" : "Serviços";
	const long = items.length > 6 ? " sv-long" : "";
	if (layout === "menu" || layout === "board")
		return (
			<section id="servicos" class={`sec sv sv-menu${layout === "board" ? " sv-letter" : ""}${priced ? "" : " sv-noprice"}${long}`}>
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
/* board: letter board */
.sv-letter .sv-board{padding:var(--s6) var(--s5);border-radius:var(--card-r);background-color:var(--text);color:var(--bg);background-image:repeating-linear-gradient(0deg,color-mix(in srgb,var(--bg) 9%,transparent) 0 2px,transparent 2px 16px);box-shadow:inset 0 0 0 10px color-mix(in srgb,var(--bg) 8%,var(--text))}
.sv-letter h2{text-align:center;max-width:none;text-transform:uppercase;letter-spacing:.08em}
.sv.sv-letter .sv-board h2{color:inherit;text-shadow:none}
.sv-letter .sv-line b{font-family:var(--font-body);font-weight:700;text-transform:uppercase;letter-spacing:.1em;font-size:clamp(16px,1.6vw,19px)}
.sv-letter .sv-price{color:var(--accent-on-text);font-family:var(--font-body);font-weight:700;letter-spacing:.06em}
.sv-letter .sv-dots{border-color:color-mix(in srgb,var(--bg) 35%,transparent)}
.sv-letter .sv-desc{color:color-mix(in srgb,var(--bg) 78%,transparent)}
@media (min-width:760px){.sv-letter .sv-board{padding:var(--s8) var(--s7)}}
/* tags: hanging price tags */
.sv-tags .sv-items{display:flex;flex-wrap:wrap;gap:var(--s6) var(--s5);padding-top:var(--s3)}
.sv-tags li{position:relative;display:grid;gap:var(--s3);flex:1 1 230px;max-width:340px;padding:var(--s6) var(--s4) var(--s4);background:var(--surface);border:2px solid var(--text);border-radius:var(--card-r);clip-path:polygon(50% 0,100% 28px,100% 100%,0 100%,0 28px);rotate:-1.5deg;transform-origin:50% 0}
.sv-tags li:nth-child(2n){rotate:1.8deg}
.sv-tags li::before{content:"";position:absolute;top:16px;left:50%;width:12px;height:12px;translate:-50% 0;border-radius:50%;background:var(--bg);box-shadow:0 0 0 2px var(--text)}
.sv-tags .sv-price{justify-self:start;padding:var(--s1) var(--s3);background:var(--accent);color:var(--accent-contrast)}
.sv-tags h3{text-align:center}
.sv-tags .sv-text p{text-align:center;margin-inline:auto}
.sv-tags .sv-price{justify-self:center}
/* columns: classifieds */
.sv-columns .sv-items{columns:1;column-gap:var(--s5);column-rule:1px solid var(--line-strong)}
.sv-columns li{break-inside:avoid;display:grid;gap:var(--s2);margin:0 0 var(--s4);padding:var(--s4);border:1.5px solid var(--text)}
.sv-columns h3{font-size:clamp(19px,1.8vw,22px);text-transform:uppercase;letter-spacing:.02em}
.sv-columns .sv-text p{color:var(--text);font-size:15px}
.sv-columns .sv-price{justify-self:end}
@media (min-width:640px){.sv-columns .sv-items{columns:2}}
@media (min-width:1000px){.sv-columns .sv-items{columns:3}}
/* tiles: azulejo cards */
.sv-tiles .sv-items{display:grid;gap:var(--s3);grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))}
.sv-tiles li{position:relative;display:grid;align-content:center;justify-items:center;gap:var(--s2);aspect-ratio:1;padding:var(--s6) var(--s4);text-align:center;background-color:var(--surface);border:2px solid var(--primary);background-image:radial-gradient(circle at 0 0,var(--primary) 0 22px,transparent 22.5px),radial-gradient(circle at 100% 0,var(--primary) 0 22px,transparent 22.5px),radial-gradient(circle at 0 100%,var(--primary) 0 22px,transparent 22.5px),radial-gradient(circle at 100% 100%,var(--primary) 0 22px,transparent 22.5px)}
.sv-tiles li::after{content:"";position:absolute;inset:10px;border:1px solid color-mix(in srgb,var(--primary) 45%,transparent);pointer-events:none}
.sv-tiles .sv-text p{margin-inline:auto;max-width:26ch}
.sv-tiles .sv-price{color:var(--primary-ink)}
@media (max-width:520px){.sv-tiles li{aspect-ratio:auto;min-height:200px}}
`;
