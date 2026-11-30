import { PhoneIcon, telLink, WhatsIcon, waLink } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "simple" | "centered" | "bar" | "masthead";
	/** @title Nome do negócio */
	name: string;
	/** @title WhatsApp (com DDD) */
	whatsapp?: string;
	/** @title Telefone (botão quando não há WhatsApp) */
	phone?: string;
	/** @title Texto do botão */
	ctaLabel?: string;
	/** @title Logo (imagem; vem do Instagram da loja quando é um logo de verdade) */
	logo?: string;
	/** @title O logo já traz o nome escrito (esconde o nome ao lado; continua para leitores de tela) */
	logoHasName?: boolean;
}

/**
 * Top bar: the name, small and in the text face (the hero already sets it big: the name shows big once), + one small contact button.
 * With a logo, it leads: a square avatar (Instagram's shape) sits in a 40px tile, a wide one is held to the
 * same optical weight; it keeps its own background, transparent ones get a neutral tile.
 * simple (sticky) · centered (name on top) · bar (brand color) · masthead (a newspaper nameplate: the
 * name in the heading face between two rules, not sticky; the button stays small at the right).
 */
export default function Header({ variant = "simple", name, whatsapp, phone, ctaLabel, logo, logoHasName }: Props) {
	const action = whatsapp ? (
		<a class="btn btn-sm hd-cta" href={waLink(whatsapp, name)} target="_blank" rel="noopener" aria-label={`${ctaLabel || "WhatsApp"}: ${name}`}>
			<WhatsIcon /> <span>{ctaLabel || "WhatsApp"}</span>
		</a>
	) : phone ? (
		<a class="btn btn-sm hd-cta" href={telLink(phone)} aria-label={`Ligar para ${name}`}>
			<PhoneIcon /> <span>{ctaLabel || "Ligar"}</span>
		</a>
	) : null;
	return (
		<header class={`hd hd-${variant}`}>
			<div class="wrap hd-in">
				<a class={logo ? "logo logo-has-img" : "logo"} href="#top" aria-label={logo && logoHasName ? name : undefined}>
					{logo && <img class="logo-img" src={logo} alt="" width={40} height={40} />}
					{!(logo && logoHasName) && <span>{name}</span>}
				</a>
				{action}
			</div>
		</header>
	);
}

export const css = `
.hd{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 92%,transparent);-webkit-backdrop-filter:saturate(1.3) blur(10px);backdrop-filter:saturate(1.3) blur(10px);border-bottom:1px solid var(--line)}
.hd-in{display:flex;align-items:center;justify-content:space-between;gap:var(--s4);min-height:60px}
.logo{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:none;font:600 15px/1.2 var(--font-body);letter-spacing:0}
.logo-has-img{display:flex;align-items:center;gap:var(--s3)}
.logo-has-img span{overflow:hidden;text-overflow:ellipsis}
.logo-img{flex:none;width:auto;height:auto;max-height:40px;max-width:112px;min-width:40px;min-height:28px;object-fit:contain;border-radius:min(var(--radius),10px);background:var(--logo-bg);box-shadow:0 0 0 1px var(--line)}
.hd-bar .logo-img{box-shadow:0 0 0 1px color-mix(in srgb,currentColor 28%,transparent)}
@media (min-width:760px){.hd-centered .logo-has-img{flex-direction:column;gap:var(--s2)}.hd-centered .logo-img{max-height:56px;max-width:160px;min-width:56px}}
.hd-cta{flex:none;background:transparent;color:inherit;border-color:var(--line-strong)}
.hd-cta:hover{border-color:currentColor}
@media (max-width:420px){.hd-cta span{display:none}.hd-cta{width:44px;min-height:44px;padding:0}}
.hd-bar{background:var(--primary);color:var(--primary-contrast);border:0}
.hd-bar .hd-cta{border-color:color-mix(in srgb,currentColor 45%,transparent)}
.hd-centered{position:relative;background:var(--bg)}
@media (min-width:760px){.hd-centered .hd-in{flex-direction:column;justify-content:center;padding:var(--s4) 0;gap:var(--s3)}}
@media (min-width:760px){.hd-centered .logo{white-space:normal;text-align:center}.hd-centered .hd-cta span{display:inline}.hd-centered .hd-cta{width:auto;padding:0 var(--s4)}}
.hd-masthead{position:relative;background:var(--bg);border-bottom:0}
.hd-masthead .hd-in{border-bottom:3px double var(--text)}
.hd-masthead .logo{font:var(--h-w) clamp(20px,2.4vw,28px)/1.1 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case)}
`;
