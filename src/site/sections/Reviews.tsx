import { Stars } from "../ui.tsx";

/** @titleBy author */
export interface Quote {
	/**
	 * @title Depoimento
	 * @format textarea
	 */
	text: string;
	/** @title Autor */
	author?: string;
}

export interface Props {
	/** @title Título */
	title?: string;
	/** @title Nota no Google */
	rating?: number;
	/** @title Número de avaliações */
	reviews?: number;
	/** @title Link das avaliações */
	mapsUrl?: string;
	/** @title Depoimentos (só reais) */
	quotes?: Quote[];
}

/** Google rating plus real quotes. Never invented: generate.ts only fills this from data. */
export default function Reviews({ title = "Quem vem, volta", rating, reviews, mapsUrl, quotes = [] }: Props) {
	return (
		<section id="avaliacoes" class="sec sec-alt">
			<div class="wrap">
				<p class="eyebrow">Avaliações</p>
				<h2>{title}</h2>
				{!!rating && (
					<div class="score">
						<b>{rating.toFixed(1).replace(".", ",")}</b>
						<div>
							<Stars rating={rating} />
							<small>
								{reviews ? `${reviews} avaliações no Google` : "no Google"}
								{mapsUrl && (
									<>
										{" · "}
										<a href={mapsUrl} target="_blank" rel="noopener">
											ver todas
										</a>
									</>
								)}
							</small>
						</div>
					</div>
				)}
				{quotes.length > 0 && (
					<ul class="quotes">
						{quotes.map((q) => (
							<li>
								<blockquote>“{q.text}”</blockquote>
								{q.author && <cite>{q.author}</cite>}
							</li>
						))}
					</ul>
				)}
			</div>
		</section>
	);
}
