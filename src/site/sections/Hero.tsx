import { Cta, PhoneIcon, Stars, telLink } from "../ui.tsx";

export interface Props {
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
	 * @title Foto de fundo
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
}

/** First screen: who they are, why come, one button. Photo full-bleed when there is one. */
export default function Hero(p: Props) {
	return (
		<section id="inicio" class={`hero${p.photo ? " has-photo" : ""}`}>
			{p.photo ? (
				<img class="hero-bg" src={p.photo} alt="" fetchpriority="high" />
			) : (
				<span class="hero-letter" aria-hidden="true">
					{p.name.trim().charAt(0).toUpperCase()}
				</span>
			)}
			<div class="wrap hero-in">
				{p.eyebrow && <p class="eyebrow">{p.eyebrow}</p>}
				<h1>{p.title}</h1>
				{p.subtitle && <p class="lead">{p.subtitle}</p>}
				<div class="actions">
					<Cta whatsapp={p.whatsapp} phone={p.phone} mapsUrl={p.mapsUrl} name={p.name} label={p.ctaLabel} />
					{p.whatsapp && p.phone && (
						<a class="btn btn-ghost" href={telLink(p.phone)}>
							<PhoneIcon /> Ligar
						</a>
					)}
				</div>
				{!!p.rating && (
					<p class="rating-chip">
						<Stars rating={p.rating} /> <b>{p.rating.toFixed(1).replace(".", ",")}</b>
						{!!p.reviews && <span>· {p.reviews} avaliações no Google</span>}
					</p>
				)}
			</div>
		</section>
	);
}
