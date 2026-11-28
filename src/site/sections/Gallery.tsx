export interface Photo {
	/**
	 * @title Foto
	 * @format image-uri
	 */
	src: string;
	/** @title Descrição da foto */
	alt?: string;
}

export interface Props {
	/** @title Variação */
	variant?: "mosaic" | "grid" | "strip";
	/** @title Título */
	title?: string;
	/** @title Fotos */
	photos: Photo[];
}

/** Photos. mosaic (1 big + 2) · grid (even squares, 3 or 6) · strip (swipeable row). */
export default function Gallery({ variant = "mosaic", title = "Dá uma olhada", photos }: Props) {
	const shown = variant === "mosaic" ? photos.slice(0, 3) : variant === "grid" ? photos.slice(0, photos.length >= 6 ? 6 : 3) : photos;
	return (
		<section id="fotos" class={`sec gl gl-${variant}`}>
			<div class="wrap">
				<p class="eyebrow">Fotos</p>
				<h2>{title}</h2>
			</div>
			<div class={variant === "strip" ? "gl-row" : "wrap"}>
				<div class="gl-items">
					{shown.map((p) => (
						<img src={p.src} alt={p.alt ?? ""} loading="lazy" />
					))}
				</div>
			</div>
		</section>
	);
}

export const css = `
.gl-items img{width:100%;height:100%;object-fit:cover;border-radius:calc(var(--radius)*.8)}
.gl-mosaic .gl-items{display:grid;gap:calc(var(--space)*1.25);grid-template-columns:1fr 1fr}
.gl-mosaic img{aspect-ratio:1}
.gl-mosaic img:first-child{grid-column:span 2;aspect-ratio:16/10}
.gl-grid .gl-items{display:grid;gap:calc(var(--space)*1);grid-template-columns:repeat(3,1fr)}
.gl-grid img{aspect-ratio:1}
.gl-row{overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:20px;scrollbar-width:none;padding:0 20px}
.gl-row::-webkit-scrollbar{display:none}
.gl-strip .gl-items{display:flex;gap:calc(var(--space)*1.5);width:max-content}
.gl-strip img{width:min(72vw,340px);aspect-ratio:3/4;scroll-snap-align:center}
@media (min-width:760px){
.gl-mosaic .gl-items{grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr;gap:calc(var(--space)*1.75)}
.gl-mosaic img:first-child{grid-row:span 2;grid-column:auto;aspect-ratio:auto}
.gl-mosaic img{aspect-ratio:4/3}
.gl-grid .gl-items{gap:calc(var(--space)*1.75)}
.gl-row{padding:0 max(32px,calc((100vw - 1120px)/2 + 32px));scroll-padding-inline:max(32px,calc((100vw - 1120px)/2 + 32px))}
.gl-strip img{scroll-snap-align:start}
}
`;
