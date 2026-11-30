/** @titleBy label */
export interface Stat {
	/** @title Número (ex.: 4,7) */
	value: string;
	/** @title O que o número é (ex.: nota no Google) */
	label: string;
}

export interface Props {
	/** @title Variação */
	variant?: "strip" | "big" | "stamps";
	/** @title Título (opcional) */
	title?: string;
	/** @title Números (vêm dos dados: nota, avaliações, dias abertos, seguidores) */
	items: Stat[];
}

/**
 * A few numbers that prove the place is alive, ALL from the data (generate.ts builds them: Google
 * rating and review count, days open a week, Instagram followers); the model never writes one.
 * strip (a ruled row, numbers in the heading face) · big (each number huge, stacked, label beside it)
 * · stamps (round rubber stamps, tilted). Fewer than 2 numbers: nothing.
 */
export default function Stats({ variant = "strip", title, items }: Props) {
	const xs = (items ?? []).filter((x) => x?.value && x?.label).slice(0, 4);
	if (xs.length < 2) return "";
	return (
		<section class={`sec st st-${variant}`} aria-label={title || "Em números"}>
			<div class="wrap">
				{title && <h2>{title}</h2>}
				<dl class="st-items">
					{xs.map((x) => (
						<div class="st-item">
							<dt>{x.label}</dt>
							<dd>{x.value}</dd>
						</div>
					))}
				</dl>
			</div>
		</section>
	);
}

export const css = `
.st{padding:var(--s7) 0}
.st h2{margin-bottom:var(--s5)}
.st-items{display:grid;margin:0}
.st-item{display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:var(--s1)}
.st dt{color:var(--muted);font-size:15px;line-height:1.35;max-width:18ch}
.st dd{margin:0;font:var(--h-w) clamp(40px,5.4vw,68px)/.95 var(--font-heading);letter-spacing:var(--h-tr);font-variant-numeric:tabular-nums}
.st-strip .st-items{grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));border-block:1px solid var(--line-strong)}
.st-strip .st-item{padding:var(--s5) var(--s4) var(--s5) 0}
.st-strip .st-item+.st-item{padding-left:var(--s4);border-left:1px solid var(--line)}
.st-big .st-items{gap:0}
.st-big .st-items{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));column-gap:var(--s6)}
.st-big .st-item{flex-direction:row-reverse;justify-content:flex-end;align-items:baseline;gap:var(--s4);padding:var(--s3) 0;border-bottom:1px solid var(--line-strong)}
.st-big dd{font-size:clamp(56px,8vw,112px);line-height:.9;color:var(--primary-ink)}
.st-big dt{font-size:clamp(16px,1.6vw,19px);max-width:14ch}
.st-stamps .st-items{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--s5)}
.st-stamps .st-item{display:grid;place-content:center;justify-items:center;width:clamp(140px,18vw,190px);aspect-ratio:1;padding:var(--s3);border:3px solid var(--primary-ink);border-radius:50%;outline:1.5px solid var(--primary-ink);outline-offset:-10px;color:var(--primary-ink);text-align:center;rotate:-6deg}
.st-stamps .st-item:nth-child(2n){rotate:5deg}
.st-stamps dd{font-size:clamp(34px,4vw,48px)}
.st-stamps dt{color:inherit;font:700 12px/1.2 var(--font-body);text-transform:uppercase;letter-spacing:.06em;max-width:12ch}
@media (max-width:520px){.st-strip .st-item:nth-child(odd){padding-left:0;border-left:0}.st-strip .st-items{grid-template-columns:1fr 1fr}.st-strip .st-item:nth-child(n+3){border-top:1px solid var(--line)}}
`;
