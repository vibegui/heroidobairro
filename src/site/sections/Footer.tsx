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
					<a href="https://heroidobairro.com.br">Prévia feita por um Herói do Bairro · não oficial</a>
				</p>
			)}
		</footer>
	);
}

export const css = `
.ft{padding-top:calc(var(--space)*7)}
.ft-dark{background:var(--text);color:var(--bg)}
.ft-light{background:var(--surface);color:var(--text);border-top:1px solid var(--line)}
.ft-brand{background:var(--primary);color:var(--primary-contrast)}
.ft-in{display:grid;gap:calc(var(--space)*3)}
.ft-name{margin:0;font:var(--h-w) clamp(26px,3.4vw,36px)/1.05 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case)}
.ft-tag{margin:var(--space) 0 0;opacity:.7}
.ft-links{list-style:none;margin:0;padding:0;display:grid;gap:calc(var(--space)*1.25)}
.ft-links a{text-decoration:none;opacity:.85}
.ft-links a:hover{opacity:1;text-decoration:underline}
.ft-copy{margin-top:calc(var(--space)*5);padding-top:calc(var(--space)*2.5);padding-bottom:calc(var(--space)*3.5);border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);font-size:14px;opacity:.65}
.ft-brand .ft-in{text-align:center;justify-items:center}
.ft-brand .ft-name{font-size:clamp(34px,6vw,64px)}
.ft-brand .ft-links{grid-auto-flow:row;justify-items:center}
.ft-brand .ft-copy{text-align:center}
@media (min-width:760px){.ft-dark .ft-in,.ft-light .ft-in{grid-template-columns:1fr auto;align-items:start}.ft-links{justify-items:end;text-align:right}.ft-brand .ft-links{grid-auto-flow:column;gap:calc(var(--space)*4)}}
`;
