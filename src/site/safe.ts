// Review quotes go on public sites under heroidobairro.com.br: drop any that mention drugs, sex,
// weapons, slurs or swearing, so those keywords never land on our domain. Word match on
// accent-free lowercase text (so "café em pó" or "arma-zém" don't trip it).
// ponytail: a fixed word list; swap for a moderation model if false negatives show up.

const WORDS = [
	// drogas
	"droga", "drogas", "drogado", "drogada", "drogados", "drogadas", "maconheiros", "maconha", "maconheiro", "baseado", "beck", "cocaina", "coca", "crack", "lsd", "ecstasy", "bala", "md", "mdma", "lança perfume", "loló", "lolo", "trafico", "traficante", "boca de fumo", "chapado", "chapada", "noia", "noias", "pino", "traficantes",
	// sexo
	"sexo", "sexual", "puta", "putaria", "puteiro", "putas", "prostitutas", "prostituta", "prostituicao", "garota de programa", "programa sexual", "porno", "pornografia", "nude", "nudes", "safada", "safado",
	// violência / armas
	"arma", "armas", "revolver", "pistola", "tiro", "tiroteio", "bala perdida", "facada", "assalto", "assaltos", "assaltado", "assaltada", "assaltante", "assaltantes", "tiros", "estupro", "estuprador", "morte", "matar",
	// palavrões e ofensas
	"porra", "caralho", "merda", "foda", "foder", "fodido", "cu", "buceta", "piroca", "pau no cu", "viado", "bicha", "sapatao", "macaco", "vagabunda", "vagabundo", "corno", "otario", "idiota", "imbecil", "lixo",
	// golpes / ilícitos
	"golpe", "golpista", "fraude", "roubo", "ladrao", "ladroes", "ladra", "golpes", "pirata", "pirataria", "contrabando",
];

const norm = (s: string) =>
	s
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

const PATTERN = new RegExp(`(?:^| )(?:${WORDS.map((w) => norm(w).replace(/ /g, " ")).join("|")})(?: |$)`);

/** False when the text mentions anything we don't want on our domain. */
export const isSafeText = (text: string | undefined) => !text || !PATTERN.test(` ${norm(text)} `);
