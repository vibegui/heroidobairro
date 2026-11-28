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
	/** @title Título */
	title?: string;
	/** @title Fotos */
	photos: Photo[];
}

/** Photo grid; the first one big. */
export default function Gallery({ title = "Dá uma olhada", photos }: Props) {
	return (
		<section id="fotos" class="sec">
			<div class="wrap">
				<p class="eyebrow">Fotos</p>
				<h2>{title}</h2>
				<div class="gallery">
					{photos.map((p) => (
						<img src={p.src} alt={p.alt ?? ""} loading="lazy" />
					))}
				</div>
			</div>
		</section>
	);
}
