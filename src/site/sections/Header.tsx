import { initial, PhoneIcon, telLink, WhatsIcon, waLink } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "simple" | "centered" | "bar";
	/** @title Nome do negócio */
	name: string;
	/** @title WhatsApp (com DDD) */
	whatsapp?: string;
	/** @title Telefone (botão quando não há WhatsApp) */
	phone?: string;
	/** @title Texto do botão */
	ctaLabel?: string;
}

/** Top bar: name + one contact button. simple (sticky, blurred) · centered (name on top) · bar (brand color). */
export default function Header({ variant = "simple", name, whatsapp, phone, ctaLabel }: Props) {
	const action = whatsapp ? (
		<a class="btn btn-sm" href={waLink(whatsapp, name)} target="_blank" rel="noopener" aria-label={`WhatsApp de ${name}`}>
			<WhatsIcon size={18} /> <span>{ctaLabel || "WhatsApp"}</span>
		</a>
	) : phone ? (
		<a class="btn btn-sm" href={telLink(phone)} aria-label={`Ligar para ${name}`}>
			<PhoneIcon /> <span>{ctaLabel || "Ligar"}</span>
		</a>
	) : null;
	return (
		<header class={`hd hd-${variant}`}>
			<div class="wrap hd-in">
				<a class="logo" href="#top">
					<span class="mark" aria-hidden="true">
						{initial(name)}
					</span>
					<span class="logo-name">{name}</span>
				</a>
				{action}
			</div>
		</header>
	);
}

export const css = `
.hd{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 84%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(12px);backdrop-filter:saturate(1.4) blur(12px);border-bottom:1px solid var(--line)}
.hd-in{display:flex;align-items:center;justify-content:space-between;gap:calc(var(--space)*1.5);min-height:64px}
.logo{display:flex;align-items:center;gap:calc(var(--space)*1.25);min-width:0;text-decoration:none;font:var(--h-w) 20px/1.1 var(--font-heading);letter-spacing:var(--h-tr)}
.logo-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mark{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:min(var(--card-r),10px);background:var(--primary);color:var(--primary-contrast);font-size:19px}
@media (max-width:420px){.hd .btn-sm span{display:none}.hd .btn-sm{width:44px;padding:0}}
.hd-bar{background:var(--primary);color:var(--primary-contrast);border:0}
.hd-bar .mark{background:var(--primary-contrast);color:var(--primary)}
.hd-bar .btn{background:var(--accent);color:var(--accent-contrast)}
.hd-centered{position:relative;background:var(--bg)}
.hd-centered .hd-in{flex-direction:column;justify-content:center;padding:calc(var(--space)*3) 0;gap:calc(var(--space)*1.5)}
.hd-centered .logo{flex-direction:column;font-size:clamp(24px,4vw,30px);text-align:center;letter-spacing:.01em}
.hd-centered .logo-name{white-space:normal}
.hd-centered .mark{width:52px;height:52px;font-size:26px;border-radius:50%}
.hd-centered .btn-sm span{display:inline}
.hd-centered .btn-sm{width:auto;padding:0 calc(var(--space)*2)}
`;
