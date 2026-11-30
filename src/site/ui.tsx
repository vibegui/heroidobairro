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
export const wazeLink = (q: string) => `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`;
export const mapsSearch = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

/**
 * One icon family: 24px grid, 1.75 stroke, round joins, always currentColor (an icon sits on whatever
 * the text sits on, so it can never vanish on a dark button). Size defaults to 1.15em of the text.
 */
const Icon = ({ children, size }: { children: unknown; size?: number }) => (
	<svg
		class="ico"
		width={size ?? "1.15em"}
		height={size ?? "1.15em"}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.75"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{children}
	</svg>
);

/** WhatsApp: the speech bubble with its tail bottom-left and the handset inside, drawn in the same stroke. */
export const WhatsIcon = ({ size }: { size?: number } = {}) => (
	<Icon size={size}>
		<path d="M3.6 20.4l1.2-4.1A8.6 8.6 0 1 1 8 19.4Z" />
		<path d="M9.1 8.6c.3-.6.7-.7 1.1-.6l.9 2c.1.3 0 .6-.2.8l-.5.5a5.4 5.4 0 0 0 2.4 2.4l.5-.5c.2-.2.5-.3.8-.2l2 .9c.1.4 0 .8-.6 1.1-.7.4-1.6.5-2.6.1a8.5 8.5 0 0 1-4.1-4.1c-.4-1-.3-1.9.3-2.4Z" />
	</Icon>
);
export const PhoneIcon = ({ size }: { size?: number } = {}) => (
	<Icon size={size}>
		<path d="M6.3 3.5h2.4l1.3 4.1-1.9 1.4a11.6 11.6 0 0 0 5.9 5.9l1.4-1.9 4.1 1.3v2.4a2 2 0 0 1-2.1 2A15.5 15.5 0 0 1 4.3 5.6a2 2 0 0 1 2-2.1Z" />
	</Icon>
);
export const PinIcon = ({ size }: { size?: number } = {}) => (
	<Icon size={size}>
		<path d="M19 10c0 5.2-7 11.5-7 11.5S5 15.2 5 10a7 7 0 0 1 14 0Z" />
		<circle cx="12" cy="10" r="2.6" />
	</Icon>
);
export const ClockIcon = ({ size }: { size?: number } = {}) => (
	<Icon size={size}>
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7.5V12l3 2" />
	</Icon>
);
export const ArrowIcon = ({ size }: { size?: number } = {}) => (
	<Icon size={size}>
		<path d="M5 12h14M13 6l6 6-6 6" />
	</Icon>
);

const fmt = (n: number) => n.toFixed(1).replace(".", ",");

/** A rating worth showing: 4,0 or more, and not from a handful of reviews. Below that it hurts more than it helps. */
export const trusted = (rating?: number, reviews?: number) => !!rating && rating >= 4 && (reviews == null || reviews >= 10);

/** "4,6 · 212 avaliações no Google", the link (once) on "avaliações no Google". Plain text: the number is the proof. */
export const RatingLine = ({ rating, reviews, href }: { rating?: number; reviews?: number; href?: string }) => {
	if (!rating) return null;
	const said = reviews ? `${reviews.toLocaleString("pt-BR")} avaliações no Google` : "no Google";
	return (
		<p class="rating-line">
			<b>{fmt(rating)}</b> ·{" "}
			{href ? (
				<a href={href} target="_blank" rel="noopener">
					{said}
				</a>
			) : (
				said
			)}
		</p>
	);
};

export interface Contact {
	whatsapp?: string;
	phone?: string;
	mapsUrl?: string;
	name?: string;
	ctaLabel?: string;
}

/** Main button (WhatsApp, else call, else directions) + "Ligar" when there is both. */
export function Actions({ whatsapp, phone, mapsUrl, name, ctaLabel: label }: Contact) {
	// A label written for another action ("Como chegar" on the WhatsApp button) would lie: default instead.
	const ctaLabel = label && /chegar|rota|mapa/i.test(label) ? undefined : label;
	const main = whatsapp ? (
		<a class="btn btn-main" href={waLink(whatsapp, name)} target="_blank" rel="noopener">
			<WhatsIcon /> {ctaLabel || "Chamar no WhatsApp"}
		</a>
	) : phone ? (
		<a class="btn btn-main" href={telLink(phone)}>
			<PhoneIcon /> {ctaLabel || "Ligar"}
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

/**
 * Round sticker with the Google rating ("4,6 ★ no Google"), for the poster/collage heroes and the review
 * wall. Only a rating worth showing (trusted); otherwise nothing. Decorative tilt, real text.
 */
export const Sticker = ({ rating, reviews, class: cls = "" }: { rating?: number; reviews?: number; class?: string }) =>
	trusted(rating, reviews) ? (
		<p class={`sticker ${cls}`.trim()}>
			<b>{fmt(rating!)}</b>
			<span>{reviews ? `${reviews.toLocaleString("pt-BR")} avaliações` : "no Google"}</span>
		</p>
	) : null;

/** Shared CSS for the sticker (render.ts BASE has the rest of the primitives). */
export const STICKER_CSS = `
.sticker{position:absolute;z-index:2;display:grid;place-content:center;justify-items:center;gap:2px;width:clamp(104px,12vw,148px);aspect-ratio:1;margin:0;padding:var(--s2);border-radius:50%;background:var(--accent);color:var(--accent-contrast);text-align:center;rotate:-12deg;box-shadow:0 0 0 3px var(--accent),0 0 0 5px var(--accent-contrast)}
.sticker b{font:var(--h-w) clamp(34px,4vw,48px)/.9 var(--font-heading);letter-spacing:var(--h-tr)}
.sticker span{max-width:11ch;font:700 12px/1.15 var(--font-body)}
.sticker b::after{content:" ★";font-size:.5em;vertical-align:.5em}
`;
