// Shared bits for the sections: contact links and a few inline icons (no icon font, no JS).

const digits = (s: string) => s.replace(/\D/g, "");
/** BR number → +55 E.164 digits. */
const br = (s: string) => {
	const d = digits(s).replace(/^0+/, "");
	return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
};

export const waLink = (whatsapp: string, name?: string) =>
	`https://wa.me/${br(whatsapp)}?text=${encodeURIComponent(`Olá${name ? `, ${name}` : ""}! Vi o site e queria saber mais.`)}`;
export const telLink = (phone: string) => `tel:+${br(phone)}`;
export const mapsSearch = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

const Svg = ({ d, size = 20 }: { d: string; size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d={d} />
	</svg>
);

export const WhatsIcon = ({ size }: { size?: number }) => (
	<Svg
		size={size}
		d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 1.8a8.2 8.2 0 1 1-4.2 15.3l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 0 1 12 3.8Zm-3.3 4.4c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3 2.4 1 2.9.8 3.4.7.5 0 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4l-.5-.3-1.8-.9c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.5l-.8-2c-.2-.5-.4-.5-.6-.5h-.5Z"
	/>
);
export const PhoneIcon = () => (
	<Svg d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z" />
);
export const PinIcon = () => (
	<Svg d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
);
export const ClockIcon = () => (
	<Svg d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.5 2.1-.8 1.3L11 13V7h2v5.4Z" />
);
export const Stars = ({ rating }: { rating: number }) => (
	<span class="stars" role="img" aria-label={`${rating.toFixed(1).replace(".", ",")} de 5 estrelas`}>
		<i style={`--fill:${Math.max(0, Math.min(100, (rating / 5) * 100))}%`}>★★★★★</i>
	</span>
);

const fmt = (n: number) => n.toFixed(1).replace(".", ",");

/** A rating worth showing: 4,0 or more, and not from a handful of reviews. Below that it hurts more than it helps. */
export const trusted = (rating?: number, reviews?: number) => !!rating && rating >= 4 && (reviews == null || reviews >= 10);

/** "★★★★★ 4,6 · 212 avaliações no Google" */
export const RatingChip = ({ rating, reviews }: { rating?: number; reviews?: number }) =>
	rating ? (
		<p class="chip-rating">
			<Stars rating={rating} /> <b>{fmt(rating)}</b>
			{!!reviews && <span>· {reviews} avaliações no Google</span>}
		</p>
	) : null;

export interface Contact {
	whatsapp?: string;
	phone?: string;
	mapsUrl?: string;
	name?: string;
	ctaLabel?: string;
}

/** Main button (WhatsApp, else call, else directions) + "Ligar" when there is both. */
export function Actions({ whatsapp, phone, mapsUrl, name, ctaLabel }: Contact) {
	const main = whatsapp ? (
		<a class="btn btn-main" href={waLink(whatsapp, name)} target="_blank" rel="noopener">
			<WhatsIcon /> {ctaLabel || "Chamar no WhatsApp"}
		</a>
	) : phone ? (
		<a class="btn btn-main" href={telLink(phone)}>
			<PhoneIcon /> {ctaLabel || "Ligar agora"}
		</a>
	) : mapsUrl ? (
		<a class="btn btn-main" href={mapsUrl} target="_blank" rel="noopener">
			<PinIcon /> Como chegar
		</a>
	) : null;
	if (!main) return null;
	return (
		<div class="actions">
			{main}
			{whatsapp && phone && (
				<a class="btn btn-ghost" href={telLink(phone)}>
					<PhoneIcon /> Ligar
				</a>
			)}
		</div>
	);
}

export const initial = (name: string) => name.trim().charAt(0).toUpperCase();
