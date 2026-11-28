export interface Props {
	/** @title Variação */
	variant?: "split" | "centered" | "highlights";
	/** @title Título */
	title?: string;
	/**
	 * @title Texto
	 * @format textarea
	 */
	text: string;
	/** @title Destaques curtos */
	highlights?: string[];
	/**
	 * @title Foto
	 * @format image-uri
	 */
	photo?: string;
}

/**
 * The story, short. split (text | photo) · centered (a big opening line, then a wide photo) ·
 * highlights (text | the highlights as a typeset list). Highlights are plain text, never pills.
 */
export default function About({ variant = "split", title = "A casa", text, highlights = [], photo }: Props) {
	const paras = text.split(/\n{2,}/).filter((t) => t.trim());
	const facts = highlights.length > 0 && (
		<ul class="ab-facts">
			{highlights.map((h) => (
				<li>{h}</li>
			))}
		</ul>
	);
	if (variant === "centered")
		return (
			<section id="sobre" class="sec ab ab-centered">
				<div class="wrap">
					<h2>{title}</h2>
					<p class="ab-statement">{paras[0]}</p>
					<div class="ab-more">
						{paras.slice(1).map((t) => (
							<p class="prose">{t}</p>
						))}
						{facts}
					</div>
					{photo && <img class="ab-banner" src={photo} alt="" loading="lazy" />}
				</div>
			</section>
		);
	const side = variant === "split" ? photo && <img class="ab-img" src={photo} alt="" loading="lazy" /> : facts && <div class="ab-side">{facts}</div>;
	return (
		<section id="sobre" class={`sec sec-tint ab ab-${variant}`}>
			<div class={`wrap ab-grid${side ? " ab-two" : ""}`}>
				<div>
					<h2>{title}</h2>
					{paras.map((t) => (
						<p class="prose">{t}</p>
					))}
					{variant === "split" && facts}
				</div>
				{side}
			</div>
		</section>
	);
}

export const css = `
.ab-grid{display:grid;gap:var(--s7)}
.ab-img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:var(--img-r)}
.ab-facts{list-style:none;margin:var(--s5) 0 0;padding:0;display:flex;flex-wrap:wrap;gap:var(--s1) 0;font-weight:600}
.ab-facts li+li::before{content:"·";margin:0 var(--s3);color:var(--muted);font-weight:400}
.ab-side .ab-facts{display:block;margin:0;font:var(--h-w) clamp(22px,2.4vw,30px)/1.25 var(--font-heading);letter-spacing:var(--h-tr)}
.ab-side .ab-facts li{padding:var(--s4) 0;border-top:1px solid var(--line-strong)}
.ab-side .ab-facts li:last-child{border-bottom:1px solid var(--line-strong)}
.ab-side .ab-facts li+li::before{content:none}
.ab-statement{max-width:28ch;margin:0 0 var(--s5);font:var(--h-w) clamp(26px,3.4vw,40px)/1.22 var(--font-heading);letter-spacing:var(--h-tr);text-wrap:balance}
.ab-more{max-width:62ch}
.ab-banner{width:100%;aspect-ratio:21/9;object-fit:cover;margin-top:var(--s7);border-radius:var(--img-r)}
@media (min-width:860px){.ab-two{grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);align-items:center;gap:var(--s8)}.ab-highlights .ab-two{align-items:start}}
`;
