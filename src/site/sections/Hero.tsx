import { Actions, mapsSearch, Sticker } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "photo" | "split" | "centered" | "minimal" | "card" | "poster" | "collage";
	/** @title Nome do negócio */
	name: string;
	/** @title Tipo e bairro (ex.: Padaria · Tijuca), mostrado embaixo do nome */
	eyebrow?: string;
	/** @title Título */
	title: string;
	/**
	 * @title Subtítulo
	 * @format textarea
	 */
	subtitle?: string;
	/**
	 * @title Foto
	 * @format image-uri
	 */
	photo?: string;
	/**
	 * @title Segunda foto (colagem)
	 * @format image-uri
	 */
	photo2?: string;
	/** @title WhatsApp (com DDD) */
	whatsapp?: string;
	/** @title Telefone */
	phone?: string;
	/** @title Link do Google Maps */
	mapsUrl?: string;
	/** @title Texto do botão */
	ctaLabel?: string;
	/** @title Nota no Google */
	rating?: number;
	/** @title Número de avaliações */
	reviews?: number;
	/** @title Endereço curto (ex.: Rua Dias da Cruz, 418 · Méier) */
	address?: string;
	/** @title Horários (mostra "aberto agora") */
	hours?: { days: string; time: string }[];
}

const NEEDS_PHOTO = ["photo", "split", "card", "collage"];

/** Poster type size: the longest word fills the line (vw), capped. Wide display faces are ~0.7em per letter. */
const fit = (name: string) => {
	const longest = Math.max(4, ...name.split(/\s+/).map((w) => w.length));
	return Math.min(19, Math.round((88 / (longest * 0.68)) * 10) / 10);
};

/**
 * First screen. The business leads: its NAME is the h1, the title is the line that sells, and what
 * it is, where and whether it's open sit right under the button, so nobody scrolls to find out
 * what the place is. photo (photo with the copy on it) · split (copy | photo) · card (photo with a
 * card) · centered (no photo: color or texture) · minimal (type only) · poster (the name as a giant
 * poster on a field of the brand color, the photo tilted under it, the rating as a sticker; works
 * without a photo too) · collage (big name beside two overlapping tilted photos). Photo variants fall
 * back to centered.
 */
export default function Hero(p: Props) {
	const want = p.variant ?? (p.photo ? "photo" : "centered");
	const v = !p.photo && NEEDS_PHOTO.includes(want) ? "centered" : want;
	// Long names step down so the name never takes more than ~3 lines of the first screen.
	const long = p.name.length > 40 ? " hero-long hero-xlong" : p.name.length > 24 ? " hero-long" : "";
	const sub = p.subtitle && v !== "photo" && v !== "card";
	// "Restaurante italiano · Copacabana" + an address that already says Copacabana: the bairro once.
	const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
	const kind = p.eyebrow
		?.split("·")
		.map((x) => x.trim())
		.filter((x, i) => x && !(i > 0 && p.address && norm(p.address).includes(norm(x))))
		.join(" · ");
	const meta = (p.address || p.hours?.length) && (
		<ul class="hero-meta" data-hours={p.hours?.length ? JSON.stringify(p.hours) : undefined}>
			{p.hours?.length ? (
				<li class="hero-open">
					<span class="open-now" data-open hidden />
				</li>
			) : null}
			{p.address && (
				<li>
					<a href={p.mapsUrl || mapsSearch(p.address)} target="_blank" rel="noopener">
						{p.address}
					</a>
				</li>
			)}
		</ul>
	);
	if (v === "poster" || v === "collage") {
		const two = v === "collage" && p.photo2 && p.photo2 !== p.photo;
		return (
			<section id="top" class={`hero hero-${v}${two ? " hero-two" : ""}${p.photo ? "" : " hero-nophoto"}`} style={v === "poster" ? `--fit:${fit(p.name)}` : undefined}>
				<div class="wrap hero-in">
					<div class="hero-copy">
						{kind && <p class="hero-kind">{kind}</p>}
						<h1>{p.name}</h1>
						{p.title && p.title !== p.name && <p class="hero-title">{p.title}</p>}
						{p.subtitle && v === "collage" && <p class="lead">{p.subtitle}</p>}
						<Actions {...p} />
						{meta}
					</div>
					{p.photo && (
						<div class="hero-pics">
							<img class="hero-pic" src={p.photo} alt={p.name} fetchpriority="high" />
							{two && <img class="hero-pic hero-pic2" src={p.photo2} alt="" loading="lazy" />}
							<Sticker rating={p.rating} reviews={p.reviews} />
						</div>
					)}
				</div>
			</section>
		);
	}
	const photo = v === "photo" || v === "card";
	return (
		<section id="top" class={`hero hero-${v}${long}`}>
			{photo && <img class="hero-bg" src={p.photo} alt={p.name} fetchpriority="high" />}
			<div class="wrap hero-in">
				<div class="hero-copy">
					{kind && <p class="hero-kind">{kind}</p>}
					<h1>{p.name}</h1>
					{p.title && p.title !== p.name && <p class="hero-title">{p.title}</p>}
					{sub && <p class="lead">{p.subtitle}</p>}
					<Actions {...p} />
					{meta}
				</div>
				{v === "split" && <img class="hero-img" src={p.photo} alt={p.name} fetchpriority="high" />}
			</div>
		</section>
	);
}

export const css = `
.hero{position:relative;overflow:hidden;isolation:isolate}
.hero-copy{max-width:600px}
.hero-kind{margin:0 0 var(--s3);font-size:15px;font-weight:600}
.hero h1{font-size:var(--h1);max-width:12ch;overflow-wrap:break-word;line-height:max(var(--h-lh),1.04)}
.hero.hero-long h1{font-size:calc(var(--h1)*.68);max-width:16ch}
.hero.hero-xlong h1{font-size:calc(var(--h1)*.5);max-width:24ch}
.hero-title{margin:var(--s4) 0 0;max-width:36ch;font:400 clamp(18px,1.8vw,21px)/1.5 var(--font-body)}
.hero .lead{margin-top:var(--s2);max-width:42ch;font-size:16px}
.hero .actions{margin-top:var(--s5)}
.hero-meta{list-style:none;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s5);margin:var(--s4) 0 0;padding:0;font-size:15px;line-height:1.45}
.hero-meta li{margin:0;padding:0;min-width:0}
.hero-meta li::marker{content:none}
.hero-meta li:has(.open-now[hidden]){display:none}
.hero-meta a{overflow-wrap:anywhere}
/* photo: on phones the photo sits on top and the copy below it, on the page color; from 860px the photo fills the screen and the copy sits left over a scrim that only darkens behind it */
.hero-photo,.hero-card{display:grid;background:var(--bg);color:var(--text)}
.hero-photo .hero-bg,.hero-card .hero-bg{width:100%;height:min(50svh,460px);object-fit:cover}
.hero-photo .hero-in,.hero-card .hero-in{padding-block:var(--s5) var(--s6)}
.hero-split{background:var(--tint);padding:var(--s7) 0}
.hero-split .hero-in{display:grid;gap:var(--s6);align-items:center}
.hero-img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--img-r)}
.hero-centered{background:var(--primary);color:var(--primary-contrast);padding:var(--s8) 0 var(--s7)}
.hero-centered .btn-main{background:var(--primary-contrast);color:var(--primary)}
.hero-centered .btn-ghost{color:var(--primary-contrast)}
.hero-minimal{padding:var(--s8) 0 var(--s7);border-bottom:1px solid var(--line)}
.hero-minimal h1{font-size:calc(var(--h1)*1.08)}
@media (min-width:860px){
.hero-photo,.hero-card{display:flex;align-items:flex-end;min-height:min(calc(100svh - 61px),960px);color:var(--on-photo)}
.hero-photo .hero-bg,.hero-card .hero-bg{position:absolute;inset:0;height:100%;z-index:-2}
.hero-photo::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,var(--scrim) 0,var(--scrim) calc(max(var(--gutter),(100vw - var(--maxw))/2) + 640px),transparent calc(max(var(--gutter),(100vw - var(--maxw))/2) + 900px)),linear-gradient(0deg,color-mix(in srgb,var(--scrim) 50%,transparent),transparent 40%)}
.hero-photo .hero-in,.hero-card .hero-in{width:100%;padding-block:var(--s8) var(--s7)}
.hero-photo .btn-main{background:var(--on-photo);color:var(--hb-ink)}
.hero-photo .btn-ghost{color:var(--on-photo)}
.hero-photo .hero-copy{text-shadow:0 1px 14px var(--scrim)}
.hero-card .hero-copy{padding:var(--s7) var(--s6);border-radius:var(--card-r);background:var(--surface);color:var(--text);box-shadow:var(--shadow)}
.hero-card h1{font-size:calc(var(--h1)*.66)}
.hero-split{padding:var(--s8) 0}
.hero-split .hero-in{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--s8)}
.hero-split h1{font-size:min(var(--h1),6.4vw)}
.hero-split .hero-img{aspect-ratio:4/5;max-height:640px}
}
/* poster: a field of brand color, the name as the image */
.hero-poster{background:var(--primary);color:var(--primary-contrast);padding:var(--s7) 0 var(--s8)}
.hero-poster .hero-copy{max-width:none}
.hero-poster h1{max-width:none;font-size:min(168px,calc(var(--fit)*var(--poster-k,1)*1vw));line-height:.88;text-transform:uppercase;letter-spacing:max(var(--h-tr),-.02em);overflow-wrap:anywhere}
.hero-poster .hero-title{font:var(--h-w) clamp(22px,2.6vw,34px)/1.15 var(--font-heading);max-width:22ch;margin-top:var(--s4)}
.hero-poster .btn-main{background:var(--primary-contrast);color:var(--primary)}
.hero-poster .btn-ghost{color:var(--primary-contrast)}
.hero-poster .hero-meta a{color:inherit}
.hero-pics{position:relative;margin-top:var(--s7)}
.hero-pic{width:100%;object-fit:cover;border-radius:var(--img-r)}
.hero-poster .hero-pic{aspect-ratio:4/3;rotate:-2deg;outline:6px solid var(--primary-contrast)}
.hero-poster .sticker{right:-6px;top:-40px}
@media (min-width:860px){
.hero-poster{padding:var(--s8) 0 var(--s9)}
.hero-poster .hero-in{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);column-gap:var(--s8);align-items:end}
.hero-poster h1{grid-column:1/-1}
.hero-poster .hero-copy{display:contents}
.hero-poster .hero-kind{grid-column:1/-1}
.hero-poster .hero-title,.hero-poster .actions,.hero-poster .hero-meta{grid-column:1}
.hero-poster .hero-pics{grid-column:2;grid-row:3/span 3;margin-top:var(--s6)}
.hero-poster.hero-nophoto .hero-title{max-width:30ch}
}
/* collage: big name on the page, two photos overlapping like prints on a table */
.hero-collage{padding:var(--s6) 0 var(--s8);background:var(--bg)}
.hero-collage .hero-in{display:grid;gap:var(--s6)}
.hero-collage .hero-pics{order:-1;margin:0 0 var(--s4)}
.hero-collage .hero-pic{aspect-ratio:4/5;max-height:44svh;rotate:2deg;box-shadow:0 30px 60px -30px var(--scrim)}
.hero-collage.hero-two .hero-pic:first-child{width:78%;margin-left:auto}
.hero-collage .hero-pic2{position:absolute;left:0;bottom:-24px;width:48%;aspect-ratio:1;rotate:-6deg;outline:8px solid var(--surface)}
.hero-collage .sticker{left:auto;right:-4px;bottom:-20px}
.hero-collage.hero-two .sticker{top:-14px;bottom:auto;left:38%}
.hero-collage h1{font-size:calc(var(--h1)*1.05)}
@media (min-width:860px){
.hero-collage{padding:var(--s8) 0 var(--s9)}
.hero-collage .hero-in{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--s8);align-items:center}
.hero-collage .hero-pics{order:0;margin:0}
.hero-collage .hero-pic{max-height:720px}
.hero-collage .hero-pic2{left:-14%;bottom:-48px}
}
`;
