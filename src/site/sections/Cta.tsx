import { Actions } from "../ui.tsx";

export interface Props {
	/** @title Variação */
	variant?: "band" | "card" | "split" | "ticket" | "chat";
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

/**
 * Call to action between sections, title on the left and the button on the right. band (brand color) ·
 * card (framed) · split (tinted) · ticket (a coupon with a dashed cut line and notches) · chat (the
 * title as the shop's WhatsApp message, the button under it like a quick reply).
 */
export default function Cta({ variant = "band", title, text, ...contact }: Props) {
	if (variant === "chat")
		return (
			<section class="ct ct-chat">
				<div class="wrap">
					<div class="ct-phone">
						<p class="ct-from">{contact.name}</p>
						<div class="ct-bubble">
							<h2>{title}</h2>
							{text && <p>{text}</p>}
						</div>
						<Actions {...contact} />
					</div>
				</div>
			</section>
		);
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
.ct-ticket .ct-box{position:relative;padding:var(--s6) var(--s5);border:2px dashed var(--primary-ink);border-radius:var(--card-r);background:var(--surface)}
.ct-ticket .ct-box::before,.ct-ticket .ct-box::after{content:"";position:absolute;top:50%;width:28px;height:28px;translate:0 -50%;border-radius:50%;background:var(--bg);border:2px dashed var(--primary-ink)}
.ct-ticket .ct-box::before{left:-15px;clip-path:inset(0 0 0 50%)}
.ct-ticket .ct-box::after{right:-15px;clip-path:inset(0 50% 0 0)}
.ct-chat{background:var(--tint)}
.ct-phone{display:grid;gap:var(--s3);max-width:560px;margin:0 auto}
.ct-from{margin:0;font:600 14px var(--font-body);color:var(--muted)}
.ct-bubble{justify-self:start;max-width:92%;padding:var(--s4) var(--s5);border-radius:20px 20px 20px 6px;background:var(--surface);box-shadow:0 1px 0 var(--line),0 18px 30px -24px var(--scrim)}
.ct-bubble h2{font-size:clamp(24px,3vw,34px);max-width:none}
.ct-bubble p{margin:var(--s2) 0 0;color:var(--muted)}
.ct-chat .actions{justify-self:end;margin-top:var(--s2)}
@media (min-width:860px){.ct-ticket .ct-box{padding:var(--s7)}}
`;
