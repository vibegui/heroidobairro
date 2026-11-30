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
	variant?: "mosaic" | "grid" | "strip" | "collage" | "feed" | "film";
	/** @title Título */
	title?: string;
	/** @title Fotos */
	photos: Photo[];
	/** @title Instagram (sem @; a variação feed mostra o perfil) */
	instagram?: string;
}

/**
 * Photos. mosaic (1 big + 2) · grid (even squares, 3, 6 or 8) · strip (swipeable row) · collage (prints
 * with a white border, tilted and offset, like photos taped to the wall) · feed (an Instagram profile:
 * the @handle and a follow button over a tight 3-column square grid; without a handle, just the grid)
 * · film (a strip of film negative with sprocket holes, swiped sideways).
 */
export default function Gallery({ variant = "mosaic", title = "Fotos", photos, instagram }: Props) {
	const ig = instagram?.replace(/^@/, "");
	if (variant === "feed") {
		const shown = photos.slice(0, photos.length >= 9 ? 9 : photos.length >= 6 ? 6 : 3);
		return (
			<section id="fotos" class="sec gl gl-feed">
				<div class="wrap">
					<div class="gl-feed-head">
						<h2>{ig ? `@${ig}` : title}</h2>
						{ig && (
							<a class="btn btn-sm" href={`https://instagram.com/${ig}`} target="_blank" rel="noopener">
								Ver no Instagram
							</a>
						)}
					</div>
					<div class="gl-items">
						{shown.map((p) => (
							<img src={p.src} alt={p.alt ?? ""} loading="lazy" />
						))}
					</div>
				</div>
			</section>
		);
	}
	const shown = variant === "mosaic" ? photos.slice(0, 3) : variant === "collage" ? photos.slice(0, photos.length >= 6 ? 6 : 3) : variant === "grid" ? photos.slice(0, photos.length >= 8 ? 8 : photos.length >= 6 ? 6 : 3) : photos.slice(0, 8);
	return (
		<section id="fotos" class={`sec gl gl-${variant}${shown.length === 8 ? " gl-8" : ""}`}>
			<div class="wrap">
				<h2>{title}</h2>
			</div>
			<div class={variant === "strip" || variant === "film" ? "gl-row" : "wrap"}>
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
.gl-items img{width:100%;height:100%;object-fit:cover;border-radius:var(--img-r)}
.gl-mosaic .gl-items{display:grid;gap:var(--s2);grid-template-columns:1fr 1fr}
.gl-mosaic img{aspect-ratio:1}
.gl-mosaic img:first-child{grid-column:span 2;aspect-ratio:16/10}
.gl-grid .gl-items{display:grid;gap:var(--s2);grid-template-columns:repeat(3,1fr)}
.gl-grid img{aspect-ratio:1}
.gl-grid.gl-8 .gl-items{grid-template-columns:repeat(2,1fr)}
.gl-row{overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:var(--gutter);scrollbar-width:none;padding:0 var(--gutter)}
.gl-row::-webkit-scrollbar{display:none}
.gl-strip .gl-items{display:flex;gap:var(--s3);width:max-content}
.gl-strip img{width:min(72vw,340px);aspect-ratio:3/4;scroll-snap-align:center}
.gl-collage .gl-items{display:grid;grid-template-columns:1fr 1fr;gap:var(--s5) var(--s4);padding:var(--s3) var(--s2)}
.gl-collage img{aspect-ratio:4/5;height:auto;padding:8px 8px 30px;background:var(--surface);border-radius:2px;box-shadow:0 18px 30px -18px var(--scrim),0 0 0 1px var(--line);rotate:-2.5deg;transition:rotate .4s cubic-bezier(.2,.8,.2,1),scale .4s cubic-bezier(.2,.8,.2,1)}
.gl-collage img:nth-child(2n){rotate:2deg;translate:0 18px}
.gl-collage img:nth-child(3n){rotate:-1deg}
.gl-collage img:nth-child(3):last-child{grid-column:span 2;width:62%;justify-self:center}
.gl-collage img:hover{rotate:0deg;scale:1.03}
@media (prefers-reduced-motion:reduce){.gl-collage img{transition:none}}
@media (min-width:760px){
.gl-collage .gl-items{grid-template-columns:repeat(3,1fr);gap:var(--s7) var(--s6);padding:var(--s4) var(--s6)}
.gl-collage img{padding:12px 12px 44px}
.gl-collage img:nth-child(3):last-child{grid-column:auto;width:100%}
.gl-collage img:nth-child(3n+2){translate:0 48px}
.gl-mosaic .gl-items{grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr;gap:var(--s3)}
.gl-mosaic img:first-child{grid-row:span 2;grid-column:auto;aspect-ratio:auto}
.gl-mosaic img{aspect-ratio:4/3}
.gl-grid .gl-items{gap:var(--s3)}
.gl-grid.gl-8 .gl-items{grid-template-columns:repeat(4,1fr)}
.gl-row{padding:0 max(var(--gutter),calc((100vw - var(--maxw))/2));scroll-padding-inline:max(var(--gutter),calc((100vw - var(--maxw))/2))}
.gl-strip img{scroll-snap-align:start}
}
.gl-feed-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--s3);margin-bottom:var(--s5)}
.gl-feed-head h2{margin:0;font-size:clamp(26px,3.4vw,40px);text-transform:none;max-width:none;overflow-wrap:anywhere}
.gl-feed .gl-items{display:grid;grid-template-columns:repeat(3,1fr);gap:3px}
.gl-feed img{aspect-ratio:1;border-radius:0}
.gl-film .gl-items{display:flex;gap:0;width:max-content;padding:24px 0;--holes:repeating-linear-gradient(90deg,transparent 0 10px,var(--bg) 10px 22px,transparent 22px 32px);background:var(--holes) 0 8px/100% 9px no-repeat,var(--holes) 0 calc(100% - 8px)/100% 9px no-repeat,var(--text)}
.gl-film img{width:min(64vw,300px);aspect-ratio:3/2;border-radius:0;margin:0 6px;scroll-snap-align:center;filter:saturate(1.05) contrast(1.04)}
@media (min-width:760px){.gl-feed .gl-items{gap:6px}.gl-film img{width:340px;scroll-snap-align:start}}
`;
