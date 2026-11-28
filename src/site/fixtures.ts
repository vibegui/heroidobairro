// Example pages for /lab/componentes: three real-feeling neighbourhood businesses, written the way
// generate.ts would assemble them (facts + copy). Photos are relative to the Worker's assets, so
// they load wherever the lab runs. Businesses and numbers are illustrative.
import type { Page } from "./render.ts";
import type { ThemeName } from "./themes.ts";

type Block = Page["sections"][number];
const s = (name: string, props: Record<string, unknown>): Block => ({ __resolveType: `site/sections/${name}.tsx`, ...props });

export interface Fixture {
	label: string;
	theme: ThemeName;
	page: Page;
}

const seo = (title: string, description: string, image: string): Page["seo"] => ({
	__resolveType: "website/sections/Seo/SeoV2.tsx",
	title,
	description,
	image,
	noIndexing: true,
});

const brisaHours = [
	{ days: "Segunda a quinta", time: "12h às 23h" },
	{ days: "Sexta e sábado", time: "12h à 0h" },
	{ days: "Domingo", time: "12h às 22h" },
];
const brisa: Page = {
	name: "Brisa de Copa",
	__resolveType: "website/pages/Page.tsx",
	path: "/",
	seo: seo("Brisa de Copa · Restaurante italiano em Copacabana", "Massa fresca, frutos do mar e o pôr do sol da orla. Av. Atlântica, Copacabana.", "/assets/hero-brisa.webp"),
	sections: [
		s("Header", { variant: "simple", name: "Brisa de Copa", whatsapp: "(21) 99812-4455", phone: "(21) 2547-1188", ctaLabel: "Reservar" }),
		s("Hero", {
			variant: "photo",
			name: "Brisa de Copa",
			eyebrow: "Restaurante italiano · Copacabana",
			title: "Massa fresca com vista pro mar",
			subtitle: "Cozinha italiana de família, frutos do mar do dia e mesa no calçadão.",
			photo: "/assets/hero-brisa.webp",
			whatsapp: "(21) 99812-4455",
			phone: "(21) 2547-1188",
			ctaLabel: "Reservar mesa",
			rating: 4.4,
			reviews: 400,
			address: "Av. Atlântica, 1702 · Copacabana",
			hours: brisaHours,
		}),
		s("Services", {
			variant: "menu",
			eyebrow: "Cardápio",
			title: "O que sai da cozinha",
			items: [
				{ title: "Spaghetti alle vongole", description: "Vôngoles, alho, vinho branco e salsinha.", price: "R$ 78" },
				{ title: "Risoto de camarão", description: "Arbóreo, camarão rosa e limão-siciliano.", price: "R$ 92" },
				{ title: "Lasanha da nonna", description: "Ragu de 6 horas, bechamel e parmesão.", price: "R$ 64" },
				{ title: "Peixe do dia", description: "Grelhado, com legumes e azeite de ervas.", price: "R$ 86" },
				{ title: "Burrata", description: "Tomate confit, pesto e focaccia da casa.", price: "R$ 48" },
				{ title: "Tiramisù", description: "Receita da casa, feito todo dia.", price: "R$ 32" },
			],
		}),
		s("About", {
			variant: "split",
			eyebrow: "A casa",
			title: "Uma cozinha de família na orla",
			text: "A massa é aberta todo dia de manhã, e o peixe chega do mercado antes do almoço.\n\nÀ noite, as mesas do calçadão enchem com quem mora no bairro e quem veio ver o pôr do sol.",
			highlights: ["Massa feita aqui", "Mesa no calçadão", "Peixe do dia"],
			photo: "/assets/img/cf-2.webp",
		}),
		s("Reviews", {
			variant: "score",
			title: "Quem senta, volta",
			rating: 4.4,
			reviews: 400,
			mapsUrl: "https://www.google.com/maps/search/?api=1&query=Brisa+de+Copa",
			quotes: [
				{ text: "A vista é linda e a massa estava perfeita. Voltamos no dia seguinte.", author: "Mariana S." },
				{ text: "Peixe fresquinho e atendimento simpático. Peça o tiramisù.", author: "Carlos A." },
				{ text: "Melhor vôngole da orla, sem exagero.", author: "Fernanda L." },
			],
		}),
		s("Gallery", {
			variant: "mosaic",
			title: "No calçadão",
			photos: [
				{ src: "/assets/img/cf-1.webp", alt: "Mesa do Brisa de Copa no calçadão" },
				{ src: "/assets/img/cf-3.webp", alt: "Atendimento no salão" },
				{ src: "/assets/img/cf-4.webp", alt: "Fim de tarde na orla" },
			],
		}),
		s("Cta", { variant: "band", title: "Reserve sua mesa pro pôr do sol", text: "Responde rápido no WhatsApp.", name: "Brisa de Copa", whatsapp: "(21) 99812-4455", phone: "(21) 2547-1188", ctaLabel: "Reservar no WhatsApp" }),
		s("LocationHours", {
			variant: "map",
			title: "Na Av. Atlântica",
			address: "Av. Atlântica, 1702 - Copacabana, Rio de Janeiro - RJ",
			hours: brisaHours,
			phone: "(21) 2547-1188",
			whatsapp: "(21) 99812-4455",
		}),
		s("Footer", { variant: "dark", name: "Brisa de Copa", tagline: "Restaurante italiano em Copacabana", address: "Av. Atlântica, 1702 - Copacabana", phone: "(21) 2547-1188", whatsapp: "(21) 99812-4455", instagram: "brisadecopa", preview: true }),
	],
};

const lamegoHours = [
	{ days: "Segunda a sábado", time: "6h às 20h" },
	{ days: "Domingo", time: "7h às 13h" },
];
const lamego: Page = {
	name: "Padaria Lamego",
	__resolveType: "website/pages/Page.tsx",
	path: "/",
	seo: seo("Padaria Lamego · Padaria no Méier", "Pão francês saindo toda hora, pão na chapa e café coado. Rua Dias da Cruz, Méier.", "/assets/img/padaria.webp"),
	sections: [
		s("Header", { variant: "simple", name: "Padaria Lamego", whatsapp: "(21) 97733-2210", ctaLabel: "Encomendar" }),
		s("Hero", {
			variant: "split",
			name: "Padaria Lamego",
			eyebrow: "Padaria · Méier",
			title: "Pão quentinho desde as seis",
			subtitle: "Fornada a cada hora, pão na chapa no balcão e encomenda de bolo pelo WhatsApp.",
			photo: "/assets/img/padaria.webp",
			whatsapp: "(21) 97733-2210",
			ctaLabel: "Encomendar no WhatsApp",
			rating: 4.6,
			reviews: 212,
			address: "Rua Dias da Cruz, 418 · Méier",
			hours: lamegoHours,
		}),
		s("Services", {
			variant: "list",
			eyebrow: "No balcão",
			title: "Os preferidos do bairro",
			items: [
				{ title: "Pão francês", description: "Fornada a cada hora.", price: "R$ 0,90 un." },
				{ title: "Pão na chapa com café", description: "Manteiga da boa e café coado.", price: "R$ 9" },
				{ title: "Sonho de creme", description: "Recheio generoso, açúcar por cima.", price: "R$ 7" },
				{ title: "Bolo de cenoura (inteiro)", description: "Cobertura de chocolate. Encomende na véspera.", price: "R$ 45" },
			],
		}),
		s("Reviews", {
			variant: "spotlight",
			rating: 4.6,
			reviews: 212,
			mapsUrl: "https://www.google.com/maps/search/?api=1&query=Padaria+Lamego+Meier",
			quotes: [
				{ text: "O pão francês mais crocante do Méier. Passo todo dia antes do trabalho.", author: "Seu Antônio" },
				{ text: "Encomendei o bolo de aniversário pelo WhatsApp e chegou perfeito.", author: "Juliana R." },
				{ text: "Atendimento de padaria de bairro de verdade.", author: "Paulo M." },
			],
		}),
		s("About", {
			variant: "centered",
			title: "Padaria de esquina, do jeito antigo",
			text: "A gente abre antes do sol e conhece a maioria dos clientes pelo nome.\n\nO forno é o mesmo há anos e a receita do pão também.",
			highlights: ["Fornada toda hora", "Encomendas", "Café coado"],
			photo: "/assets/lab/padaria-1.webp",
		}),
		s("Gallery", {
			variant: "grid",
			title: "Do forno pro balcão",
			photos: [
				{ src: "/assets/img/paochapa.webp", alt: "Pão na chapa com café" },
				{ src: "/assets/lab-padaria.webp", alt: "Balcão da padaria" },
				{ src: "/assets/lab/padaria-1.webp", alt: "Vitrine de doces" },
			],
		}),
		s("LocationHours", {
			variant: "cards",
			title: "Passa aqui",
			address: "Rua Dias da Cruz, 418 - Méier, Rio de Janeiro - RJ",
			hours: lamegoHours,
			whatsapp: "(21) 97733-2210",
		}),
		s("Cta", { variant: "card", title: "Bolo pra sábado? Encomenda até quinta.", name: "Padaria Lamego", whatsapp: "(21) 97733-2210", ctaLabel: "Encomendar" }),
		s("Footer", { variant: "light", name: "Padaria Lamego", tagline: "Padaria no Méier", address: "Rua Dias da Cruz, 418 - Méier", whatsapp: "(21) 97733-2210", preview: true }),
	],
};

const cidaHours = [
	{ days: "Terça a sexta", time: "9h às 19h" },
	{ days: "Sábado", time: "8h às 16h" },
];
const cida: Page = {
	name: "Salão da Cida",
	__resolveType: "website/pages/Page.tsx",
	path: "/",
	seo: seo("Salão da Cida · Salão de beleza na Tijuca", "Corte, cor e unhas com hora marcada. Rua Uruguai, Tijuca.", "/assets/lab/salao-1.webp"),
	sections: [
		s("Header", { variant: "centered", name: "Salão da Cida", whatsapp: "(21) 98654-3321", ctaLabel: "Marcar horário" }),
		s("Hero", {
			variant: "card",
			name: "Salão da Cida",
			eyebrow: "Salão de beleza · Tijuca",
			title: "Seu horário, sem pressa",
			subtitle: "Corte, cor e unhas com quem atende a Tijuca há mais de vinte anos.",
			photo: "/assets/lab/salao-1.webp",
			whatsapp: "(21) 98654-3321",
			ctaLabel: "Marcar pelo WhatsApp",
			rating: 4.9,
			reviews: 87,
			address: "Rua Uruguai, 210 · Tijuca",
			hours: cidaHours,
		}),
		s("Services", {
			variant: "cards",
			eyebrow: "Serviços",
			title: "Com hora marcada",
			items: [
				{ title: "Corte feminino", description: "Lavagem, corte e finalização.", price: "R$ 70" },
				{ title: "Coloração", description: "Raiz ou global, com hidratação.", price: "a partir de R$ 150" },
				{ title: "Escova", description: "Lisa ou modelada.", price: "R$ 50" },
				{ title: "Mão e pé", description: "Esmaltação comum.", price: "R$ 55" },
			],
		}),
		s("About", {
			variant: "highlights",
			title: "Atendimento de quem conhece você",
			text: "A Cida corta cabelo na Tijuca desde antes de muita cliente nascer.\n\nAqui ninguém sai com pressa: cada horário tem o tempo que precisa.",
			highlights: ["Hora marcada", "Produtos profissionais", "Ambiente tranquilo", "Pertinho do metrô"],
		}),
		s("Gallery", {
			variant: "strip",
			title: "O salão",
			photos: [
				{ src: "/assets/lab/salao-3.webp", alt: "Fachada do salão" },
				{ src: "/assets/lab/salao-2.webp", alt: "Manicure" },
				{ src: "/assets/lab/salao-4.webp", alt: "Produtos" },
				{ src: "/assets/img/salao.webp", alt: "Cadeira do salão" },
			],
		}),
		s("Reviews", {
			variant: "cards",
			title: "O que dizem as clientes",
			rating: 4.9,
			reviews: 87,
			mapsUrl: "https://www.google.com/maps/search/?api=1&query=Salao+da+Cida+Tijuca",
			quotes: [
				{ text: "A Cida acertou a cor de primeira. Saí me sentindo outra pessoa.", author: "Renata P." },
				{ text: "Ambiente tranquilo e pontual. Não abro mão.", author: "Luciana F." },
			],
		}),
		s("Cta", { variant: "split", title: "Bora marcar seu horário?", name: "Salão da Cida", whatsapp: "(21) 98654-3321", ctaLabel: "Marcar pelo WhatsApp" }),
		s("LocationHours", { variant: "banner", title: "Na Rua Uruguai", address: "Rua Uruguai, 210 - Tijuca, Rio de Janeiro - RJ", hours: cidaHours, whatsapp: "(21) 98654-3321" }),
		s("Footer", { variant: "brand", name: "Salão da Cida", tagline: "Salão de beleza na Tijuca", address: "Rua Uruguai, 210 - Tijuca", whatsapp: "(21) 98654-3321", instagram: "salaodacida", preview: true }),
	],
};

export const FIXTURES = {
	brisa: { label: "Brisa de Copa · restaurante", theme: "orla", page: brisa },
	lamego: { label: "Padaria Lamego · padaria", theme: "padaria", page: lamego },
	cida: { label: "Salão da Cida · salão", theme: "salao", page: cida },
} satisfies Record<string, Fixture>;

export type FixtureName = keyof typeof FIXTURES;
