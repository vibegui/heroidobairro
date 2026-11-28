/** @titleBy title */
export interface Service {
	/** @title Nome */
	title: string;
	/**
	 * @title Descrição
	 * @format textarea
	 */
	description?: string;
	/** @title Preço (ex.: R$ 25) */
	price?: string;
}

export interface Props {
	/** @title Rótulo */
	eyebrow?: string;
	/** @title Título */
	title?: string;
	/** @title Serviços */
	items: Service[];
}

/** What they sell or do, as cards. */
export default function Services({ eyebrow, title = "O que a gente faz", items }: Props) {
	return (
		<section id="servicos" class="sec">
			<div class="wrap">
				<p class="eyebrow">{eyebrow || "Serviços"}</p>
				<h2>{title}</h2>
				<ul class="cards">
					{items.map((s, i) => (
						<li class="card">
							<span class="num" aria-hidden="true">
								{String(i + 1).padStart(2, "0")}
							</span>
							<h3>{s.title}</h3>
							{s.description && <p>{s.description}</p>}
							{s.price && <span class="price">{s.price}</span>}
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
