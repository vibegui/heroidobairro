export interface Props {
	/** @title Variação */
	variant?: "wave" | "zigzag" | "tiles" | "dots" | "calcadao" | "stitch" | "ornament";
}

/**
 * A decorative break between two sections, drawn in CSS from the theme colors (no image, no text):
 * wave (scalloped edge in the brand color) · zigzag (pinking-shears edge) · tiles (a strip of azulejo)
 * · dots (a row of dots) · calcadao (the black-and-white waves of the Copacabana sidewalk) · stitch
 * (a sewn seam) · ornament (a rule with a diamond in the middle). Hidden from screen readers.
 */
export default function Divider({ variant = "wave" }: Props) {
	return <div class={`dv dv-${variant}`} role="presentation" aria-hidden="true" />;
}

// Masks only need an opaque and a transparent stop: var(--text) is opaque on every theme.
export const css = `
.dv{display:block;width:100%}
.dv-wave{height:22px;background:var(--primary);-webkit-mask:radial-gradient(12px at 50% 0,transparent 97%,var(--text)) 50% 0/24px 22px repeat-x;mask:radial-gradient(12px at 50% 0,transparent 97%,var(--text)) 50% 0/24px 22px repeat-x}
.dv-zigzag{height:16px;background:linear-gradient(135deg,var(--accent) 50%,transparent 50%) 0 0/16px 16px repeat-x,linear-gradient(225deg,var(--accent) 50%,transparent 50%) 0 0/16px 16px repeat-x}
.dv-tiles{height:64px;border-block:3px solid var(--primary);background:radial-gradient(circle,var(--primary) 0 12%,transparent 12.5% 20%,var(--primary) 20.5% 25%,transparent 25.5%),radial-gradient(circle at 0 0,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 100% 0,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 0 100%,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),radial-gradient(circle at 100% 100%,transparent 0 30%,var(--primary) 30.5% 38%,transparent 38.5%),linear-gradient(45deg,transparent 48.5%,color-mix(in srgb,var(--primary) 55%,var(--surface)) 49% 51%,transparent 51.5%),linear-gradient(-45deg,transparent 48.5%,color-mix(in srgb,var(--primary) 55%,var(--surface)) 49% 51%,transparent 51.5%),var(--surface);background-size:58px 58px;background-position:center}
.dv-dots{height:12px;margin-block:var(--s5);background:radial-gradient(circle,var(--primary) 0 4px,transparent 4.5px) 50% 50%/22px 12px repeat-x}
.dv-calcadao{height:52px;background-color:var(--surface);background-image:radial-gradient(circle at 50% 100%,transparent 0 34%,var(--text) 35% 54%,transparent 55%),radial-gradient(circle at 50% 0,transparent 0 34%,var(--text) 35% 54%,transparent 55%);background-size:64px 26px;background-position:0 0,32px 26px}
.dv-stitch{height:0;max-width:calc(var(--maxw) - var(--gutter)*2);margin:var(--s5) auto;border-top:2px dashed var(--line-strong)}
.dv-ornament{display:flex;align-items:center;gap:var(--s5);max-width:min(560px,calc(100% - var(--gutter)*2));min-height:18px;margin:var(--s6) auto;background:radial-gradient(circle,var(--primary) 0 5px,transparent 5.5px) 50% 50%/18px 18px no-repeat}
.dv-ornament::before,.dv-ornament::after{content:"";flex:1;border-top:1px solid var(--line-strong)}
`;
