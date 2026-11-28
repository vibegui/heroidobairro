import { ClockIcon, mapsSearch, PhoneIcon, PinIcon, telLink, WhatsIcon, waLink } from "../ui.tsx";

/** @titleBy days */
export interface Hours {
	/** @title Dias (ex.: Seg a Sex) */
	days: string;
	/** @title Horário (ex.: 7h às 20h) */
	time: string;
}

export interface Props {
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

/** Where and when: address, map, opening hours, phone. Map is a no-key Google embed. */
export default function LocationHours({ title = "Como chegar", address, mapsUrl, hours = [], phone, whatsapp }: Props) {
	const directions = mapsUrl || (address ? mapsSearch(address) : undefined);
	return (
		<section id="onde" class="sec">
			<div class={`wrap where${address ? " where-map" : ""}`}>
				<div>
					<p class="eyebrow">Onde estamos</p>
					<h2>{title}</h2>
					<ul class="facts">
						{address && (
							<li>
								<PinIcon />
								<span>{address}</span>
							</li>
						)}
						{hours.length > 0 && (
							<li>
								<ClockIcon />
								<table class="hours">
									<tbody>
										{hours.map((h) => (
											<tr>
												<th scope="row">{h.days}</th>
												<td>{h.time}</td>
											</tr>
										))}
									</tbody>
								</table>
							</li>
						)}
						{phone && (
							<li>
								<PhoneIcon />
								<a href={telLink(phone)}>{phone}</a>
							</li>
						)}
						{whatsapp && whatsapp !== phone && (
							<li>
								<WhatsIcon />
								<a href={waLink(whatsapp)} target="_blank" rel="noopener">
									{whatsapp}
								</a>
							</li>
						)}
					</ul>
					{directions && (
						<a class="btn btn-outline" href={directions} target="_blank" rel="noopener">
							<PinIcon /> Abrir no Google Maps
						</a>
					)}
				</div>
				{address && (
					<iframe
						class="map"
						title={`Mapa: ${address}`}
						src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`}
						loading="lazy"
						referrerpolicy="no-referrer-when-downgrade"
					/>
				)}
			</div>
		</section>
	);
}
