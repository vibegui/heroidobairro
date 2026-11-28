import { PhoneIcon, telLink, WhatsIcon, waLink } from "../ui.tsx";

export interface Props {
	/** @title Nome do negócio */
	name: string;
	/** @title WhatsApp (com DDD) */
	whatsapp?: string;
	/** @title Telefone (botão quando não há WhatsApp) */
	phone?: string;
	/** @title Texto do botão */
	ctaLabel?: string;
}

/** Sticky top bar: the name and, when there is one, a WhatsApp button. */
export default function Header({ name, whatsapp, phone, ctaLabel }: Props) {
	return (
		<header class="top">
			<div class="wrap top-in">
				<a class="logo" href="#inicio">
					<span class="mark" aria-hidden="true">
						{name.trim().charAt(0).toUpperCase()}
					</span>
					{name}
				</a>
				{whatsapp ? (
					<a class="btn btn-sm" href={waLink(whatsapp, name)} target="_blank" rel="noopener">
						<WhatsIcon size={18} /> <span>{ctaLabel || "WhatsApp"}</span>
					</a>
				) : (
					phone && (
						<a class="btn btn-sm" href={telLink(phone)}>
							<PhoneIcon /> <span>{ctaLabel || "Ligar"}</span>
						</a>
					)
				)}
			</div>
		</header>
	);
}
