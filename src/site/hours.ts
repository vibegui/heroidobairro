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
		if (t < a) return { open: false, label: `Fechado agora · abre ${at(a)}`, today };
	}
	for (let i = 1; i <= 7; i++) {
		const next = table[(today + i) % 7]![0];
		if (next) return { open: false, label: `Fechado agora · abre ${i === 1 ? "amanhã" : ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][(today + i) % 7]} ${at(next[0])}`, today };
	}
	return { open: false, label: "Fechado agora", today };
}

/**
 * Inline script: fills every [data-open] inside a [data-hours] element with the status.
 * `__name` shim: wrangler bundles with esbuild keepNames, which wraps inner functions in __name(...).
 */
export const OPEN_SCRIPT = `(function(){var __name=function(f){return f};var openStatus=${openStatus.toString()};var now=new Date();document.querySelectorAll("[data-hours]").forEach(function(el){try{var s=openStatus(JSON.parse(el.getAttribute("data-hours")),now);if(!s)return;el.querySelectorAll("[data-open]").forEach(function(o){o.textContent=s.label;o.classList.add(s.open?"is-open":"is-closed");o.hidden=false});}catch(e){}});})();`;
