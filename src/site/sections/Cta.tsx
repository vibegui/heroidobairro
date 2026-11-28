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

/** Call to action between sections, title on the left and the button on the right. band (brand color) · card (framed) · split (tinted). */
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
.ct{padding:var(--s8) 0}
.ct h2{font-size:clamp(30px,4vw,48px);max-width:16ch}
.ct .lead{max-width:44ch;margin-top:var(--s3)}
.ct .actions{margin-top:var(--s5)}
.ct-band{background:var(--primary);color:var(--primary-contrast)}
.ct-band .btn-main{background:var(--primary-contrast);color:var(--primary)}
.ct-card .ct-box{padding:var(--s6) var(--s5);border:var(--card-bd);border-radius:var(--card-r);background:var(--card-bg)}
.ct-split{background:var(--tint)}
@media (min-width:860px){
.ct-box{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--s7)}
.ct .actions{margin-top:0;flex:none}
.ct-card .ct-box{padding:var(--s7)}
}
`;
