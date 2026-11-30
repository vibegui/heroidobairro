import { RatingLine, Sticker, trusted } from "../ui.tsx";
import { isSafeText } from "../safe.ts";

/** @titleBy author */
export interface Quote {
	/**
	 * @title Depoimento
	 * @format textarea
	 */
	text: string;
	/** @title Autor */
	author?: string;
	/** @title Quando (ex.: "há 2 semanas", "março de 2026") */
	date?: string;
	/** @title Nota (1 a 5) */
	rating?: number;
	/**
	 * @title Foto do autor
	 * @format image-uri
	 */
	photo?: string;
	/** @title Perfil do autor no Google */
	uri?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "cards" | "spotlight" | "score" | "wall" | "carousel" | "chat";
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
const initials = (name = "") =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join("") || "★";

/** Five stars, filled to the rating (own SVG, currentColor). */
const Stars = ({ rating }: { rating: number }) => {
	const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
	const star = "M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z";
	const row = (
		<>
			{[0, 1, 2, 3, 4].map((i) => (
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style={`left:${i * 20}px`}>
					<path d={star} />
				</svg>
			))}
		</>
	);
	return (
		<span class="rv-stars" role="img" aria-label={`${Number.isInteger(rating) ? rating : fmt(rating)} de 5 estrelas`}>
			<span class="rv-stars-bg">{row}</span>
			<span class="rv-stars-fg" style={`width:${pct}%`}>
				{row}
			</span>
		</span>
	);
};

/**
 * Real quotes lead (generate.ts never invents them). When the rating is good enough to show, it is the
 * anchor of the left column: the number large, five stars, the count as a link. No empty column.
 * cards / score (rating beside a column of quotes) · spotlight (one quote at display size, then the rest) ·
 * wall (the quotes as notes pinned to a wall, different sizes and tilts, the rating as a sticker) ·
 * carousel (cards in a row you swipe, scroll-snap, no JS; the rating beside the title) · chat (each quote
 * as a WhatsApp message bubble from the customer, name and stars on top).
 * A low or thin rating (below 4,0, or under 10 reviews) is left out; with no quotes either, the section doesn't render.
 */
export default function Reviews({ variant = "cards", title = "Avaliações", rating: raw, reviews, mapsUrl, quotes: all = [] }: Props) {
	const quotes = all.filter((q) => isSafeText(q.text) && isSafeText(q.author)); // pages stored before the filter, too
	const rating = trusted(raw, reviews) ? raw : undefined;
	if (!rating && !quotes.length) return "";
	const line = <RatingLine rating={rating} reviews={reviews} href={mapsUrl} />;
	// The big number already says the rating: under it, only the count (linked), not the number again.
	const count = reviews ? `${reviews.toLocaleString("pt-BR")} avaliações no Google` : "no Google";
	const score = rating ? (
		<div class="rv-score">
			<b class="rv-num">{fmt(rating)}</b>
			<Stars rating={rating} />
			<p class="rating-line">
				{mapsUrl ? (
					<a href={mapsUrl} target="_blank" rel="noopener">
						{count}
					</a>
				) : (
					count
				)}
			</p>
		</div>
	) : null;
	// A Google review as Maps shows it: avatar (initials under it, if the photo is missing or fails), name, stars, when;
	// long text clamped with a no-JS "ler mais" (details/summary), then "ver no Google".
	const item = (q: Quote) => (
		<li>
			{(q.author || q.rating) && (
				<div class="rv-who">
					<span class="rv-av" aria-hidden="true">
						{initials(q.author)}
						{q.photo && <img src={q.photo} alt="" loading="lazy" width="40" height="40" referrerpolicy="no-referrer" />}
					</span>
					<span class="rv-meta">
						{q.author && (q.uri ? <a href={q.uri} target="_blank" rel="noopener nofollow"><b>{q.author}</b></a> : <b>{q.author}</b>)}
						<span class="rv-line">
							{q.rating ? <Stars rating={q.rating} /> : null}
							{q.date && <time>{q.date}</time>}
						</span>
					</span>
				</div>
			)}
			{q.text.length > 220 ? (
				<details class="rv-more">
					<summary>
						<blockquote>{q.text}</blockquote>
						<span class="rv-lm">ler mais</span>
					</summary>
				</details>
			) : (
				<blockquote>{q.text}</blockquote>
			)}
			{!q.author && q.date && (
				<cite>
					<time>{q.date}</time>
				</cite>
			)}
			{q.author && mapsUrl && (
				<a class="rv-g" href={mapsUrl} target="_blank" rel="noopener">
					ver no Google
				</a>
			)}
		</li>
	);
	if (!quotes.length)
		return (
			<section id="avaliacoes" class="sec rv rv-only">
				<div class="wrap">
					<h2>{title}</h2>
					{score}
				</div>
			</section>
		);
	if (variant === "wall" && quotes.length >= 3)
		return (
			<section id="avaliacoes" class="sec rv rv-v-wall">
				<div class="wrap">
					<div class="rv-wall-head">
						<h2>{title}</h2>
						<Sticker rating={rating} reviews={reviews} class="rv-sticker" />
					</div>
					<ul class="rv-quotes rv-wall">{quotes.slice(0, 6).map(item)}</ul>
					{!trusted(rating, reviews) && line}
				</div>
			</section>
		);
	if ((variant === "carousel" && quotes.length >= 2) || variant === "chat")
		return (
			<section id="avaliacoes" class={`sec rv rv-v-${variant}`}>
				<div class={variant === "chat" ? "wrap rv-chat-grid" : ""}>
				<div class={variant === "chat" ? "rv-row-head" : "wrap rv-row-head"}>
					<h2>{title}</h2>
					{rating ? line : null}
				</div>
				<div class={variant === "carousel" ? "rv-scroll" : ""}>
					<ul class={`rv-quotes rv-${variant}`}>{quotes.slice(0, variant === "chat" ? 4 : 6).map(item)}</ul>
				</div>
				</div>
			</section>
		);
	if (variant === "spotlight" || variant === "wall") {
		// The big one must read at display size: the shortest quote that still says something leads.
		const lead = [...quotes].sort((a, b) => (a.text.length < 40 ? 1e4 : a.text.length) - (b.text.length < 40 ? 1e4 : b.text.length))[0]!;
		const rest = quotes.filter((q) => q !== lead);
		const big = lead.text.length > 260 ? `${lead.text.slice(0, lead.text.lastIndexOf(" ", 240))}…` : lead.text;
		return (
			<section id="avaliacoes" class="sec rv rv-v-spotlight">
				<div class="wrap">
					<figure class="rv-big">
						<blockquote class={big.length > 140 ? "rv-big-long" : undefined}>{big}</blockquote>
						{(lead.author || lead.date) && (
							<figcaption>{[lead.author, lead.date].filter(Boolean).join(" · ")}</figcaption>
						)}
					</figure>
					{rest.length > 0 && <ul class="rv-quotes rv-small">{rest.slice(0, 2).map(item)}</ul>}
					{line}
				</div>
			</section>
		);
	}
	// Without a rating to anchor it, a two-column layout leaves the left half empty: one column instead.
	if (!rating)
		return (
			<section id="avaliacoes" class="sec rv rv-v-list">
				<div class="wrap rv-one">
					<h2>{title}</h2>
					<ul class="rv-quotes">{quotes.slice(0, 4).map(item)}</ul>
				</div>
			</section>
		);
	return (
		<section id="avaliacoes" class="sec rv rv-v-list">
			<div class="wrap rv-two">
				<div class="rv-head">
					<h2>{title}</h2>
					{score}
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
.rv cite time{font-weight:400}
.rv-who{display:flex;align-items:center;gap:var(--s3);margin-bottom:var(--s3)}
.rv-av{position:relative;flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;overflow:hidden;background:var(--line);color:var(--text);font:600 15px var(--font-body)}
.rv-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.rv-meta{display:grid;gap:2px;font:normal 500 15px var(--font-body)}
.rv-meta a{color:inherit;text-decoration:none}
.rv-line{display:flex;align-items:center;gap:var(--s2);color:var(--muted);font-weight:400}
.rv-line .rv-stars{transform:scale(.8);transform-origin:left center;margin-right:-18px}
.rv-more summary{list-style:none;cursor:pointer}
.rv-more summary::-webkit-details-marker{display:none}
.rv-more:not([open]) blockquote{display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
.rv-more[open] .rv-lm{display:none}
.rv-lm,.rv-g{display:block;width:fit-content;margin-top:var(--s2);font:normal 600 14px var(--font-body);color:var(--text);text-decoration:underline}
.rv-g{font-weight:400;color:var(--muted)}
.rv-score{display:grid;justify-items:start;gap:var(--s2);margin-top:var(--s4)}
.rv-num{font:var(--h-w) clamp(56px,7vw,88px)/.9 var(--font-heading);letter-spacing:var(--h-tr);color:var(--text)}
.rv-stars{position:relative;display:inline-block;width:98px;height:18px;color:var(--accent)}
.rv-stars-bg,.rv-stars-fg{position:absolute;inset:0;overflow:hidden;white-space:nowrap}
.rv-stars-bg{color:var(--line)}
.rv-stars svg{position:absolute;top:0;fill:currentColor}
.rv-score .rating-line{margin:var(--s2) 0 0}
.rv-two{display:grid;gap:var(--s6)}
.rv-one{max-width:760px}
.rv-one h2{margin-bottom:var(--s6)}
.rv-big{margin:0 0 var(--s7)}
.rv-big blockquote{max-width:24ch}
.rv-big blockquote{font-size:clamp(28px,4.2vw,52px);line-height:1.15;text-wrap:balance}
.rv-big blockquote.rv-big-long{max-width:40ch;font-size:clamp(22px,2.8vw,34px);line-height:1.3}
.rv-small{display:grid;gap:0 var(--s7);margin-bottom:var(--s6)}
.rv-small li:first-child{border-top:1px solid var(--line);padding-top:var(--s5)}
.rv-v-spotlight .rv-small blockquote{font-size:clamp(19px,1.8vw,21px)}
@media (min-width:860px){
.rv-two{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:var(--s8);align-items:start}
.rv-head{position:sticky;top:96px}
.rv-small{grid-template-columns:1fr 1fr}
}
.rv-wall-head{position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:var(--s5);margin-bottom:var(--s6)}
.rv-wall-head h2{margin:0}
.rv-wall-head .sticker{position:relative;flex:none;rotate:10deg}
.rv-wall{columns:1;column-gap:var(--s5)}
.rv-wall li,.rv-wall li:first-child{break-inside:avoid;margin:0 0 var(--s5);padding:var(--s5);border:var(--card-bd);border-radius:var(--card-r);background:var(--surface);rotate:-.8deg}
.rv-wall li:nth-child(2n){rotate:.9deg}
.rv-wall li:nth-child(3n+1){background:var(--primary);color:var(--primary-contrast);border-color:var(--primary)}
.rv-wall li:nth-child(3n+1) :is(.rv-line,.rv-g,.rv-lm,cite){color:inherit}
.rv-wall li:nth-child(3n+1) .rv-stars{color:currentColor}
.rv-wall li:nth-child(3n+1) .rv-av{background:color-mix(in srgb,var(--primary-contrast) 22%,transparent);color:inherit}
.rv-wall li:nth-child(4n+2) blockquote{font-size:clamp(24px,2.8vw,34px)}
.rv-wall blockquote{font-size:clamp(19px,1.9vw,22px)}
.rv-v-wall .rating-line{margin-top:var(--s4)}
@media (min-width:700px){.rv-wall{columns:2}}
@media (min-width:1100px){.rv-wall{columns:3}}
.rv-row-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:var(--s2) var(--s5);margin-bottom:var(--s5)}
.rv-row-head h2{margin:0}
.rv-scroll{overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:0 var(--gutter) var(--s3);scroll-padding-inline:var(--gutter)}
.rv-scroll::-webkit-scrollbar{display:none}
.rv-carousel{display:flex;gap:var(--s4);width:max-content}
.rv-carousel li,.rv-carousel li:first-child{flex:none;width:min(82vw,400px);padding:var(--s5);border:var(--card-bd);border-radius:var(--card-r);background:var(--surface);scroll-snap-align:start}
.rv-carousel blockquote{font-size:clamp(19px,1.9vw,22px)}
.rv-chat{display:grid;gap:var(--s4);max-width:720px;padding:var(--s5);border-radius:var(--card-r);background:var(--tint)}
.rv-chat li,.rv-chat li:first-child{position:relative;max-width:88%;padding:var(--s3) var(--s4);border:0;border-radius:18px 18px 18px 4px;background:var(--surface);box-shadow:0 1px 0 var(--line)}
.rv-chat li:nth-child(2n){justify-self:end;border-radius:18px 18px 4px 18px;background:var(--primary);color:var(--primary-contrast)}
.rv-chat li:nth-child(2n) :is(.rv-line,.rv-g,.rv-lm,cite){color:inherit}
.rv-chat li:nth-child(2n) .rv-stars{color:currentColor}
.rv-chat li:nth-child(2n) .rv-av{background:color-mix(in srgb,var(--primary-contrast) 22%,transparent);color:inherit}
.rv-chat blockquote{font:400 16px/1.5 var(--font-body);letter-spacing:0}
.rv-chat .rv-who{margin-bottom:var(--s2)}
.rv-chat .rv-av{width:32px;height:32px;font-size:13px}
@media (min-width:860px){.rv-chat-grid{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:var(--s8);align-items:start}.rv-chat-grid .rv-row-head{flex-direction:column;align-items:flex-start;position:sticky;top:96px}}
@media (min-width:860px){.rv-scroll{padding:0 max(var(--gutter),calc((100vw - var(--maxw))/2)) var(--s3);scroll-padding-inline:max(var(--gutter),calc((100vw - var(--maxw))/2))}.rv-chat{padding:var(--s6)}}
`;
