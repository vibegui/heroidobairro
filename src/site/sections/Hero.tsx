import { Actions, initial, mapsSearch, PinIcon, RatingChip } from "../ui.tsx";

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
	return (
		<section id="top" class={`hero hero-${v}`}>
			{(v === "photo" || v === "card") && <img class="hero-bg" src={p.photo} alt="" fetchpriority="high" />}
			{v === "centered" && (
				<span class="hero-letter" aria-hidden="true">
					{initial(p.name)}
				</span>
			)}
			<div class="wrap hero-in">
				<div class="hero-copy">
					{p.eyebrow && <p class="eyebrow">{p.eyebrow}</p>}
					<h1>{p.title}</h1>
					{p.subtitle && <p class="lead">{p.subtitle}</p>}
					<Actions {...p} />
					<RatingChip rating={p.rating} reviews={p.reviews} />
					{(p.address || p.hours?.length) && (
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
					)}
				</div>
				{v === "split" && <img class="hero-img" src={p.photo} alt={p.name} fetchpriority="high" />}
			</div>
		</section>
	);
}

export const css = `
.hero{position:relative;overflow:hidden;isolation:isolate}
.hero h1{font-size:clamp(40px,8.6vw,80px);max-width:15ch}
.hero .lead{max-width:38ch}
.hero .actions{margin-top:calc(var(--space)*4)}
.hero-facts{list-style:none;display:flex;flex-wrap:wrap;gap:var(--space) calc(var(--space)*3);margin:calc(var(--space)*2.5) 0 0;padding:0;font-size:15px}
.hero-facts li{display:flex;align-items:center;gap:8px}
.hero-open:has([hidden]){display:none}
.hero-facts svg{flex:none;width:18px;height:18px;opacity:.8}
.hero-facts a{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.hero-centered .hero-facts{justify-content:center}
.hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.hero-photo{display:flex;align-items:flex-end;min-height:min(88svh,780px);padding:calc(var(--space)*16) 0 calc(var(--space)*8);background:var(--text);color:var(--on-photo)}
.hero-photo::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,transparent 10%,color-mix(in srgb,var(--scrim) 70%,transparent) 45%,var(--scrim))}
.hero-photo h1,.hero-photo .lead{text-shadow:0 2px 18px var(--scrim)}
.hero-photo .eyebrow{color:inherit;opacity:.9}
.hero-photo .btn-main,.hero-centered .btn-main{background:var(--accent);color:var(--accent-contrast)}
.hero-split{background:var(--tint);padding:calc(var(--space)*7) 0 calc(var(--space)*8)}
.hero-split .hero-in{display:grid;gap:calc(var(--space)*5);align-items:center}
.hero-img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:calc(var(--radius)*1.5);box-shadow:0 30px 60px -30px var(--scrim)}
.hero-centered{background:radial-gradient(110% 80% at 85% 0%,color-mix(in srgb,var(--accent) 45%,transparent),transparent 60%),var(--primary);color:var(--primary-contrast);text-align:center;padding:calc(var(--space)*12) 0 calc(var(--space)*12)}
.hero-centered .eyebrow{color:inherit;opacity:.85}
.hero-centered h1,.hero-centered .lead{margin-inline:auto}
.hero-centered .actions{justify-content:center}
.hero-letter{position:absolute;left:50%;bottom:-.36em;translate:-50% 0;z-index:-1;font:700 clamp(300px,62vw,660px)/1 var(--font-heading);opacity:.09;pointer-events:none}
.hero-minimal{padding:calc(var(--space)*11) 0 calc(var(--space)*10);border-bottom:1px solid var(--line)}
.hero-minimal h1{font-size:clamp(50px,11vw,128px);max-width:12ch;letter-spacing:-.035em}
.hero-minimal h1::after{content:"";display:block;width:96px;height:8px;margin-top:calc(var(--space)*3);border-radius:99px;background:var(--accent)}
.hero-minimal .lead{font-size:clamp(19px,2.4vw,24px)}
.hero-card{display:flex;align-items:flex-end;min-height:min(94svh,820px);padding:calc(var(--space)*36) 0 calc(var(--space)*4);background:var(--text)}
.hero-card .hero-copy{max-width:580px;padding:calc(var(--space)*4);border-radius:calc(var(--radius)*1.5);background:var(--surface);color:var(--text);box-shadow:0 30px 70px -20px var(--scrim)}
.hero-card h1{font-size:clamp(34px,6vw,58px)}
@media (min-width:860px){
.hero-split .hero-in{grid-template-columns:1.05fr .95fr;gap:calc(var(--space)*8)}
.hero-split .hero-img{aspect-ratio:4/5;max-height:640px}
.hero-card{padding-bottom:calc(var(--space)*8)}
.hero-card .hero-copy{padding:calc(var(--space)*6)}
}
`;
