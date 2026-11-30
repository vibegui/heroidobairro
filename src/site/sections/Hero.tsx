import { Actions, mapsSearch, RatingLine, Sticker, trusted } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "photo" | "split" | "centered" | "minimal" | "card" | "poster" | "collage" | "type" | "board" | "ticket" | "cover" | "map" | "frame";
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
 * without a photo too) · collage (big name beside two overlapping tilted photos) · type (the name set
 * edge to edge with the photo as a pill between its words) · board (a lanchonete letter board: white
 * letters on black felt, photo beside) · ticket (a perforated ticket: name and title on the stub,
 * rating/address/open-now on the tear-off) · cover (a newspaper or magazine cover: masthead, rules,
 * headline, photo with the address as its caption) · map (the street map full bleed with a card on it;
 * needs the address) · frame (everything centered inside an ornamental frame the direction draws:
 * azulejo, cordel woodcut border). Photo variants fall back to centered; map without address too.
 */
export default function Hero(p: Props) {
	const want = p.variant ?? (p.photo ? "photo" : "centered");
	const v = (!p.photo && NEEDS_PHOTO.includes(want)) || (want === "map" && !p.address) ? "centered" : want;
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
	const head = (
		<>
			{kind && <p class="hero-kind">{kind}</p>}
			<h1>{p.name}</h1>
			{p.title && p.title !== p.name && <p class="hero-title">{p.title}</p>}
		</>
	);
	if (v === "type") {
		// The photo sits inside the name, after its first word (or after it, for one-word names).
		const words = p.name.split(/\s+/);
		const cut = Math.max(1, Math.ceil(words.length / 2) - (words.length > 2 ? 1 : 0));
		const pill = p.photo && <img class="hero-pill" src={p.photo} alt="" fetchpriority="high" />;
		return (
			<section id="top" class={`hero hero-type${long}`} style={`--fit:${fit(p.name)}`}>
				<div class="wrap hero-in">
					{kind && <p class="hero-kind">{kind}</p>}
					<h1>
						{words.slice(0, cut).join(" ")} {pill} {words.slice(cut).join(" ")}
					</h1>
					<div class="hero-row">
						<div>
							{p.title && p.title !== p.name && <p class="hero-title">{p.title}</p>}
							{p.subtitle && <p class="lead">{p.subtitle}</p>}
						</div>
						<div>
							<Actions {...p} />
							{meta}
						</div>
					</div>
				</div>
			</section>
		);
	}
	if (v === "board" || v === "frame" || v === "ticket") {
		const rated = trusted(p.rating, p.reviews);
		return (
			<section id="top" class={`hero hero-${v}${long}${p.photo ? "" : " hero-nophoto"}`}>
				<div class="wrap hero-in">
					<div class="hero-panel">
						<div class="hero-copy">
							{head}
							{p.subtitle && <p class="lead">{p.subtitle}</p>}
							<Actions {...p} />
							{v !== "ticket" && meta}
						</div>
						{v === "ticket" && (
							<div class="hero-stub">
								{rated && <RatingLine rating={p.rating} reviews={p.reviews} />}
								{meta}
								{!rated && !meta && <p class="hero-stub-name">{p.name}</p>}
							</div>
						)}
					</div>
					{p.photo && <img class="hero-img" src={p.photo} alt={p.name} fetchpriority="high" />}
				</div>
			</section>
		);
	}
	if (v === "cover") {
		return (
			<section id="top" class={`hero hero-cover${long}${p.photo ? "" : " hero-nophoto"}`} style={`--fit:${fit(p.name)}`}>
				<div class="wrap hero-in">
					<h1>{p.name}</h1>
					<p class="hero-dateline">
						<span>{kind}</span>
						{trusted(p.rating, p.reviews) && <span>Nota {p.rating!.toFixed(1).replace(".", ",")} no Google</span>}
					</p>
					<div class="hero-grid">
						<div class="hero-copy">
							{p.title && p.title !== p.name && <p class="hero-title">{p.title}</p>}
							{p.subtitle && <p class="lead">{p.subtitle}</p>}
							<Actions {...p} />
							{meta}
						</div>
						{p.photo && (
							<figure class="hero-fig">
								<img class="hero-img" src={p.photo} alt={p.name} fetchpriority="high" />
								{p.address && <figcaption>{p.address}</figcaption>}
							</figure>
						)}
					</div>
				</div>
			</section>
		);
	}
	if (v === "map") {
		return (
			<section id="top" class={`hero hero-map${long}`}>
				<div class="hero-mapbg" aria-hidden="true">
					<iframe title="" tabindex={-1} loading="eager" src={`https://www.google.com/maps?q=${encodeURIComponent(p.address!)}&z=16&output=embed`} referrerpolicy="no-referrer-when-downgrade" />
				</div>
				<div class="wrap hero-in">
					<div class="hero-copy">
						{head}
						<p class="hero-where">
							<a href={p.mapsUrl || mapsSearch(p.address!)} target="_blank" rel="noopener">
								{p.address}
							</a>
						</p>
						<Actions {...p} />
						{p.hours?.length ? (
							<ul class="hero-meta" data-hours={JSON.stringify(p.hours)}>
								<li class="hero-open">
									<span class="open-now" data-open hidden />
								</li>
							</ul>
						) : null}
					</div>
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
/* type: the name edge to edge, the photo as a pill inside it */
.hero-type{padding:var(--s7) 0 var(--s8)}
.hero-type h1{max-width:none;font-size:min(150px,calc(var(--fit)*.82vw));line-height:.95;text-transform:var(--h-case)}
.hero-pill{display:inline-block;height:.78em;width:1.7em;object-fit:cover;vertical-align:-.06em;border-radius:999px;margin:0 .04em}
.hero-row{display:grid;gap:var(--s5);margin-top:var(--s6);padding-top:var(--s5);border-top:1px solid var(--line-strong)}
.hero-row .actions{margin-top:0}
@media (min-width:860px){.hero-row{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:var(--s8);align-items:start}.hero-row .hero-title{margin-top:0}}
/* board / frame / ticket: one panel, the photo beside it */
.hero-board,.hero-frame,.hero-ticket{padding:var(--s6) 0 var(--s8)}
.hero-board .hero-in,.hero-frame .hero-in,.hero-ticket .hero-in{display:grid;gap:var(--s6);align-items:center}
.hero-panel{position:relative;min-width:0}
.hero-board .hero-img,.hero-frame .hero-img,.hero-ticket .hero-img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--img-r)}
.hero-board .hero-panel{padding:var(--s6) var(--s5);border-radius:var(--card-r);background-color:var(--text);color:var(--bg);background-image:repeating-linear-gradient(0deg,color-mix(in srgb,var(--bg) 9%,transparent) 0 2px,transparent 2px 14px);box-shadow:inset 0 0 0 10px color-mix(in srgb,var(--bg) 8%,var(--text)),inset 0 0 0 12px color-mix(in srgb,var(--bg) 25%,transparent)}
.hero-board h1{font-family:var(--font-heading);text-transform:uppercase;letter-spacing:.04em;font-size:calc(var(--h1)*.78);max-width:14ch}
.hero-board .hero-kind,.hero-board .hero-title{font-family:var(--font-body);text-transform:uppercase;letter-spacing:.12em;font-weight:700}
.hero-board .hero-title{font-size:clamp(16px,1.6vw,19px);color:var(--accent-on-text)}
.hero-board .btn-main{background:var(--accent);color:var(--accent-contrast)}
.hero-board .btn-ghost{color:var(--bg)}
.hero-board .hero-meta a{color:inherit}
/* the panel paints its own ground: personality colors for headings and ghost buttons would vanish on it */
.hero.hero-board h1,.hero.hero-ticket h1{color:inherit;text-shadow:none}
.hero.hero-board .btn-ghost{background:transparent;color:var(--bg);border-color:currentColor;box-shadow:none}
.hero.hero-ticket .btn-ghost{background:transparent;color:var(--primary-contrast);border-color:currentColor;box-shadow:none}
.hero-frame .hero-panel{padding:var(--s7) var(--s5);text-align:center;background:var(--surface);border:3px solid var(--primary);outline:1px solid var(--primary);outline-offset:-12px;border-radius:var(--card-r)}
.hero-frame .hero-panel::before{content:"";position:absolute;inset:-3px;z-index:-1;margin:calc(-1*min(30px,var(--gutter) - 2px));background:var(--frame-bg,var(--primary));background-size:var(--frame-size,auto);border-radius:calc(var(--card-r) + 6px)}
.hero-frame{isolation:isolate}
.hero-frame .hero-copy{max-width:none;display:grid;justify-items:center}
.hero-frame h1{margin-inline:auto}
.hero-frame .hero-title{margin-inline:auto}
.hero-frame .actions,.hero-frame .hero-meta{justify-content:center}
.hero-ticket .hero-panel{display:grid;background:var(--primary);color:var(--primary-contrast);border-radius:var(--card-r)}
.hero-ticket .hero-copy{padding:var(--s6) var(--s5)}
.hero-ticket h1{font-size:calc(var(--h1)*.8)}
.hero-ticket .btn-main{background:var(--primary-contrast);color:var(--primary)}
.hero-ticket .btn-ghost{color:var(--primary-contrast)}
.hero-stub{display:grid;align-content:center;gap:var(--s2);padding:var(--s5);border-top:2px dashed color-mix(in srgb,var(--primary-contrast) 55%,transparent);font-size:15px}
.hero-stub .rating-line,.hero-stub .rating-line b,.hero-stub .hero-meta a{color:inherit}
.hero-stub .hero-meta{margin:0}
.hero-stub-name{margin:0;font:var(--h-w) 22px/1.1 var(--font-heading)}
@media (min-width:860px){
.hero-board .hero-in,.hero-ticket .hero-in{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:var(--s7)}
.hero-board.hero-nophoto .hero-in,.hero-ticket.hero-nophoto .hero-in,.hero-frame.hero-nophoto .hero-in{grid-template-columns:minmax(0,880px);justify-content:center}
.hero-board .hero-panel{padding:var(--s8) var(--s7)}
.hero-frame .hero-in{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:var(--s8)}
.hero-frame .hero-img{aspect-ratio:4/5;max-height:680px}
.hero-ticket .hero-panel{grid-template-columns:minmax(0,1fr) 220px}
.hero-ticket .hero-stub{border-top:0;border-left:2px dashed color-mix(in srgb,var(--primary-contrast) 55%,transparent)}
.hero-ticket .hero-panel{--notch:radial-gradient(circle at calc(100% - 220px) 0,transparent 16px,var(--text) 16.5px) top/100% 51% no-repeat,radial-gradient(circle at calc(100% - 220px) 100%,transparent 16px,var(--text) 16.5px) bottom/100% 51% no-repeat;-webkit-mask:var(--notch);mask:var(--notch)}
}
/* cover: a newspaper front page */
.hero-cover{padding:var(--s5) 0 var(--s8)}
.hero-cover h1{max-width:none;font-size:min(170px,calc(var(--fit)*.9vw));line-height:.9;text-align:center;padding-bottom:var(--s3);border-bottom:6px double var(--text)}
.hero-dateline{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--s1) var(--s4);margin:0;padding:var(--s2) 0;border-bottom:1px solid var(--text);font:700 13px/1.3 var(--font-body);letter-spacing:.06em;text-transform:uppercase}
.hero-grid{display:grid;gap:var(--s6);margin-top:var(--s6)}
.hero-cover .hero-title{margin:0;font:var(--h-w) clamp(30px,4.4vw,58px)/1.02 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case);max-width:18ch}
.hero-cover .lead{font-size:18px}
.hero-fig{margin:0}
.hero-fig .hero-img{aspect-ratio:4/3}
.hero-fig figcaption{margin-top:var(--s2);padding-top:var(--s2);border-top:1px solid var(--line-strong);font-size:14px;color:var(--muted)}
@media (min-width:860px){.hero-grid{grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:var(--s7)}.hero-cover .hero-copy{padding-right:var(--s6);border-right:1px solid var(--line-strong)}.hero-cover.hero-nophoto .hero-grid{grid-template-columns:1fr}.hero-cover.hero-nophoto .hero-copy{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:0 var(--s7);padding:0;border:0}.hero-cover.hero-nophoto .hero-title{grid-row:span 3;max-width:none;font-size:clamp(40px,5.4vw,76px)}.hero-cover.hero-nophoto .lead{margin-top:0}}
/* map: the street is the picture */
.hero-map{display:grid;min-height:min(78svh,760px);padding:var(--s5) 0}
.hero-mapbg{position:absolute;inset:0;z-index:-1;overflow:hidden;background-color:var(--tint);background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:48px 48px}
.hero-mapbg iframe{position:absolute;left:-10%;top:-200px;width:120%;height:calc(100% + 400px);border:0;pointer-events:none;filter:saturate(.6) contrast(.95)}
.hero-map .hero-in{display:flex;align-items:flex-end;width:100%}
.hero-map .hero-copy{padding:var(--s6) var(--s5);border-radius:var(--card-r);background:var(--surface);color:var(--text);border:var(--card-bd);box-shadow:0 30px 60px -30px var(--scrim)}
.hero-map h1{font-size:calc(var(--h1)*.7)}
.hero-where{margin:var(--s4) 0 0;font:var(--h-w) clamp(20px,2.2vw,26px)/1.25 var(--font-heading);letter-spacing:var(--h-tr)}
.hero-where a{text-decoration-thickness:2px;text-decoration-color:var(--primary)}
@media (min-width:860px){.hero-map .hero-in{align-items:center}.hero-map .hero-copy{padding:var(--s7)}}
`;
