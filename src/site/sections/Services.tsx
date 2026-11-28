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

/** What they sell. cards · list (rows with prices) · icons (emoji grid) · menu (board with dotted leaders). */
export default function Services({ variant = "cards", eyebrow, title = "O que a gente faz", items }: Props) {
	const head = (
		<>
			<p class="eyebrow">{eyebrow || "Serviços"}</p>
			<h2>{title}</h2>
		</>
	);
	return (
		<section id="servicos" class={`sec sv sv-${variant}`}>
			<div class="wrap">
				{variant === "menu" ? (
					<div class="sv-board">
						{head}
						<ul class="sv-items">
							{items.map((s) => (
								<li>
									<p class="sv-line">
										<b>{s.title}</b>
										<span class="sv-dots" aria-hidden="true" />
										{s.price && <span class="sv-price">{s.price}</span>}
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
									{variant === "cards" && (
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
.sv h3{font-size:22px}
.sv-text p{margin:calc(var(--space)*.75) 0 0;color:var(--muted);font-size:16px}
.sv-price{font-weight:600;white-space:nowrap}
.sv-cards .sv-items{display:grid;gap:calc(var(--space)*2);grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.sv-cards li{display:flex;flex-direction:column;gap:var(--space);padding:calc(var(--space)*3.25) calc(var(--space)*3);border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);box-shadow:0 18px 36px -28px var(--scrim)}
.sv-cards .sv-text{flex:1}
.sv-num{font:700 15px var(--font-heading);color:var(--primary)}
.sv-cards .sv-price{align-self:flex-start;padding:4px 12px;border-radius:99px;background:var(--accent);color:var(--accent-contrast);font-size:15px}
.sv-list .sv-items{max-width:820px;border-top:1px solid var(--line)}
.sv-list li{display:flex;align-items:baseline;justify-content:space-between;gap:calc(var(--space)*3);padding:calc(var(--space)*3) 0;border-bottom:1px solid var(--line)}
.sv-list h3{font-size:clamp(21px,2.6vw,26px)}
.sv-list .sv-price{font:700 clamp(19px,2.4vw,23px) var(--font-heading);color:var(--primary)}
.sv-icons .sv-items{display:grid;gap:calc(var(--space)*5) calc(var(--space)*3);grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.sv-icons li{display:flex;flex-direction:column;gap:calc(var(--space)*1.5)}
.sv-icon{display:grid;place-items:center;width:56px;height:56px;border-radius:calc(var(--radius)*.9);border:1.5px solid var(--primary);color:var(--primary);font:700 20px/1 var(--font-heading);letter-spacing:.02em}
.sv-icons .sv-price{color:var(--primary)}
.sv-menu{background:var(--tint)}
.sv-board{max-width:960px;margin:0 auto;padding:calc(var(--space)*5) calc(var(--space)*3);border:1px solid var(--line);outline:1px solid var(--line);outline-offset:-10px;border-radius:var(--radius);background:var(--surface);text-align:center}
.sv-board h2{margin-inline:auto}
.sv-menu .sv-items{display:grid;gap:calc(var(--space)*3) calc(var(--space)*6);text-align:left}
.sv-line{display:flex;align-items:baseline;gap:var(--space);margin:0;font-size:19px}
.sv-line b{font:700 21px var(--font-heading)}
.sv-dots{flex:1;min-width:24px;border-bottom:2px dotted var(--line);translate:0 -5px}
.sv-menu .sv-price{color:var(--primary);font-weight:700}
.sv-desc{margin:4px 0 0;color:var(--muted);font-size:15px;font-style:italic}
@media (min-width:760px){.sv-board{padding:calc(var(--space)*8)}.sv-menu .sv-items{grid-template-columns:1fr 1fr}}
`;
