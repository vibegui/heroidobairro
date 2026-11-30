// The Herói do Bairro tag on every preview (site, slides, card): a fixed pill in the brand yellow/black that
// opens heroidobairro.com.br. Loud on purpose: it is the ad. The page keeps room for it at the bottom (and,
// on a site's phone layout, it sits above the WhatsApp bar), so it never covers the owner's content.
const DOMAIN = "heroidobairro.com.br";

export const PILL_CSS = `.hb-pill{position:fixed;z-index:2147483000;left:50%;bottom:calc(14px + env(safe-area-inset-bottom) + var(--hb-lift,0px));transform:translateX(-50%);display:inline-flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);padding:7px 16px 7px 7px;border-radius:999px;background:#ffd400;color:#111;border:2px solid #111;box-shadow:0 10px 28px -8px rgb(0 0 0/.45),0 0 0 3px rgb(255 255 255/.85);font:800 14px/1.1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:-.01em;text-decoration:none;white-space:nowrap;-webkit-tap-highlight-color:transparent;transition:bottom .28s cubic-bezier(.2,.8,.2,1);animation:hb-in .5s cubic-bezier(.2,.9,.3,1.3) both}
.hb-pill img{width:28px;height:28px;border-radius:50%;background:#111;flex:none}
.hb-pill small{display:block;font:700 10px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;opacity:.7}
.hb-pill b{font-weight:900;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:2px}
.hb-pill:hover{transform:translateX(-50%) translateY(-2px)}
@keyframes hb-in{from{opacity:0;transform:translateX(-50%) translateY(24px)}}
body.hb-prev{padding-bottom:calc(76px + env(safe-area-inset-bottom) + var(--hb-lift,0px))!important}
@media print{.hb-pill{display:none}body.hb-prev{padding-bottom:0!important}}`;

export const pillHtml = () =>
	`<a class="hb-pill" aria-label="Prévia feita com o Herói do Bairro: abrir heroidobairro.com.br" href="https://${DOMAIN}/?utm_source=preview" target="_blank" rel="noopener"><img src="https://${DOMAIN}/icon-192.png" alt="Herói do Bairro" width="28" height="28"><span><small>Prévia · feito com</small><b>${DOMAIN}</b> ↗</span></a>`;
