// Example pages for /lab/componentes: neighbourhood businesses of different kinds and personalities,
// plus edge cases (no photo, a giant name, a weak rating, overnight hours, a long menu, only a
// landline). Most are written the way generate.ts would assemble them (facts + copy); two go
// through the real offline template. Photos are relative to the Worker's assets, so they load
// wherever the lab runs. Businesses and numbers are illustrative.
import { template } from "./generate.ts";
import type { Page } from "./render.ts";

type Block = Page["sections"][number];
const s = (name: string, props: Record<string, unknown>): Block => ({ __resolveType: `site/sections/${name}.tsx`, ...props });

export interface Fixture {
	label: string;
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
	theme: { personality: "editorial", primary: "#1b1917", accent: "#c2512e", fontHeading: "Instrument Serif" },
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
	theme: { personality: "classico", primary: "#7a3414", accent: "#cf9a3a", fontHeading: "Fraunces" },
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
	theme: { personality: "delicado", primary: "#8e4a5e", accent: "#e8c6ba", fontHeading: "Cormorant Garamond" },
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
		s("Cta", { variant: "split", title: "Escolha o horário pelo WhatsApp", name: "Salão da Cida", whatsapp: "(21) 98654-3321", ctaLabel: "Marcar pelo WhatsApp" }),
		s("LocationHours", { variant: "banner", title: "Na Rua Uruguai", address: "Rua Uruguai, 210 - Tijuca, Rio de Janeiro - RJ", hours: cidaHours, whatsapp: "(21) 98654-3321" }),
		s("Footer", { variant: "brand", name: "Salão da Cida", tagline: "Salão de beleza na Tijuca", address: "Rua Uruguai, 210 - Tijuca", whatsapp: "(21) 98654-3321", instagram: "salaodacida", preview: true }),
	],
};

const page = (name: string, theme: Page["theme"], title: string, description: string, image: string | undefined, sections: Block[]): Page => ({
	name,
	__resolveType: "website/pages/Page.tsx",
	path: "/",
	theme,
	seo: { __resolveType: "website/sections/Seo/SeoV2.tsx", title, description, ...(image && { image }), noIndexing: true },
	sections,
});

// Barbearia: noturno, lots of trust (rating + quotes), WhatsApp.
const tiaoWa = "(21) 99441-7788";
const tiaoHours = [
	{ days: "Terça a sexta", time: "10h às 21h" },
	{ days: "Sábado", time: "9h às 18h" },
	{ days: "Domingo e segunda", time: "Fechado" },
];
const tiao = page(
	"Barbearia do Tião",
	{ personality: "noturno", primary: "#d4a35a", accent: "#e2553c", fontHeading: "Syne" },
	"Barbearia do Tião · Barbearia na Tijuca",
	"Corte, barba na toalha quente e hora marcada pelo WhatsApp. Rua Conde de Bonfim, Tijuca.",
	"/assets/lab/barbearia-1.webp",
	[
		s("Header", { variant: "simple", name: "Barbearia do Tião", whatsapp: tiaoWa, ctaLabel: "Agendar" }),
		s("Hero", {
			variant: "photo",
			name: "Barbearia do Tião",
			eyebrow: "Barbearia · Tijuca",
			title: "Barba na toalha quente, sem pressa",
			subtitle: "Corte na tesoura ou na máquina, navalha e um café enquanto espera.",
			photo: "/assets/lab/barbearia-1.webp",
			whatsapp: tiaoWa,
			ctaLabel: "Agendar pelo WhatsApp",
			rating: 4.9,
			reviews: 318,
			address: "Rua Conde de Bonfim, 655 · Tijuca",
			hours: tiaoHours,
		}),
		s("Services", {
			variant: "list",
			title: "A cadeira",
			items: [
				{ title: "Corte", description: "Tesoura ou máquina, com acabamento na navalha.", price: "R$ 45" },
				{ title: "Barba", description: "Toalha quente, navalha e balm.", price: "R$ 35" },
				{ title: "Corte e barba", description: "O combo da casa.", price: "R$ 70" },
				{ title: "Pezinho", description: "Entre um corte e outro.", price: "R$ 15" },
			],
		}),
		s("About", {
			variant: "split",
			title: "Três cadeiras e uma fila de clientes antigos",
			text: "O Tião corta cabelo na Conde de Bonfim há quinze anos e atende pelo nome quem senta na cadeira.\n\nHorário marcado pelo WhatsApp, sem esperar em pé.",
			highlights: ["Hora marcada", "Navalha", "Café na espera"],
			photo: "/assets/lab/barbearia-2.webp",
		}),
		s("Reviews", {
			variant: "spotlight",
			rating: 4.9,
			reviews: 318,
			quotes: [
				{ text: "Melhor barba da Tijuca. Sai de lá outro homem.", author: "Rodrigo M." },
				{ text: "Pontual, caprichoso e o papo é bom.", author: "André L." },
				{ text: "Levo meu filho desde os seis anos.", author: "Marcos V." },
			],
		}),
		s("LocationHours", { variant: "map", title: "Na Conde de Bonfim", address: "Rua Conde de Bonfim, 655 - Tijuca, Rio de Janeiro - RJ", hours: tiaoHours, whatsapp: tiaoWa }),
		s("Cta", { variant: "band", title: "Cadeira livre hoje?", text: "Pergunte pelo WhatsApp.", name: "Barbearia do Tião", whatsapp: tiaoWa, ctaLabel: "Agendar" }),
		s("Footer", { variant: "dark", name: "Barbearia do Tião", tagline: "Barbearia na Tijuca", address: "Rua Conde de Bonfim, 655 - Tijuca", whatsapp: tiaoWa, instagram: "barbeariadotiao", preview: true }),
	],
);

// Boteco: overnight hours (closes at 2h), chalkboard menu without prices.
const zecaPhone = "(21) 2569-3340";
const zecaWa = "(21) 98120-4433";
const zecaHours = [
	{ days: "Terça a quinta", time: "17h à 0h" },
	{ days: "Sexta e sábado", time: "17h às 2h" },
	{ days: "Domingo", time: "12h às 20h" },
	{ days: "Segunda", time: "Fechado" },
];
const zeca = page(
	"Bar do Zeca",
	{ personality: "boteco", primary: "#0d6a48", accent: "#f2c230", fontHeading: "Alfa Slab One" },
	"Bar do Zeca · Boteco no Grajaú",
	"Chope gelado, petisco de boteco e mesa na calçada na Praça do Grajaú.",
	"/assets/lab/boteco-1.webp",
	[
		s("Header", { variant: "bar", name: "Bar do Zeca", whatsapp: zecaWa, phone: zecaPhone, ctaLabel: "Reservar" }),
		s("Hero", {
			variant: "photo",
			name: "Bar do Zeca",
			eyebrow: "Boteco · Grajaú",
			title: "Chope gelado na calçada da praça",
			subtitle: "Pastel, bolinho de bacalhau e o copo sempre cheio. Sexta e sábado até as duas.",
			photo: "/assets/lab/boteco-1.webp",
			whatsapp: zecaWa,
			phone: zecaPhone,
			ctaLabel: "Reservar mesa",
			rating: 4.5,
			reviews: 1240,
			address: "Praça Edmundo Rêgo, 12 · Grajaú",
			hours: zecaHours,
		}),
		s("Services", {
			variant: "menu",
			eyebrow: "No quadro",
			title: "Pra dividir na mesa",
			items: [
				{ title: "Pastel de camarão", description: "Massa fina, recheio farto." },
				{ title: "Bolinho de bacalhau", description: "A receita do Zeca." },
				{ title: "Torresmo", description: "Pururuca na hora." },
				{ title: "Chope", description: "Tirado com colarinho." },
				{ title: "Caldinho de feijão", description: "Pra abrir a noite." },
				{ title: "Batida de coco", description: "Da casa." },
			],
		}),
		s("Gallery", {
			variant: "mosaic",
			title: "Fim de tarde na praça",
			photos: [
				{ src: "/assets/lab/boteco-1.webp", alt: "Mesas na calçada" },
				{ src: "/assets/lab/boteco-2.webp", alt: "Petiscos e cerveja" },
				{ src: "/assets/img/rua.webp", alt: "A rua" },
			],
		}),
		s("Reviews", {
			variant: "score",
			rating: 4.5,
			reviews: 1240,
			quotes: [
				{ text: "Chope no ponto e o bolinho de bacalhau é obrigatório.", author: "Fábio C." },
				{ text: "Boteco raiz do Grajaú. Garçom gente boa.", author: "Patrícia N." },
			],
		}),
		s("Cta", { variant: "band", title: "Vem pro jogo de domingo", text: "Reserve a mesa da calçada pelo WhatsApp.", name: "Bar do Zeca", whatsapp: zecaWa, phone: zecaPhone, ctaLabel: "Reservar mesa" }),
		s("LocationHours", { variant: "banner", title: "Na Praça do Grajaú", address: "Praça Edmundo Rêgo, 12 - Grajaú, Rio de Janeiro - RJ", hours: zecaHours, phone: zecaPhone, whatsapp: zecaWa }),
		s("Footer", { variant: "brand", name: "Bar do Zeca", tagline: "Boteco no Grajaú", address: "Praça Edmundo Rêgo, 12 - Grajaú", phone: zecaPhone, whatsapp: zecaWa, preview: true }),
	],
);

// Doceria: delicado, prices only on some items, encomenda.
const neideWa = "(21) 97002-1188";
const neide = page(
	"Doces da Vó Neide",
	{ personality: "delicado", primary: "#b0566f", accent: "#f2d4c8", fontHeading: "Playfair Display" },
	"Doces da Vó Neide · Doceria em Botafogo",
	"Bolo de rolo, brigadeiro de colher e bolo de festa por encomenda. Rua Voluntários da Pátria, Botafogo.",
	"/assets/lab/doceria-1.webp",
	[
		s("Header", { variant: "centered", name: "Doces da Vó Neide", whatsapp: neideWa, ctaLabel: "Encomendar" }),
		s("Hero", {
			variant: "split",
			name: "Doces da Vó Neide",
			eyebrow: "Doceria · Botafogo",
			title: "Bolo de festa feito à mão",
			subtitle: "Brigadeiro de colher, bolo de rolo e bolo de aniversário por encomenda.",
			photo: "/assets/lab/doceria-1.webp",
			whatsapp: neideWa,
			ctaLabel: "Encomendar pelo WhatsApp",
			rating: 4.8,
			reviews: 156,
			address: "Rua Voluntários da Pátria, 88 · Botafogo",
			hours: [
				{ days: "Terça a sábado", time: "10h às 19h" },
				{ days: "Domingo", time: "10h às 14h" },
			],
		}),
		s("Services", {
			variant: "menu",
			title: "Da vitrine",
			items: [
				{ title: "Bolo de rolo", description: "Goiabada, fatia ou inteiro.", price: "R$ 12 a fatia" },
				{ title: "Brigadeiro de colher", description: "No potinho.", price: "R$ 14" },
				{ title: "Bolo de aniversário", description: "Por encomenda, com 3 dias de antecedência." },
				{ title: "Docinhos de festa", description: "Cento, por encomenda." },
			],
		}),
		s("About", {
			variant: "centered",
			title: "Receita de família",
			text: "A Neide aprendeu com a mãe e hoje faz os doces com a neta.\n\nTudo sai da cozinha dos fundos, no mesmo dia.",
			highlights: ["Feito à mão", "Por encomenda"],
			photo: "/assets/lab/doceria-2.webp",
		}),
		s("Reviews", {
			variant: "cards",
			rating: 4.8,
			reviews: 156,
			quotes: [
				{ text: "O bolo do aniversário da minha filha foi o assunto da festa.", author: "Camila B." },
				{ text: "Bolo de rolo igual ao de Recife.", author: "Joana S." },
			],
		}),
		s("Cta", { variant: "card", title: "Festa no sábado? Encomende até quarta.", name: "Doces da Vó Neide", whatsapp: neideWa, ctaLabel: "Encomendar" }),
		s("LocationHours", {
			variant: "cards",
			title: "Em Botafogo",
			address: "Rua Voluntários da Pátria, 88 - Botafogo, Rio de Janeiro - RJ",
			hours: [
				{ days: "Terça a sábado", time: "10h às 19h" },
				{ days: "Domingo", time: "10h às 14h" },
				{ days: "Segunda", time: "Fechado" },
			],
			whatsapp: neideWa,
		}),
		s("Footer", { variant: "light", name: "Doces da Vó Neide", tagline: "Doceria em Botafogo", address: "Rua Voluntários da Pátria, 88 - Botafogo", whatsapp: neideWa, instagram: "docesdavoneide", preview: true }),
	],
);

// Açaí: feira, one photo, a long priced menu, open every day.
const acaiWa = "(21) 99677-0102";
const acaiItems = [
	["Açaí 300 ml", "Com granola e banana.", "R$ 14"],
	["Açaí 500 ml", "Com granola e banana.", "R$ 20"],
	["Açaí 700 ml", "Pra dividir.", "R$ 27"],
	["Cupuaçu 500 ml", "Creme de cupuaçu.", "R$ 22"],
	["Tigela tropical", "Açaí, manga, morango e leite em pó.", "R$ 24"],
	["Vitamina de banana", "Com aveia.", "R$ 10"],
	["Suco de laranja", "Na hora, 500 ml.", "R$ 9"],
	["Misto quente", "Na chapa.", "R$ 12"],
	["Tapioca de queijo", "Com coco.", "R$ 13"],
	["Pão de queijo", "Porção com 6.", "R$ 10"],
	["Água de coco", "Gelada.", "R$ 8"],
	["Adicional", "Leite em pó, paçoca, Nutella ou morango.", "R$ 3"],
].map(([title, description, price]) => ({ title, description, price }));
const acai = page(
	"Açaí da Praça",
	{ personality: "feira", primary: "#5b1a7a", accent: "#ffd23f", fontHeading: "Anton" },
	"Açaí da Praça · Açaí na Praça Saens Peña",
	"Açaí na tigela, tapioca e suco na hora, todo dia na Praça Saens Peña.",
	"/assets/lab/acai-1.webp",
	[
		s("Header", { variant: "bar", name: "Açaí da Praça", whatsapp: acaiWa, ctaLabel: "Pedir" }),
		s("Hero", {
			variant: "photo",
			name: "Açaí da Praça",
			eyebrow: "Açaí · Tijuca",
			title: "Açaí grosso, todo dia",
			subtitle: "Na tigela ou no copo, com o adicional que você quiser. Pede pelo WhatsApp e retira sem fila.",
			photo: "/assets/lab/acai-1.webp",
			whatsapp: acaiWa,
			ctaLabel: "Pedir pelo WhatsApp",
			rating: 4.7,
			reviews: 530,
			address: "Praça Saens Peña, 45 · Tijuca",
			hours: [{ days: "Todos os dias", time: "9h às 22h" }],
		}),
		s("Services", { variant: "list", title: "O cardápio inteiro", items: acaiItems }),
		s("Reviews", { variant: "score", rating: 4.7, reviews: 530, quotes: [{ text: "Açaí grosso de verdade, não é sorvete roxo.", author: "Bruno T." }] }),
		s("Cta", { variant: "band", title: "Peça antes e retire sem fila", name: "Açaí da Praça", whatsapp: acaiWa, ctaLabel: "Pedir agora" }),
		s("LocationHours", { variant: "map", title: "Na Saens Peña", address: "Praça Saens Peña, 45 - Tijuca, Rio de Janeiro - RJ", hours: [{ days: "Todos os dias", time: "9h às 22h" }], whatsapp: acaiWa }),
		s("Footer", { variant: "brand", name: "Açaí da Praça", tagline: "Açaí na Tijuca", address: "Praça Saens Peña, 45 - Tijuca", whatsapp: acaiWa, instagram: "acaidapraca", preview: true }),
	],
);

// Loja de roupa: moderno, 2 photos, no rating, no prices.
const linhoWa = "(21) 98877-6543";
const linho = page(
	"Ateliê Linho",
	{ personality: "moderno", primary: "#3d4a2f", accent: "#c8643b", fontHeading: "Familjen Grotesk" },
	"Ateliê Linho · Roupas de linho em Vila Isabel",
	"Camisas, calças e vestidos de linho feitos em Vila Isabel. Prova na loja ou pelo WhatsApp.",
	"/assets/lab/roupa-1.webp",
	[
		s("Header", { variant: "simple", name: "Ateliê Linho", whatsapp: linhoWa, ctaLabel: "Falar" }),
		s("Hero", {
			variant: "split",
			name: "Ateliê Linho",
			eyebrow: "Roupas · Vila Isabel",
			title: "Linho cortado e costurado aqui",
			subtitle: "Peças em pouca quantidade, feitas no ateliê dos fundos da loja.",
			photo: "/assets/lab/roupa-1.webp",
			whatsapp: linhoWa,
			ctaLabel: "Ver peças no WhatsApp",
			address: "Rua Teodoro da Silva, 301 · Vila Isabel",
			hours: [
				{ days: "Segunda a sexta", time: "10h às 19h" },
				{ days: "Sábado", time: "10h às 15h" },
			],
		}),
		s("Services", {
			variant: "cards",
			title: "No ateliê",
			items: [
				{ title: "Camisas", description: "Linho puro, em cinco cores." },
				{ title: "Calças e bermudas", description: "Cintura com elástico ou alfaiataria." },
				{ title: "Ajuste na hora", description: "Barra e manga feitas na loja." },
				{ title: "Sob medida", description: "Tecido e modelo escolhidos com você." },
			],
		}),
		s("About", {
			variant: "split",
			title: "Pouca peça, bem feita",
			text: "Cada modelo sai em pequena quantidade, cortado e costurado no ateliê dos fundos.\n\nSe a peça não servir, o ajuste é na hora.",
			highlights: ["Linho puro", "Ajuste na hora", "Feito em Vila Isabel"],
			photo: "/assets/lab/roupa-2.webp",
		}),
		s("LocationHours", {
			variant: "map",
			title: "Em Vila Isabel",
			address: "Rua Teodoro da Silva, 301 - Vila Isabel, Rio de Janeiro - RJ",
			hours: [
				{ days: "Segunda a sexta", time: "10h às 19h" },
				{ days: "Sábado", time: "10h às 15h" },
				{ days: "Domingo", time: "Fechado" },
			],
			whatsapp: linhoWa,
		}),
		s("Footer", { variant: "light", name: "Ateliê Linho", tagline: "Roupas de linho em Vila Isabel", address: "Rua Teodoro da Silva, 301 - Vila Isabel", whatsapp: linhoWa, instagram: "atelielinho", preview: true }),
	],
);

// Through the real offline template: a giant name, no photo, a weak rating (hidden), a landline + WhatsApp.
const oficina = template({
	name: "Auto Mecânica e Borracharia Irmãos Ferreira & Filhos",
	category: "Oficina mecânica",
	neighborhood: "Penha",
	rating: 3.6,
	reviews: 7,
	phone: "(21) 2560-1144",
	whatsapp: "(21) 99210-7788",
	address: "Av. Brás de Pina, 1290 - Penha, Rio de Janeiro - RJ",
	hours: ["segunda-feira: 08:00–18:00", "sábado: 08:00–12:00"],
	mapsUrl: "https://www.google.com/maps/search/?api=1&query=Av.+Bras+de+Pina+1290",
});

// The bare minimum: name, category and a landline. No WhatsApp, no photo, no address, no rating.
const minima = template({ name: "Chaveiro Central", category: "Chaveiro", phone: "(21) 2233-4455" });

export const FIXTURES = {
	brisa: { label: "Brisa de Copa · restaurante · editorial", page: brisa },
	lamego: { label: "Padaria Lamego · padaria · clássico", page: lamego },
	cida: { label: "Salão da Cida · salão · delicado", page: cida },
	tiao: { label: "Barbearia do Tião · barbearia · noturno", page: tiao },
	zeca: { label: "Bar do Zeca · boteco · madrugada", page: zeca },
	neide: { label: "Doces da Vó Neide · doceria · delicado", page: neide },
	acai: { label: "Açaí da Praça · açaí · cardápio longo", page: acai },
	linho: { label: "Ateliê Linho · roupa · moderno", page: linho },
	oficina: { label: "Oficina (template) · nome gigante, sem foto, nota baixa", page: oficina },
	minima: { label: "Chaveiro (template) · loja mínima, só telefone fixo", page: minima },
} satisfies Record<string, Fixture>;

export type FixtureName = keyof typeof FIXTURES;
