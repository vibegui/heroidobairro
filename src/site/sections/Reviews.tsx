import { Stars, trusted } from "../ui.tsx";

/** @titleBy author */
export interface Quote {
	/**
	 * @title Depoimento
	 * @format textarea
	 */
	text: string;
	/** @title Autor */
	author?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "cards" | "spotlight" | "score";
	/** @title Título */
	title?: string;
	/** @title Nota no Google */
	rating?: number;
	/** @title Número de avaliações */
	reviews?: number;
	/** @title Link das avaliações */
	mapsUrl?: string;
	/** @title Depoimentos (só reais) */
	quotes?: Quote[];
}

const fmt = (n: number) => n.toFixed(1).replace(".", ",");

/**
 * Google rating + real quotes (generate.ts never invents them). cards · spotlight (one big quote) · score (big number panel).
 * A low or thin rating (below 4,0, or under 10 reviews) is left out; with no quotes either, the section doesn't render.
 */
export default function Reviews({ variant = "cards", title = "O que dizem no Google", rating: raw, reviews, mapsUrl, quotes = [] }: Props) {
	const rating = trusted(raw, reviews) ? raw : undefined;
	if (!rating && !quotes.length) return "";
	const count = (
		<small>
			{reviews ? `${reviews} avaliações no Google` : "no Google"}
			{mapsUrl && (
				<>
					{" · "}
					<a href={mapsUrl} target="_blank" rel="noopener">
						ver todas
					</a>
				</>
			)}
		</small>
	);
	const score = !!rating && (
		<div class="rv-score">
			<b>{fmt(rating)}</b>
			<div>
				<Stars rating={rating} />
				{count}
			</div>
		</div>
	);
	const list = (qs: Quote[]) =>
		qs.length > 0 && (
			<ul class="rv-quotes">
				{qs.map((q) => (
					<li>
						<blockquote>“{q.text}”</blockquote>
						{q.author && <cite>{q.author}</cite>}
					</li>
				))}
			</ul>
		);
	if (variant === "spotlight" && quotes[0])
		return (
			<section id="avaliacoes" class="sec rv rv-v-spotlight">
				<div class="wrap">
					{rating && <Stars rating={rating} />}
					<blockquote class="rv-big">“{quotes[0].text}”</blockquote>
					{quotes[0].author && <cite>{quotes[0].author}</cite>}
					{rating && (
						<p class="rv-line">
							<b>{fmt(rating)}</b> · {count}
						</p>
					)}
					{list(quotes.slice(1, 3))}
				</div>
			</section>
		);
	return (
		<section id="avaliacoes" class={`sec sec-tint rv rv-v-${variant}`}>
			<div class={`wrap${variant === "score" && rating && quotes.length ? " rv-two" : ""}`}>
				<div>
					<h2>{title}</h2>
					{score}
				</div>
				{list(quotes)}
			</div>
		</section>
	);
}

export const css = `
.rv .stars{font-size:24px}
.rv-score{display:flex;align-items:center;gap:calc(var(--space)*2.25);margin-bottom:calc(var(--space)*4)}
.rv-score>b{font:var(--h-w) 76px/1 var(--font-heading);letter-spacing:var(--h-tr);color:var(--primary)}
.rv-score .stars{display:block;margin-bottom:6px}
.rv small{color:var(--muted);font-size:15px}
.rv-quotes{list-style:none;margin:0;padding:0;display:grid;gap:calc(var(--space)*2);grid-template-columns:repeat(auto-fit,minmax(270px,1fr))}
.rv-quotes li{padding:calc(var(--space)*3.25);border-radius:var(--card-r);background:var(--card-bg);border:var(--card-bd);box-shadow:var(--shadow-sm)}
.rv blockquote{margin:0;font:var(--h-w) 20px/1.42 var(--font-heading);letter-spacing:calc(var(--h-tr)/2)}
.rv cite{display:block;margin-top:calc(var(--space)*1.75);font-style:normal;color:var(--muted);font-size:15px}
.rv-v-spotlight{text-align:center}
.rv-v-spotlight .rv-big{max-width:24ch;margin:calc(var(--space)*3) auto 0;font:var(--h-w) clamp(28px,4.4vw,52px)/1.18 var(--font-heading);text-wrap:balance}
.rv-v-spotlight .stars{font-size:28px}
.rv-line{margin:calc(var(--space)*3) 0 calc(var(--space)*6);color:var(--muted)}
.rv-line b{color:var(--text)}
.rv-v-spotlight .rv-quotes{text-align:left;max-width:860px;margin:0 auto}
.rv-v-score .rv-score{flex-direction:column;align-items:flex-start;gap:calc(var(--space)*1.5);padding:calc(var(--space)*4);border-radius:var(--card-r);background:var(--primary);color:var(--primary-contrast)}
.rv-v-score .rv-score>b{font-size:108px;color:inherit}
.rv-v-score .rv-score small{color:inherit;opacity:.85}
.rv-v-score .rv-quotes{grid-template-columns:1fr}
@media (min-width:860px){.rv-two{display:grid;grid-template-columns:.8fr 1.2fr;gap:calc(var(--space)*8);align-items:start}}
`;
