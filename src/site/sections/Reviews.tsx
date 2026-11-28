import { RatingLine, trusted } from "../ui.tsx";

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
 * Real quotes lead (generate.ts never invents them); the Google rating is one quiet line under them.
 * cards / score (title beside a column of quotes) · spotlight (one quote at display size, then the rest).
 * A low or thin rating (below 4,0, or under 10 reviews) is left out; with no quotes either, the section doesn't render.
 */
export default function Reviews({ variant = "cards", title = "Avaliações", rating: raw, reviews, mapsUrl, quotes = [] }: Props) {
	const rating = trusted(raw, reviews) ? raw : undefined;
	if (!rating && !quotes.length) return "";
	const line = <RatingLine rating={rating} reviews={reviews} href={mapsUrl} />;
	const item = (q: Quote) => (
		<li>
			<blockquote>{q.text}</blockquote>
			{q.author && <cite>{q.author}</cite>}
		</li>
	);
	if (!quotes.length)
		return (
			<section id="avaliacoes" class="sec rv rv-only">
				<div class="wrap">
					<h2>{title}</h2>
					<p class="rv-stat">
						<b>{fmt(rating!)}</b> de 5
					</p>
					{line}
				</div>
			</section>
		);
	if (variant === "spotlight")
		return (
			<section id="avaliacoes" class="sec rv rv-v-spotlight">
				<div class="wrap">
					<figure class="rv-big">
						<blockquote>{quotes[0]!.text}</blockquote>
						{quotes[0]!.author && <figcaption>{quotes[0]!.author}</figcaption>}
					</figure>
					{quotes.length > 1 && <ul class="rv-quotes rv-small">{quotes.slice(1, 3).map(item)}</ul>}
					{line}
				</div>
			</section>
		);
	return (
		<section id="avaliacoes" class="sec rv rv-v-list">
			<div class="wrap rv-two">
				<div class="rv-head">
					<h2>{title}</h2>
					{line}
				</div>
				<ul class="rv-quotes">{quotes.slice(0, 4).map(item)}</ul>
			</div>
		</section>
	);
}

export const css = `
.rv-quotes{list-style:none;margin:0;padding:0}
.rv-quotes li{padding:var(--s5) 0;border-top:1px solid var(--line)}
.rv-quotes li:first-child{border-top:0;padding-top:0}
.rv blockquote{margin:0;font:var(--h-w) clamp(21px,2.2vw,26px)/1.35 var(--font-heading);letter-spacing:calc(var(--h-tr)/2);quotes:"“" "”"}
.rv blockquote::before{content:open-quote}
.rv blockquote::after{content:close-quote}
.rv cite,.rv figcaption{display:block;margin-top:var(--s3);font:normal 500 15px var(--font-body);color:var(--muted)}
.rv-head .rating-line{margin-top:calc(var(--s6)*-1 + var(--s3))}
.rv-two{display:grid;gap:var(--s6)}
.rv-stat{margin:0 0 var(--s4);font-size:clamp(20px,2.4vw,26px)}
.rv-stat b{font:var(--h-w) 1.6em/1 var(--font-heading)}
.rv-big{margin:0 0 var(--s7);max-width:30ch}
.rv-big blockquote{font-size:clamp(28px,4.2vw,52px);line-height:1.15;text-wrap:balance}
.rv-small{display:grid;gap:0 var(--s7);margin-bottom:var(--s6)}
.rv-small li:first-child{border-top:1px solid var(--line);padding-top:var(--s5)}
.rv-v-spotlight .rv-small blockquote{font-size:clamp(19px,1.8vw,21px)}
@media (min-width:860px){
.rv-two{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:var(--s8);align-items:start}
.rv-head{position:sticky;top:96px}
.rv-small{grid-template-columns:1fr 1fr}
}
`;
