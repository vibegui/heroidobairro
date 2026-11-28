import { Actions, mapsSearch, PinIcon, RatingChip, trusted } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "photo" | "split" | "centered" | "minimal" | "card";
	/** @title Nome do negócio */
	name: string;
	/** @title Rótulo acima do título (ex.: Padaria · Tijuca) */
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

const NEEDS_PHOTO = ["photo", "split", "card"];

/**
 * First screen. photo (full-bleed) · split (text + image) · centered (brand color, no photo needed)
 * · minimal (big type) · card (photo with a floating card). Photo variants fall back to centered.
 */
export default function Hero(p: Props) {
	const want = p.variant ?? (p.photo ? "photo" : "centered");
	const v = !p.photo && NEEDS_PHOTO.includes(want) ? "centered" : want;
	const facts = (p.address || p.hours?.length) && (
		<ul class="hero-facts" data-hours={p.hours?.length ? JSON.stringify(p.hours) : undefined}>
			{p.hours?.length ? (
				<li class="hero-open">
					<span class="open-now" data-open hidden />
				</li>
			) : null}
			{p.address && (
				<li>
					<PinIcon />
					<a href={p.mapsUrl || mapsSearch(p.address)} target="_blank" rel="noopener">
						{p.address}
					</a>
				</li>
			)}
		</ul>
	);
	return (
		<section id="top" class={`hero hero-${v}`}>
			{(v === "photo" || v === "card") && <img class="hero-bg" src={p.photo} alt="" fetchpriority="high" />}
			<div class="wrap hero-in">
				<div class="hero-copy">
					{p.eyebrow && <p class="eyebrow">{p.eyebrow}</p>}
					<h1>{p.title}</h1>
					{p.subtitle && <p class="lead">{p.subtitle}</p>}
					<Actions {...p} />
					{trusted(p.rating, p.reviews) && <RatingChip rating={p.rating} reviews={p.reviews} />}
					{facts}
				</div>
				{v === "split" && <img class="hero-img" src={p.photo} alt={p.name} fetchpriority="high" />}
			</div>
		</section>
	);
}

export const css = `
.hero{position:relative;overflow:hidden;isolation:isolate}
.hero h1{font-size:var(--h1);max-width:14ch;overflow-wrap:break-word;hyphens:auto}
.hero .lead{max-width:40ch}
.hero .actions{margin-top:calc(var(--space)*4)}
.hero-facts{list-style:none;display:flex;flex-wrap:wrap;gap:var(--space) calc(var(--space)*3);margin:calc(var(--space)*2.5) 0 0;padding:0;font-size:15px}
.hero-facts li{display:flex;align-items:center;gap:8px;min-width:0}
.hero-facts a{overflow-wrap:anywhere}
.hero-open:has([hidden]){display:none}
.hero-facts svg{flex:none;width:18px;height:18px;opacity:.8}
.hero-facts a{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.hero-photo{display:flex;align-items:flex-end;min-height:min(88svh,800px);padding:calc(var(--space)*16) 0 calc(var(--space)*8);background:var(--text);color:var(--on-photo)}
.hero-photo::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,transparent 15%,color-mix(in srgb,var(--scrim) 62%,transparent) 50%,var(--scrim))}
.hero-photo h1,.hero-photo .lead{text-shadow:0 2px 24px color-mix(in srgb,var(--scrim) 70%,transparent)}
.hero-photo .eyebrow{color:inherit;opacity:.9}
.hero-photo .btn-main,.hero-centered .btn-main{background:var(--accent);color:var(--accent-contrast)}
.hero-split{background:var(--tint);padding:calc(var(--space)*7) 0 calc(var(--space)*8)}
.hero-split .hero-in{display:grid;gap:calc(var(--space)*5);align-items:center}
.hero-img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--img-r);box-shadow:var(--shadow)}
.hero-centered{background:var(--primary);color:var(--primary-contrast);text-align:center;padding:calc(var(--space)*13) 0}
.hero-centered .eyebrow{color:inherit;opacity:.85}
.hero-centered h1,.hero-centered .lead{margin-inline:auto}
.hero-centered .actions,.hero-centered .hero-facts{justify-content:center}
.hero-minimal{padding:calc(var(--space)*11) 0 calc(var(--space)*10);border-bottom:1px solid var(--line)}
.hero-minimal h1{font-size:calc(var(--h1)*1.18);max-width:12ch;letter-spacing:calc(var(--h-tr) - .015em)}
.hero-minimal h1::after{content:"";display:block;width:96px;height:6px;margin-top:calc(var(--space)*3);background:var(--accent)}
.hero-minimal .lead{font-size:clamp(19px,2.4vw,24px)}
.hero-card{display:flex;align-items:flex-end;min-height:min(94svh,820px);padding:calc(var(--space)*36) 0 calc(var(--space)*4);background:var(--text)}
.hero-card .hero-copy{max-width:600px;padding:calc(var(--space)*4);border-radius:var(--card-r);background:var(--surface);color:var(--text);box-shadow:var(--shadow)}
.hero-card h1{font-size:calc(var(--h1)*.66)}
@media (min-width:860px){
.hero-split .hero-in{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:calc(var(--space)*8)}
.hero-split h1{font-size:min(var(--h1),6.6vw)}
.hero-split .hero-img{aspect-ratio:4/5;max-height:660px}
.hero-card{padding-bottom:calc(var(--space)*8)}
.hero-card .hero-copy{padding:calc(var(--space)*6)}
}
`;
