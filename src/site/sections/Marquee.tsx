export interface Props {
	/** @title Variação */
	variant?: "band" | "outline" | "tape";
	/** @title Frases curtas (2 a 6, fatos do negócio) */
	items: string[];
}

/**
 * A band of short phrases that scrolls sideways, between sections: what the place IS, said like a
 * shop sign ("Pão quente · Aberto todo dia · Vila Mariana"). band (on the brand color) · outline (giant
 * outlined type on the page) · tape (a tilted strip of tape across the page). CSS only; with reduced
 * motion it stands still and wraps. The second copy of the phrases is aria-hidden (seamless loop).
 */
export default function Marquee({ variant = "band", items }: Props) {
	const xs = (items ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 6);
	if (!xs.length) return "";
	const run = (hidden?: boolean) => (
		<ul class="mq-run" aria-hidden={hidden ? "true" : undefined}>
			{xs.map((x) => (
				<li>{x}</li>
			))}
			{xs.map((x) => (
				<li class="mq-dup" aria-hidden="true">
					{x}
				</li>
			))}
		</ul>
	);
	return (
		<section class={`mq mq-${variant}`}>
			<div class="mq-track">
				{run()}
				{run(true)}
			</div>
		</section>
	);
}

export const css = `
.mq{overflow:hidden;padding:var(--s4) 0}
.mq-track{display:flex;width:max-content;animation:mq-roll 38s linear infinite}
.mq-run{display:flex;flex:none;margin:0;padding:0;list-style:none}
.mq-run li{display:flex;align-items:center;white-space:nowrap;font:var(--h-w) clamp(28px,4.4vw,56px)/1.1 var(--font-heading);letter-spacing:var(--h-tr);text-transform:var(--h-case)}
.mq-run li::after{content:"";flex:none;width:.34em;height:.34em;margin:0 .7em;border-radius:50%;background:currentColor}
.mq-band{background:var(--primary);color:var(--primary-contrast)}
.mq-outline{padding:var(--s6) 0;background:var(--bg)}
.mq-outline .mq-run li{font-size:clamp(56px,10vw,136px);line-height:1;color:transparent;-webkit-text-stroke:1.5px var(--text);text-transform:uppercase}
.mq-outline .mq-run li::after{background:var(--primary)}
.mq-tape{position:relative;z-index:1;margin:var(--s5) -2vw;padding:var(--s3) 0;background:var(--accent);color:var(--accent-contrast);rotate:-1.6deg;box-shadow:0 10px 24px -14px var(--scrim)}
.mq-tape .mq-run li{font-size:clamp(22px,2.8vw,34px)}
.mq-tape .mq-track{animation-duration:30s;animation-direction:reverse}
.mq:hover .mq-track{animation-play-state:paused}
@keyframes mq-roll{to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){
.mq-track{animation:none;width:auto;justify-content:center}
.mq-run{flex-wrap:wrap;justify-content:center;padding:0 var(--gutter)}
.mq-run[aria-hidden],.mq-dup{display:none}
}
`;
