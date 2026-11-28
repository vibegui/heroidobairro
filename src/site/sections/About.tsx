export interface Props {
	/** @title Variação */
	variant?: "split" | "centered" | "highlights";
	/** @title Rótulo */
	eyebrow?: string;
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

/** The story. split (text + photo) · centered (big opening line) · highlights (text + tiles). */
export default function About({ variant = "split", eyebrow, title = "Sobre a gente", text, highlights = [], photo }: Props) {
	const paras = text.split(/\n{2,}/);
	const head = (
		<>
			<p class="eyebrow">{eyebrow || "Quem somos"}</p>
			<h2>{title}</h2>
		</>
	);
	if (variant === "centered")
		return (
			<section id="sobre" class="sec ab ab-centered">
				<div class="wrap">
					{head}
					<p class="ab-statement">{paras[0]}</p>
					{paras.slice(1).map((t) => (
						<p class="prose">{t}</p>
					))}
					{highlights.length > 0 && (
						<ul class="chips">
							{highlights.map((h) => (
								<li>{h}</li>
							))}
						</ul>
					)}
					{photo && <img class="ab-banner" src={photo} alt="" loading="lazy" />}
				</div>
			</section>
		);
	return (
		<section id="sobre" class={`sec sec-tint ab ab-${variant}`}>
			<div class={`wrap ab-grid${(variant === "split" && photo) || (variant === "highlights" && highlights.length) ? " ab-two" : ""}`}>
				<div>
					{head}
					{paras.map((t) => (
						<p class="prose">{t}</p>
					))}
					{variant === "split" && highlights.length > 0 && (
						<ul class="chips">
							{highlights.map((h) => (
								<li>{h}</li>
							))}
						</ul>
					)}
				</div>
				{variant === "split" && photo && <img class="ab-img" src={photo} alt="" loading="lazy" />}
				{variant === "highlights" && highlights.length > 0 && (
					<ul class="ab-tiles">
						{highlights.map((h, i) => (
							<li>
								<span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
								{h}
							</li>
						))}
					</ul>
				)}
			</div>
		</section>
	);
}

export const css = `
.ab-grid{display:grid;gap:calc(var(--space)*5)}
.ab-img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:calc(var(--radius)*1.4);box-shadow:0 30px 60px -30px var(--scrim)}
.ab-centered{text-align:center}
.ab-centered h2,.ab-centered .prose{margin-inline:auto}
.ab-statement{max-width:26ch;margin:0 auto calc(var(--space)*3);font:600 clamp(24px,3.6vw,38px)/1.25 var(--font-heading);text-wrap:balance}
.ab-centered .chips{justify-content:center}
.ab-banner{width:100%;aspect-ratio:21/9;object-fit:cover;margin-top:calc(var(--space)*6);border-radius:calc(var(--radius)*1.4)}
.ab-tiles{list-style:none;margin:0;padding:0;display:grid;gap:calc(var(--space)*1.5);grid-template-columns:1fr 1fr;align-content:center}
.ab-tiles li{display:flex;flex-direction:column;gap:var(--space);padding:calc(var(--space)*3);border-radius:var(--radius);background:var(--surface);border:1px solid var(--line);font:700 clamp(18px,2vw,22px)/1.2 var(--font-heading)}
.ab-tiles span{font:700 14px var(--font-body);color:var(--accent-ink)}
@media (min-width:860px){.ab-two{grid-template-columns:1.15fr .85fr;align-items:center;gap:calc(var(--space)*8)}}
`;
