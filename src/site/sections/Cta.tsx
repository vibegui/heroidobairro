import { Actions } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "band" | "card" | "split";
	/** @title Título */
	title: string;
	/**
	 * @title Texto
	 * @format textarea
	 */
	text?: string;
	/** @title WhatsApp (com DDD) */
	whatsapp?: string;
	/** @title Telefone */
	phone?: string;
	/** @title Link do Google Maps */
	mapsUrl?: string;
	/** @title Texto do botão */
	ctaLabel?: string;
	/** @title Nome do negócio */
	name?: string;
}

/** Call to action between sections. band (brand color, full width) · card (framed) · split (title | buttons). */
export default function Cta({ variant = "band", title, text, ...contact }: Props) {
	return (
		<section class={`ct ct-${variant}`}>
			<div class="wrap">
				<div class="ct-box">
					<div>
						<h2>{title}</h2>
						{text && <p class="lead">{text}</p>}
					</div>
					<Actions {...contact} />
				</div>
			</div>
		</section>
	);
}

export const css = `
.ct h2{font-size:clamp(30px,4.6vw,48px);max-width:18ch}
.ct .lead{max-width:44ch}
.ct .actions{margin-top:calc(var(--space)*3.5)}
.ct-band{padding:calc(var(--space)*10) 0;background:var(--primary);color:var(--primary-contrast);text-align:center}
.ct-band h2,.ct-band .lead{margin-inline:auto}
.ct-band .actions{justify-content:center}
.ct-band .btn-main{background:var(--accent);color:var(--accent-contrast)}
.ct-card{padding:calc(var(--space)*6) 0}
.ct-card .ct-box{padding:calc(var(--space)*5) calc(var(--space)*4);border-radius:calc(var(--radius)*1.3);background:var(--surface);border:1px solid var(--line);border-left:8px solid var(--accent);box-shadow:0 24px 50px -36px var(--scrim)}
.ct-split{padding:calc(var(--space)*9) 0;background:var(--tint);border-block:1px solid var(--line)}
.ct-split h2{font-size:clamp(34px,5.4vw,60px)}
@media (min-width:860px){
.ct-card .ct-box,.ct-split .ct-box{display:flex;align-items:center;justify-content:space-between;gap:calc(var(--space)*6)}
.ct-card .actions,.ct-split .actions{margin-top:0;flex:none}
.ct-card .ct-box{padding:calc(var(--space)*6)}
}
`;
