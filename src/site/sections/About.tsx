export interface Props {
	/** @title Rótulo */
	eyebrow?: string;
	/** @title Título */
	title?: string;
	/**
	 * @title Texto
	 * @format textarea
	 */
	text: string;
	/** @title Destaques curtos */
	highlights?: string[];
	/**
	 * @title Foto
	 * @format image-uri
	 */
	photo?: string;
}

/** The story and the neighbourhood feel; a photo beside it when there is one. */
export default function About({ eyebrow, title = "Sobre a gente", text, highlights = [], photo }: Props) {
	return (
		<section id="sobre" class="sec sec-alt">
			<div class={`wrap about${photo ? " about-photo" : ""}`}>
				<div>
					<p class="eyebrow">{eyebrow || "Quem somos"}</p>
					<h2>{title}</h2>
					{text.split(/\n{2,}/).map((para) => (
						<p class="prose">{para}</p>
					))}
					{highlights.length > 0 && (
						<ul class="chips">
							{highlights.map((h) => (
								<li>{h}</li>
							))}
						</ul>
					)}
				</div>
				{photo && <img class="about-img" src={photo} alt="" loading="lazy" />}
			</div>
		</section>
	);
}
