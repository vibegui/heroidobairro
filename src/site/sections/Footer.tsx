import { mapsSearch, telLink, waLink } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "dark" | "light" | "brand";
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

/** Contacts + the "não oficial" ribbon while preview. dark (inverted) · light (surface) · brand (primary color). */
export default function Footer({ variant = "dark", name, tagline, address, phone, whatsapp, instagram, preview }: Props) {
	const ig = instagram?.replace(/^@/, "");
	return (
		<footer class={`ft ft-${variant}`}>
			<div class="wrap ft-in">
				<div>
					<p class="ft-name">{name}</p>
					{tagline && <p class="ft-tag">{tagline}</p>}
				</div>
				<ul class="ft-links">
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
					{ig && (
						<li>
							<a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener">
								@{ig}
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
			<p class="wrap ft-copy">
				© {new Date().getFullYear()} {name}
			</p>
			{preview && (
				<p class="hb-ribbon">
					<a href="https://heroidobairro.com.br">Prévia · não é o site oficial da loja. Feita no Herói do Bairro</a>
				</p>
			)}
		</footer>
	);
}

export const css = `
.ft{padding-top:var(--s8)}
.ft-dark{background:var(--text);color:var(--bg)}
.ft-light{background:var(--surface);color:var(--text);border-top:1px solid var(--line)}
.ft-brand{background:var(--primary);color:var(--primary-contrast)}
.ft-in{display:grid;gap:var(--s6)}
.ft-name{margin:0;font:var(--h-w) clamp(26px,3.2vw,36px)/1.05 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case)}
.ft-tag{margin:var(--s2) 0 0;opacity:.86}
.ft-links{list-style:none;margin:0;padding:0;display:grid;gap:var(--s2)}
.ft-links a{display:inline-flex;min-height:32px;align-items:center;text-decoration:none}
.ft-links a:hover{text-decoration:underline}
.ft-copy{margin-top:var(--s7);padding-top:var(--s4);padding-bottom:var(--s5);border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);font-size:14px;opacity:.86}
@media (min-width:760px){.ft-in{grid-template-columns:1fr auto;align-items:start}.ft-links{justify-items:end;text-align:right}}
`;
