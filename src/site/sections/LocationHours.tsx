import { ClockIcon, mapsSearch, PhoneIcon, PinIcon, telLink, WhatsIcon, waLink } from "../ui.tsx";

/** @titleBy days */
export interface Hours {
	/** @title Dias (ex.: Seg a Sex) */
	days: string;
	/** @title Horário (ex.: 7h às 20h) */
	time: string;
}

export interface Props {
	/** @title Variação */
	variant?: "map" | "cards" | "banner";
	/** @title Título */
	title?: string;
	/** @title Endereço */
	address?: string;
	/** @title Link do Google Maps */
	mapsUrl?: string;
	/** @title Horários */
	hours?: Hours[];
	/** @title Telefone */
	phone?: string;
	/** @title WhatsApp */
	whatsapp?: string;
}

/** Where and when. map (info + map) · cards (address / hours / contact) · banner (wide map with a card). No-key Google embed. */
export default function LocationHours({ variant = "map", title = "Como chegar", address, mapsUrl, hours = [], phone, whatsapp }: Props) {
	const v = !address && variant !== "cards" ? "cards" : variant;
	const directions = mapsUrl || (address ? mapsSearch(address) : undefined);
	const map = address && (
		<iframe
			class="lh-map"
			title={`Mapa: ${address}`}
			src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`}
			loading="lazy"
			referrerpolicy="no-referrer-when-downgrade"
		/>
	);
	const go = directions && (
		<a class="btn lh-go" href={directions} target="_blank" rel="noopener">
			<PinIcon /> Como chegar
		</a>
	);
	const dataHours = hours.length ? JSON.stringify(hours) : undefined;
	const table = hours.length > 0 && (
		<div class="lh-when">
			<span class="open-now" data-open hidden />
		<table class="lh-hours">
			<tbody>
				{hours.map((h) => (
					<tr class={/fechad/i.test(h.time) ? "lh-closed" : undefined}>
						<th scope="row">{h.days}</th>
						<td>{h.time}</td>
					</tr>
				))}
			</tbody>
		</table>
		</div>
	);
	const contact = (
		<>
			{phone && (
				<a href={telLink(phone)}>
					<PhoneIcon /> {phone}
				</a>
			)}
			{whatsapp && (
				<a href={waLink(whatsapp)} target="_blank" rel="noopener">
					<WhatsIcon /> {phone ? "WhatsApp" : `WhatsApp ${whatsapp}`}
				</a>
			)}
		</>
	);
	const head = (
		<>
			<h2>{title}</h2>
		</>
	);

	if (v === "cards")
		return (
			<section id="onde" class="sec lh lh-v-cards" data-hours={dataHours}>
				<div class="wrap">
					{head}
					<div class="lh-grid">
						{address && (
							<div class="lh-card">
								<PinIcon />
								<h3>Endereço</h3>
								<p>{address}</p>
								{directions && (
									<a href={directions} target="_blank" rel="noopener">
										Como chegar →
									</a>
								)}
							</div>
						)}
						{table && (
							<div class="lh-card">
								<ClockIcon />
								<h3>Horários</h3>
								{table}
							</div>
						)}
						{(phone || whatsapp) && (
							<div class="lh-card lh-contact">
								<PhoneIcon />
								<h3>Contato</h3>
								{contact}
							</div>
						)}
						{!address && !table && !phone && !whatsapp && go}
					</div>
				</div>
			</section>
		);

	const info = (
		<div class="lh-info">
			{v === "banner" ? <h2>{title}</h2> : head}
			<ul class="lh-facts">
				<li>
					<PinIcon />
					<span>{address}</span>
				</li>
				{table && (
					<li>
						<ClockIcon />
						{table}
					</li>
				)}
				{(phone || whatsapp) && <li class="lh-contact">{contact}</li>}
			</ul>
			{go}
		</div>
	);
	return (
		<section id="onde" class={`sec lh lh-v-${v}`} data-hours={dataHours}>
			<div class="wrap lh-wrap">
				{info}
				{map}
			</div>
		</section>
	);
}

export const css = `
.lh svg{flex:none;color:var(--primary)}
.lh-hours{border-collapse:collapse;font-size:17px}
.lh-when .open-now{display:flex;margin-bottom:calc(var(--space)*1.25);font-size:15px}
.lh-go{margin-top:calc(var(--space)*3.5)}
.lh-hours th{text-align:left;font-weight:500;padding:0 calc(var(--space)*2.75) 6px 0;color:var(--muted)}
.lh-hours td{padding:0 0 6px;font-weight:600}
.lh-closed th,.lh-closed td{color:var(--muted);font-weight:400}
.lh-contact{display:flex;flex-wrap:wrap;gap:var(--space) calc(var(--space)*3)}
.lh-contact a{display:inline-flex;align-items:center;gap:var(--space);font-weight:600}
.lh-map{display:block;width:100%;aspect-ratio:4/3;border:0;border-radius:var(--img-r);background:var(--surface);box-shadow:var(--shadow-sm);filter:saturate(.85)}
.lh-facts{list-style:none;margin:0;padding:0;display:grid;gap:calc(var(--space)*2.25)}
.lh-facts li{display:flex;gap:calc(var(--space)*1.75);align-items:flex-start;font-size:18px}
.lh-facts svg{margin-top:3px}
.lh-v-map .lh-wrap{display:grid;gap:calc(var(--space)*5)}
.lh-grid{display:grid;gap:calc(var(--space)*2);grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.lh-card{display:flex;flex-direction:column;gap:var(--space);padding:calc(var(--space)*3.5);border-radius:var(--card-r);background:var(--card-bg);border:var(--card-bd);box-shadow:var(--shadow-sm)}
.lh-card svg{width:28px;height:28px;margin-bottom:var(--space)}
.lh-card h3{font-size:21px}
.lh-card p{margin:0}
.lh-card>a{margin-top:auto;padding-top:var(--space);font-weight:600;color:var(--primary);min-height:44px;display:inline-flex;align-items:center}
.lh-card.lh-contact{flex-direction:column;flex-wrap:nowrap}
.lh-card.lh-contact>a{margin-top:0;padding-top:0;font:var(--h-w) 20px/1.25 var(--font-heading);color:var(--text)}
.lh-card.lh-contact>a:last-of-type:not(:first-of-type){margin-top:auto;color:var(--primary);font:600 16px var(--font-body)}
.lh-card a svg{display:none}
.lh-v-banner .lh-wrap{position:relative;display:grid;gap:calc(var(--space)*3)}
.lh-v-banner .lh-info{padding:calc(var(--space)*4);border-radius:var(--card-r);background:var(--surface);border:var(--card-bd)}
.lh-v-banner h2{font-size:clamp(28px,4vw,40px);margin-bottom:calc(var(--space)*3)}
.lh-v-banner .lh-map{aspect-ratio:4/3}
@media (min-width:860px){
.lh-v-map .lh-wrap{grid-template-columns:1fr 1.1fr;align-items:center;gap:calc(var(--space)*7)}
.lh-v-banner .lh-map{aspect-ratio:auto;height:560px}
.lh-v-banner .lh-info{position:absolute;z-index:1;right:56px;top:50%;translate:0 -50%;max-width:440px;box-shadow:var(--shadow)}
}
`;
