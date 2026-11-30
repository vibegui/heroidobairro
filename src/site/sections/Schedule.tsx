/** @titleBy title */
export interface Slot {
	/** @title Dia (ex.: Quinta, Sábado) */
	day: string;
	/** @title O que tem (ex.: Karaokê, Roda de samba) */
	title: string;
	/** @title Horário (só se estiver nos dados) */
	time?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "board" | "list" | "week";
	/** @title Título */
	title?: string;
	/** @title Programação da semana (só o que os dados dizem) */
	items: Slot[];
}

/**
 * What happens on which day: karaokê on Thursday, samba on Saturday, feijoada on Wednesday. Only from
 * the data (the owner's words, the old site, the reviews); generate.ts checks the day and any time.
 * board (a chalkboard on the ink color) · list (rows, day in the heading face) · week (one tile per
 * day, like a wall calendar).
 */
export default function Schedule({ variant = "board", title = "Na semana", items }: Props) {
	const xs = (items ?? []).filter((x) => x?.day && x?.title).slice(0, 7);
	if (!xs.length) return "";
	return (
		<section id="agenda" class={`sec sc sc-${variant}`}>
			<div class="wrap">
				<div class="sc-box">
					<h2>{title}</h2>
					<ul class="sc-items">
						{xs.map((x) => (
							<li>
								<span class="sc-day">{x.day}</span>
								<b class="sc-what">{x.title}</b>
								{x.time && <span class="sc-time">{x.time}</span>}
							</li>
						))}
					</ul>
				</div>
			</div>
		</section>
	);
}

export const css = `
.sc-items{list-style:none;margin:0;padding:0;display:grid}
.sc-day{font:700 13px/1.2 var(--font-body);letter-spacing:.06em;text-transform:uppercase}
.sc-what{font:var(--h-w) clamp(22px,2.6vw,32px)/1.1 var(--font-heading);letter-spacing:var(--h-tr)}
.sc-time{font-variant-numeric:tabular-nums;color:var(--muted)}
.sc-board .sc-box{padding:var(--s6) var(--s5);border-radius:var(--card-r);background:var(--text);color:var(--bg);background-image:radial-gradient(color-mix(in srgb,var(--bg) 6%,transparent) 1px,transparent 1.5px);background-size:6px 6px}
.sc-board .sc-items{gap:0}
.sc.sc-board .sc-box h2{color:inherit;text-shadow:none}
.sc-board li{display:grid;grid-template-columns:auto 1fr;gap:var(--s1) var(--s4);align-items:baseline;padding:var(--s4) 0;border-top:1px dashed color-mix(in srgb,var(--bg) 30%,transparent)}
.sc-board .sc-day{grid-row:span 2;min-width:7ch;color:var(--accent-on-text)}
.sc-board .sc-time{color:color-mix(in srgb,var(--bg) 78%,transparent)}
.sc-list li{display:grid;grid-template-columns:minmax(90px,.4fr) 1fr auto;gap:var(--s4);align-items:baseline;padding:var(--s4) 0;border-top:1px solid var(--line-strong)}
.sc-list .sc-day{color:var(--primary-ink)}
.sc-week .sc-items{gap:var(--s2);grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))}
.sc-week li{display:grid;align-content:start;gap:var(--s2);min-height:150px;padding:var(--s3);border:var(--card-bd);border-radius:var(--card-r);background:var(--surface)}
.sc-week .sc-day{padding-bottom:var(--s2);border-bottom:3px solid var(--primary)}
.sc-week .sc-what{font-size:clamp(20px,2vw,24px)}
@media (min-width:760px){.sc-board .sc-box{padding:var(--s7)}.sc-board .sc-items{grid-template-columns:1fr 1fr;column-gap:var(--s7)}}
@media (max-width:520px){.sc-list li{grid-template-columns:1fr auto}.sc-list .sc-day{grid-column:1/-1}}
`;
