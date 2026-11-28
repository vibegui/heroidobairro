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
	/** @title Ícone (um emoji) */
	icon?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "cards" | "list" | "icons" | "menu";
	/** @title Rótulo */
	eyebrow?: string;
	/** @title Título */
	title?: string;
	/** @title Serviços */
	items: Service[];
}

// Emoji render differently on every phone and read as template: the icons variant shows numbers instead.
const EMOJI = /\p{Extended_Pictographic}/u;

/** What they sell. cards · list (rows, prices on the right) · icons (numbered grid) · menu (board with dotted leaders). Looks finished with or without prices. */
export default function Services({ variant = "cards", eyebrow, title = "O que tem aqui", items }: Props) {
	if (!items?.length) return "";
	const priced = items.some((s) => s.price);
	const head = (
		<>
			{eyebrow && <p class="eyebrow">{eyebrow}</p>}
			<h2>{title}</h2>
		</>
	);
	return (
		<section id="servicos" class={`sec sv sv-${variant}${priced ? "" : " sv-noprice"}${items.length > 6 ? " sv-long" : ""}`}>
			<div class="wrap">
				{variant === "menu" ? (
					<div class="sv-board">
						{head}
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
				) : (
					<>
						{head}
						<ul class="sv-items">
							{items.map((s, i) => (
								<li>
									{(variant === "cards" || variant === "list") && (
										<span class="sv-num" aria-hidden="true">
											{String(i + 1).padStart(2, "0")}
										</span>
									)}
									{variant === "icons" && (
										<span class="sv-icon" aria-hidden="true">
											{s.icon && !EMOJI.test(s.icon) ? s.icon : String(i + 1).padStart(2, "0")}
										</span>
									)}
									<div class="sv-text">
										<h3>{s.title}</h3>
										{s.description && <p>{s.description}</p>}
									</div>
									{s.price && <span class="sv-price">{s.price}</span>}
								</li>
							))}
						</ul>
					</>
				)}
			</div>
		</section>
	);
}

export const css = `
.sv-items{list-style:none;margin:0;padding:0}
.sv h3{font-size:clamp(20px,2.2vw,24px);overflow-wrap:anywhere}
.sv-text p{margin:calc(var(--space)*.75) 0 0;color:var(--muted);font-size:16px;max-width:52ch}
.sv-price{font-weight:600;white-space:nowrap}
.sv-num{font:var(--h-w) 15px/1 var(--font-heading);letter-spacing:.02em;color:var(--primary)}
.sv-cards .sv-items{display:grid;gap:calc(var(--space)*2);grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.sv-cards li{display:flex;flex-direction:column;gap:calc(var(--space)*1.25);padding:calc(var(--space)*3.25) calc(var(--space)*3);border:var(--card-bd);border-radius:var(--card-r);background:var(--card-bg);box-shadow:var(--shadow-sm)}
.sv-cards .sv-text{flex:1}
.sv-cards .sv-price{align-self:flex-start;padding:4px 12px;border-radius:var(--btn-r);background:var(--accent);color:var(--accent-contrast);font-size:15px}
.sv-list .sv-items{max-width:880px;border-top:1px solid var(--line)}
.sv-list li{display:grid;grid-template-columns:auto 1fr auto;align-items:baseline;gap:calc(var(--space)*2.5);padding:calc(var(--space)*3) 0;border-bottom:1px solid var(--line)}
.sv-list .sv-num{min-width:2ch;color:var(--muted)}
.sv-list h3{font-size:clamp(21px,2.6vw,28px)}
.sv-list .sv-price{font:var(--h-w) clamp(19px,2.4vw,24px) var(--font-heading);color:var(--primary)}
.sv-long.sv-list .sv-items{max-width:none;display:grid;column-gap:calc(var(--space)*6)}
.sv-icons .sv-items{display:grid;gap:calc(var(--space)*5) calc(var(--space)*3);grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.sv-icons li{display:flex;flex-direction:column;gap:calc(var(--space)*1.5)}
.sv-icon{display:grid;place-items:center;width:56px;height:56px;border-radius:var(--card-r);border:1.5px solid var(--primary);color:var(--primary);font:var(--h-w) 20px/1 var(--font-heading);letter-spacing:.02em}
.sv-icons .sv-price{color:var(--primary)}
.sv-menu{background:var(--tint)}
.sv-board{max-width:980px;margin:0 auto;padding:calc(var(--space)*5) calc(var(--space)*3);border:1px solid var(--line);outline:1px solid var(--line);outline-offset:-10px;border-radius:var(--card-r);background:var(--surface);text-align:center}
.sv-board h2{margin-inline:auto}
.sv-menu .sv-items{display:grid;gap:calc(var(--space)*3) calc(var(--space)*6);text-align:left}
.sv-line{display:flex;align-items:baseline;gap:var(--space);margin:0;font-size:19px}
.sv-line b{font:var(--h-w) 21px/1.2 var(--font-heading);overflow-wrap:anywhere}
.sv-dots{flex:1;min-width:24px;border-bottom:2px dotted var(--line);translate:0 -5px}
.sv-menu .sv-price{color:var(--primary);font-weight:700}
.sv-desc{margin:4px 0 0;color:var(--muted);font-size:15px}
.sv-noprice.sv-menu .sv-items{text-align:center}
.sv-noprice .sv-line{justify-content:center}
@media (min-width:760px){.sv-board{padding:calc(var(--space)*8)}.sv-menu .sv-items{grid-template-columns:1fr 1fr}.sv-long.sv-list .sv-items{grid-template-columns:1fr 1fr}}
`;
