import { prettyTime } from "../hours.ts";
import { ArrowIcon, mapsSearch, PhoneIcon, PinIcon, telLink, WhatsIcon, waLink, wazeLink } from "../ui.tsx";

/** @titleBy days */
export interface Hours {
	/** @title Dias (ex.: Seg a Sex) */
	days: string;
	/** @title Horário (ex.: 7h às 20h) */
	time: string;
}

export interface Props {
	/** @title Variação */
	variant?: "map" | "cards" | "banner" | "poster" | "route";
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

/**
 * Where and when, said once: address, today's hours (today's row marked by the open-now script),
 * one "Como chegar" button, phone and WhatsApp as plain links, and a quiet map that is a picture
 * linking to directions (no scroll-trap, no Google info card).
 * map (info | map) · banner (wide map above, info below) · cards (no map: three columns) · poster (the
 * address set huge, like a street sign, with Google Maps and Waze buttons; hours beside) · route (wide
 * map, then a bar of big "Google Maps" / "Waze" buttons, then hours and contact).
 */
export default function LocationHours({ variant = "map", title = "Onde fica", address, mapsUrl, hours = [], phone, whatsapp }: Props) {
	const v = !address && variant !== "cards" ? "cards" : variant;
	const directions = mapsUrl || (address ? mapsSearch(address) : undefined);
	const go = address && directions && (
		<div class="actions lh-go2">
			<a class="btn" href={directions} target="_blank" rel="noopener">
				<PinIcon /> Google Maps
			</a>
			<a class="btn btn-ghost" href={wazeLink(address)} target="_blank" rel="noopener">
				<ArrowIcon /> Waze
			</a>
		</div>
	);
	const map = address && directions && (
		<a class="lh-map" href={directions} target="_blank" rel="noopener" aria-label={`Abrir ${address} no mapa`}>
			{/* Under the iframe: what shows while the map loads, or if it never does (a pin on the street grid, not a grey box). */}
			<span class="lh-map-ph" aria-hidden="true">
				<PinIcon size={30} />
				<span>{address.split(/\s+-\s+/)[0]}</span>
			</span>
			<iframe
				title={`Mapa: ${address}`}
				src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&z=16&output=embed`}
				loading="lazy"
				tabindex={-1}
				aria-hidden="true"
				referrerpolicy="no-referrer-when-downgrade"
			/>
		</a>
	);
	const dataHours = hours.length ? JSON.stringify(hours) : undefined;
	const when = hours.length > 0 && (
		<div class="lh-block">
			<h3>Horário</h3>
			<span class="open-now" data-open hidden />
			<table class="lh-hours">
				<tbody>
					{hours.map((h) => (
						<tr class={/fechad/i.test(h.time) ? "lh-closed" : undefined} data-days={h.days}>
							<th scope="row">{h.days}</th>
							<td>{prettyTime(h.time)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
	const where = address && (
		<div class="lh-block">
			<h3>Endereço</h3>
			<p class="lh-addr">{address}</p>
			{directions && (
				<a class="btn lh-go" href={directions} target="_blank" rel="noopener">
					<PinIcon /> Como chegar
				</a>
			)}
		</div>
	);
	const talk = (phone || whatsapp) && (
		<div class="lh-block">
			<h3>Fale com a gente</h3>
			<p class="lh-contact">
				{phone && (
					<a href={telLink(phone)}>
						<PhoneIcon /> {phone}
					</a>
				)}
				{whatsapp && (
					<a href={waLink(whatsapp)} target="_blank" rel="noopener">
						<WhatsIcon /> WhatsApp
					</a>
				)}
			</p>
		</div>
	);
	if (v === "poster" || v === "route")
		return (
			<section id="onde" class={`sec lh lh-v-${v}`} data-hours={dataHours}>
				<div class="wrap">
					<h2>{title}</h2>
					{v === "poster" ? (
						<div class="lh-poster">
							<div>
								<p class="lh-big">{address}</p>
								{go}
							</div>
							<div class="lh-info">
								{when}
								{talk}
							</div>
						</div>
					) : (
						<div class="lh-grid">
							{map}
							{go}
							<div class="lh-info">
								{when}
								{talk}
							</div>
						</div>
					)}
				</div>
			</section>
		);
	return (
		<section id="onde" class={`sec lh lh-v-${v}`} data-hours={dataHours}>
			<div class="wrap">
				<h2>{title}</h2>
				<div class="lh-grid">
					{v === "banner" && map}
					<div class="lh-info">
						{where}
						{when}
						{talk}
					</div>
					{v === "map" && map}
				</div>
			</div>
		</section>
	);
}

export const css = `
.lh h2{font-size:clamp(28px,3.4vw,44px)}
.lh h3{margin-bottom:var(--s3);font:600 13px/1.3 var(--font-body);letter-spacing:.02em;color:var(--muted);text-transform:none}
.lh-info{display:grid;gap:var(--s6);align-content:start}
.lh-block{min-width:0}
.lh-addr{margin:0;max-width:30ch;font:var(--h-w) clamp(20px,2vw,24px)/1.3 var(--font-heading);letter-spacing:var(--h-tr)}
.lh-go{margin-top:var(--s4)}
.lh .open-now{display:flex;margin-bottom:var(--s3);font-size:15px}
.lh-hours{border-collapse:collapse;width:100%;max-width:420px;font-size:16px;font-variant-numeric:tabular-nums}
.lh-hours th,.lh-hours td{padding:var(--s2) 0;border-bottom:1px solid var(--line);text-align:left;font-weight:400}
.lh-hours th{padding-right:var(--s5);color:var(--muted)}
.lh-hours td{text-align:right;white-space:nowrap}
.lh-hours tr.is-today th,.lh-hours tr.is-today td{color:var(--text);font-weight:700}
.lh-closed td{color:var(--muted)}
.lh-contact{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s5);margin:0}
.lh-contact a{display:inline-flex;align-items:center;gap:var(--s2);min-height:44px;font-weight:600;text-decoration:none}
.lh-contact a:hover{text-decoration:underline}
.lh-map{position:relative;display:block;overflow:hidden;aspect-ratio:4/3;border-radius:var(--img-r);background:var(--tint)}
.lh-map-ph{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--s2);padding:var(--s5);text-align:center;font-weight:600;color:var(--text);background-color:var(--tint);background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px),linear-gradient(28deg,transparent calc(50% - 7px),color-mix(in srgb,var(--surface) 80%,transparent) calc(50% - 7px) calc(50% + 7px),transparent calc(50% + 7px));background-size:56px 56px,56px 56px,100% 100%}
.lh-map-ph .ico{color:var(--primary);width:34px;height:34px}
.lh-map iframe{position:absolute;left:-10%;top:-170px;width:120%;height:calc(100% + 370px);border:0;pointer-events:none;filter:saturate(.7) contrast(.95)}
.lh-grid{display:grid;gap:var(--s7)}
.lh-v-cards .lh-info{gap:var(--s6)}
.lh-v-banner .lh-map{aspect-ratio:16/9}
@media (min-width:860px){
.lh-v-map .lh-grid{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:var(--s8);align-items:start}
.lh-v-map .lh-map{aspect-ratio:1}
.lh-v-cards .lh-info,.lh-v-banner .lh-info{grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--s7)}
.lh-v-banner .lh-map{aspect-ratio:21/8}
}
.lh-big{margin:0;max-width:20ch;font:var(--h-w) clamp(30px,4.6vw,64px)/1.04 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case);text-wrap:balance;overflow-wrap:normal;hyphens:manual}
.lh-go2{margin-top:var(--s5)}
.lh-poster{display:grid;gap:var(--s7)}
.lh-v-route .lh-map{aspect-ratio:16/10}
.lh-v-route .lh-go2{margin:0;padding-bottom:var(--s5);border-bottom:1px solid var(--line-strong)}
.lh-v-route .lh-go2 .btn{flex:1 1 200px}
@media (min-width:860px){.lh-poster{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:var(--s8);align-items:end}.lh-v-route .lh-map{aspect-ratio:21/8}.lh-v-route .lh-info{grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--s7)}.lh-v-route .lh-go2 .btn{flex:0 1 auto}}
`;
