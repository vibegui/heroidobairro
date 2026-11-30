/** @titleBy name */
export interface Person {
	/** @title Nome (só se estiver nos dados) */
	name: string;
	/** @title O que faz (ex.: confeiteira, barbeiro) */
	role?: string;
	/**
	 * @title Uma linha sobre a pessoa
	 * @format textarea
	 */
	text?: string;
	/**
	 * @title Foto
	 * @format image-uri
	 */
	photo?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "list" | "cards" | "signature";
	/** @title Título */
	title?: string;
	/** @title Pessoas (nomes só dos dados: o dono contou, o site antigo diz, ou os depoimentos citam) */
	items: Person[];
}

const initials = (n: string) =>
	n
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join("");

/**
 * Who is behind the counter. Names only from the data (generate.ts checks them against the owner's
 * words, the old site and the review quotes). list (name in the heading face, role beside, ruled) ·
 * cards (initials medallion or photo, name, role, one line) · signature (one person, a big line in
 * their voice with the name as a signature; for the owner).
 */
export default function Team({ variant = "list", title = "Quem faz", items }: Props) {
	const xs = (items ?? []).filter((x) => x?.name).slice(0, 6);
	if (!xs.length) return "";
	if (variant === "signature") {
		const p = xs[0]!;
		return (
			<section class="sec tm tm-signature">
				<div class="wrap">
					<h2>{title}</h2>
					<figure class="tm-sig">
						{p.text && <blockquote>{p.text}</blockquote>}
						<figcaption>
							<b>{p.name}</b>
							{p.role && <span>{p.role}</span>}
						</figcaption>
					</figure>
				</div>
			</section>
		);
	}
	return (
		<section class={`sec tm tm-${variant}`}>
			<div class="wrap">
				<h2>{title}</h2>
				<ul class="tm-items">
					{xs.map((p) => (
						<li>
							{variant === "cards" && (
								<span class="tm-av" aria-hidden="true">
									{p.photo ? <img src={p.photo} alt="" loading="lazy" /> : initials(p.name)}
								</span>
							)}
							<div>
								<h3>{p.name}</h3>
								{p.role && <p class="tm-role">{p.role}</p>}
								{p.text && <p class="tm-text">{p.text}</p>}
							</div>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

export const css = `
.tm-items{list-style:none;margin:0;padding:0;display:grid}
.tm-role{margin:var(--s1) 0 0;color:var(--primary-ink);font-weight:600;font-size:15px}
.tm-text{margin:var(--s2) 0 0;color:var(--muted);max-width:44ch}
.tm-list .tm-items{border-top:1px solid var(--line-strong)}
.tm-list li{padding:var(--s4) 0;border-bottom:1px solid var(--line-strong)}
.tm-list h3{font-size:clamp(24px,3vw,36px);line-height:1.05}
.tm-cards .tm-items{gap:var(--s6);grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))}
.tm-cards li{display:grid;gap:var(--s3);justify-items:start}
.tm-av{display:grid;place-items:center;width:88px;height:88px;overflow:hidden;border-radius:50%;background:var(--primary);color:var(--primary-contrast);font:var(--h-w) 34px/1 var(--font-heading)}
.tm-av img{width:100%;height:100%;object-fit:cover}
.tm-sig{margin:0;max-width:900px}
.tm-sig blockquote{margin:0;font:var(--h-w) clamp(26px,3.6vw,44px)/1.2 var(--font-heading);letter-spacing:var(--h-tr);text-wrap:balance}
.tm-sig figcaption{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--s1) var(--s3);margin-top:var(--s5)}
.tm-sig b{font:var(--h-w) 22px/1.2 var(--font-heading);color:var(--primary-ink)}
.tm-sig span{color:var(--muted)}
@media (min-width:760px){.tm-list li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:var(--s6);align-items:baseline}.tm-list li>div{display:contents}.tm-list .tm-role{grid-column:2;grid-row:1;margin:0}.tm-list .tm-text{grid-column:2;margin-top:0}}
`;
