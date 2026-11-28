import { mapsSearch, telLink, waLink } from "../ui.tsx";

export interface Props {
	/** @title Nome do negócio */
	name: string;
	/** @title Frase curta */
	tagline?: string;
	/** @title Endereço */
	address?: string;
	/** @title Telefone */
	phone?: string;
	/** @title WhatsApp */
	whatsapp?: string;
	/** @title Instagram (sem @) */
	instagram?: string;
	/** @title Prévia (mostra a faixa "não oficial") */
	preview?: boolean;
}

/** Contacts, and while it is a preview the "não oficial" ribbon. */
export default function Footer({ name, tagline, address, phone, whatsapp, instagram, preview }: Props) {
	return (
		<footer class="foot">
			<div class="wrap foot-in">
				<div>
					<p class="foot-name">{name}</p>
					{tagline && <p class="muted">{tagline}</p>}
				</div>
				<ul class="foot-links">
					{whatsapp && (
						<li>
							<a href={waLink(whatsapp, name)} target="_blank" rel="noopener">
								WhatsApp
							</a>
						</li>
					)}
					{phone && (
						<li>
							<a href={telLink(phone)}>{phone}</a>
						</li>
					)}
					{instagram && (
						<li>
							<a href={`https://instagram.com/${instagram.replace(/^@/, "")}`} target="_blank" rel="noopener">
								@{instagram.replace(/^@/, "")}
							</a>
						</li>
					)}
					{address && (
						<li>
							<a href={mapsSearch(address)} target="_blank" rel="noopener">
								{address}
							</a>
						</li>
					)}
				</ul>
			</div>
			<p class="wrap copy">
				© {new Date().getFullYear()} {name}
			</p>
			{preview && (
				<p class="preview">
					<a href="https://heroidobairro.com.br">Prévia feita por um Herói do Bairro · não oficial</a>
				</p>
			)}
		</footer>
	);
}
