// "Aberto agora": the only client JS a site ships, and only when it has hours. The pages are static
// (rendered once), so "open now" has to be worked out in the visitor's browser. `openStatus` is
// self-contained on purpose: render.ts inlines it with .toString(), and the tests call it directly.

export interface DayHours {
	days: string;
	time: string;
}

/**
 * Status for `now` (the visitor's local time; sites are local businesses) from free-form PT-BR hours:
 * days like "Seg a Sex", "Segunda a sábado", "Domingo", "Sexta e sábado", "Todos os dias";
 * times like "7h às 20h", "07:00–20:00", "12h à 0h", "Fechado". Null when nothing parses.
 */
export function openStatus(hours: DayHours[], now: Date): { open: boolean; label: string; today: number } | null {
	const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
	const norm = (s: string) =>
		s
			.toLowerCase()
			.normalize("NFD")
			.replace(/[̀-ͯ]/g, "");
	const dayIdx = (w: string) => DAYS.indexOf(norm(w).slice(0, 3));
	const daysOf = (s: string): number[] => {
		const t = norm(s);
		if (/todos|diariamente|todo dia/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
		const out = new Set<number>();
		const words = t.match(/[a-z]+/g) ?? [];
		for (let i = 0; i < words.length; i++) {
			const a = dayIdx(words[i]!);
			if (a < 0) continue;
			if (words[i + 1] === "a" && words[i + 2] && dayIdx(words[i + 2]!) >= 0) {
				const b = dayIdx(words[i + 2]!);
				for (let d = a; ; d = (d + 1) % 7) {
					out.add(d);
					if (d === b) break;
				}
				i += 2;
			} else out.add(a);
		}
		return [...out];
	};
	const mins = (s: string) => {
		const m = s.match(/(\d{1,2})(?:[:h]\s*(\d{2}))?/);
		return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
	};
	const spans = (time: string): [number, number][] =>
		norm(time)
			.split(/,|\be\b|;/)
			.map((part) => {
				const [a, b] = part.split(/\s*(?:as|a|ate|-|–|—)\s+|\s*[-–—]\s*/).map(mins);
				if (a == null || b == null) return null;
				return [a, b <= a ? b + 1440 : b] as [number, number];
			})
			.filter((x): x is [number, number] => !!x);
	// "às 20h", "à 1h", "à meia-noite", "ao meio-dia" (a span may run past 24h: "18h às 2h").
	const at = (m: number) => {
		const h = Math.floor(m / 60) % 24;
		const mm = m % 60;
		if (!mm && h === 0) return "à meia-noite";
		if (!mm && h === 12) return "ao meio-dia";
		return `${h === 1 ? "à" : "às"} ${mm ? `${h}h${String(mm).padStart(2, "0")}` : `${h}h`}`;
	};

	const table: [number, number][][] = [[], [], [], [], [], [], []];
	let any = false;
	for (const h of hours) {
		const ds = daysOf(h.days);
		const tt = norm(h.time);
		const ss: [number, number][] = /fechad/.test(tt) ? [] : /24\s*h|24 horas/.test(tt) && !/\d\s*(h|:\d\d)?\s*(as|a|-|–)\s*\d/.test(tt) ? [[0, 1440]] : spans(h.time);
		for (const d of ds) {
			table[d] = ss;
			any = true;
		}
	}
	if (!any) return null;
	const today = now.getDay();
	const t = now.getHours() * 60 + now.getMinutes();
	// Yesterday's span past midnight ("12h à 0h", "18h às 2h") still counts.
	for (const [, b] of table[(today + 6) % 7]!) if (b > 1440 && t < b - 1440) return { open: true, label: `Aberto agora · fecha ${at(b)}`, today };
	for (const [a, b] of table[today]!) {
		if (b - a >= 1440) return { open: true, label: "Aberto 24 horas", today };
		if (t >= a && t < b) return { open: true, label: `Aberto agora · fecha ${at(b)}`, today };
		if (t < a) return { open: false, label: `Fechado · abre ${at(a)}`, today };
	}
	for (let i = 1; i <= 7; i++) {
		const next = table[(today + i) % 7]![0];
		if (next) return { open: false, label: `Fechado · abre ${i === 1 ? "amanhã" : ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][(today + i) % 7]} ${at(next[0])}`, today };
	}
	return { open: false, label: "Fechado", today };
}

/** Day indexes (0 = domingo) a "days" label covers ("Seg a Sex", "Sexta e sábado", "Todos os dias"). Self-contained (inlined). */
export function dayIndexes(label: string): number[] {
	const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
	const t = label
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "");
	if (/todos|diariamente|todo dia/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
	const idx = (w: string) => DAYS.indexOf(w.slice(0, 3));
	const out: number[] = [];
	const words = t.match(/[a-z]+/g) || [];
	for (let i = 0; i < words.length; i++) {
		const a = idx(words[i]!);
		if (a < 0) continue;
		if (words[i + 1] === "a" && words[i + 2] && idx(words[i + 2]!) >= 0) {
			const b = idx(words[i + 2]!);
			for (let d = a; ; d = (d + 1) % 7) {
				out.push(d);
				if (d === b) break;
			}
			i += 2;
		} else out.push(a);
	}
	return out;
}

/** "08:00–18:00" → "8h às 18h", "12h à 0h" → "12h à meia-noite". Display only; parsing reads the raw text. */
export function prettyTime(time: string): string {
	const h = (hh: string, mm?: string) => `${Number(hh)}h${mm && mm !== "00" ? mm : ""}`;
	return time
		.replace(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/g, (_, a, b, c, d) => `${h(a, b)} às ${h(c, d)}`)
		.replace(/(^|\s)(?:às|as|à|a)\s+(?:0|00|24)(?::00|h)?(?=\s|$|,)/gi, "$1à meia-noite")
		.replace(/(^|\s)às\s+12h(?=\s|$|,)/g, "$1ao meio-dia");
}

/**
 * Inline script: fills every [data-open] inside a [data-hours] element with the status, and marks
 * today's row ([data-days]) in the hours tables.
 * `__name` shim: wrangler bundles with esbuild keepNames, which wraps inner functions in __name(...).
 */
export const OPEN_SCRIPT = `(function(){var __name=function(f){return f};var openStatus=${openStatus.toString()};var dayIndexes=${dayIndexes.toString()};var now=new Date();document.querySelectorAll("[data-hours]").forEach(function(el){try{var s=openStatus(JSON.parse(el.getAttribute("data-hours")),now);if(!s)return;el.querySelectorAll("[data-open]").forEach(function(o){o.textContent=s.label;o.classList.add(s.open?"is-open":"is-closed");o.hidden=false});}catch(e){}});document.querySelectorAll("[data-days]").forEach(function(r){try{if(dayIndexes(r.getAttribute("data-days")).indexOf(now.getDay())>=0)r.classList.add("is-today")}catch(e){}});})();`;

const DAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/**
 * One line per day (Google's "segunda-feira: 08:00–18:00") → ranges of days with the same hours
 * ("Seg a sex" · "8h às 18h", "Sáb" · "8h às 12h", "Dom" · "Fechado"). When the input is per-day and
 * covers most of the week, a day missing from it is closed. Labels that already group days
 * ("Segunda a quinta") pass through unchanged.
 */
export function groupHours(hours: DayHours[]): DayHours[] {
	if (hours.length < 2 || !hours.every((h) => dayIndexes(h.days).length === 1)) return hours;
	const byDay: (string | undefined)[] = Array(7).fill(undefined);
	// The raw time stays (openStatus parses it); prettyTime only decides which days are equal.
	for (const h of hours) byDay[dayIndexes(h.days)[0]!] = h.time.trim();
	const known = byDay.filter((t) => t !== undefined).length;
	const label = (t?: string) => (t === undefined || /fechad|closed/i.test(t) ? "Fechado" : t);
	const same = (a?: string, b?: string) => prettyTime(label(a)) === prettyTime(label(b));
	const skip = (t?: string) => t === undefined && known < 5; // too few days known to call the rest closed
	const order = [1, 2, 3, 4, 5, 6, 0]; // Monday first, Sunday last
	const out: DayHours[] = [];
	for (let i = 0; i < order.length; ) {
		const t = byDay[order[i]!];
		if (skip(t)) {
			i++;
			continue;
		}
		let j = i;
		while (j + 1 < order.length && !skip(byDay[order[j + 1]!]) && same(byDay[order[j + 1]!], t)) j++;
		const a = DAY_SHORT[order[i]!]!;
		const b = DAY_SHORT[order[j]!]!.toLowerCase();
		out.push({ days: i === j ? a : j === i + 1 ? `${a} e ${b}` : `${a} a ${b}`, time: label(t) });
		i = j + 1;
	}
	return out;
}

/** "Av. Atlântica, 1702 - Copacabana, Rio de Janeiro - RJ, 22021-001, Brasil" → "Av. Atlântica, 1702 · Copacabana". */
export function formatAddress(address?: string): string | undefined {
	if (!address) return undefined;
	const a = address
		.trim()
		.replace(/\s+/g, " ")
		.replace(/,?\s*(Brasil|Brazil)\s*$/i, "")
		.replace(/,?\s*\d{5}-?\d{3}\s*$/, "")
		.replace(/,\s*[^,]+?\s+-\s+[A-Z]{2}\s*$/u, "") // ", Rio de Janeiro - RJ"
		.replace(/\s+-\s+/g, " · ")
		.replace(/[,\s·]+$/, "");
	return a || undefined;
}
