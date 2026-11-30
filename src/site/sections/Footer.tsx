import { telLink, waLink } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "dark" | "light" | "brand" | "big";
	/** @title Nome do negócio */
	name: string;
	/** @title Frase curta */
	tagline?: string;
	/** @title Endereço (fica na seção "Onde fica"; não aparece no rodapé) */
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

/**
 * A short sign-off, not a second contact page: the name, one way to talk (WhatsApp, or the phone when
 * there is none), Instagram and, while preview, a discreet note. The address already lives in "Onde
 * fica" and the full contact block in the CTA above. dark (inverted) · light (the page itself) · brand ·
 * big (the name set across the whole width at the bottom, like a sign over the door).
 */
export default function Footer({ variant = "dark", name, whatsapp, phone, instagram, preview }: Props) {
	const ig = instagram?.replace(/^@/, "");
	const talk = whatsapp ? (
		<a href={waLink(whatsapp, name)} target="_blank" rel="noopener">
			WhatsApp
		</a>
	) : phone ? (
		<a href={telLink(phone)}>{phone}</a>
	) : null;
	return (
		<footer class={`ft ft-${variant}`} style={variant === "big" ? `--fit:${Math.min(16, Math.round((92 / (Math.max(4, ...name.split(/\s+/).map((w) => w.length)) * 0.66)) * 10) / 10)}` : undefined}>
			<div class="wrap ft-in">
				<p class="ft-name">{name}</p>
				{(talk || ig) && (
					<ul class="ft-links">
						{talk && <li>{talk}</li>}
						{ig && (
							<li>
								<a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener">
									@{ig}
								</a>
							</li>
						)}
					</ul>
				)}
			</div>
			{preview && (
				<p class="wrap ft-note">
					Prévia · não é o site oficial da loja. Feita no <a href="https://heroidobairro.com.br">Herói do Bairro</a>.
				</p>
			)}
		</footer>
	);
}

export const css = `
.ft{padding:var(--s7) 0 var(--s5)}
.ft-dark{background:var(--text);color:var(--bg)}
.ft-light{background:var(--bg);color:var(--text);border-top:1px solid var(--line)}
.ft-brand{background:var(--primary);color:var(--primary-contrast)}
.ft-in{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:var(--s3) var(--s6)}
.ft-name{margin:0;font:var(--h-w) clamp(20px,2.2vw,26px)/1.1 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case)}
.ft-links{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:var(--s2) var(--s5)}
.ft-links a{display:inline-flex;min-height:44px;align-items:center;text-decoration:none;font-weight:500}
.ft-links a:hover{text-decoration:underline}
.ft-note{margin-top:var(--s5);padding-top:var(--s3);border-top:1px solid color-mix(in srgb,currentColor 16%,transparent);font-size:13px}
.ft-note a{color:inherit}
.ft-big{background:var(--primary);color:var(--primary-contrast);padding-top:var(--s5)}
.ft-big .ft-in{flex-direction:column-reverse;align-items:stretch}
.ft-big .ft-name{font-size:min(200px,calc(var(--fit)*1vw));line-height:.86;letter-spacing:max(var(--h-tr),-.03em);text-transform:uppercase;overflow-wrap:anywhere}
.ft-big .ft-links{padding-bottom:var(--s3);border-bottom:1px solid color-mix(in srgb,currentColor 30%,transparent)}
`;
