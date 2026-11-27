/**
 * SVG ingestion for the signal display engine.
 *
 * Accepts a trusted SVG string or a same-origin URL. Sanitises before any
 * rasterisation (no scripts, event handlers, foreignObject, embedded
 * animation or external resources), scopes ids per load, resolves
 * currentColor explicitly, applies optional paint overrides, and rasterises
 * through an isolated <img> at a bounded resolution. SVG is parsed once per
 * load, never per frame.
 */
import { SignalDisplayError } from './config';

export interface PaintOverride {
	id: string; // group/element id in the original SVG
	fill?: string;
	stroke?: string;
	opacity?: number;
}

export interface LoadedSvg {
	/** Sanitised, id-scoped markup. */
	markup: string;
	viewBox: [number, number, number, number];
	width: number;
	height: number;
	/** Original id → scoped id. */
	ids: Map<string, string>;
}

export interface RasterOptions {
	/** Raster width in px (height follows the viewBox); bounded to 4096. */
	width?: number;
	/** Monochrome tint: replaces colour, keeps alpha. */
	tint?: string;
	/** Value for currentColor (default #ffffff). */
	currentColor?: string;
	paint?: PaintOverride[];
	/** Show only these original ids (plus nothing else); used for per-group layers. */
	only?: string[];
	/** Hide these original ids. */
	hide?: string[];
}

const BANNED_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'animate', 'animatemotion', 'animatetransform', 'animatecolor', 'set', 'discard', 'handler', 'listener']);
const URL_ATTRS = ['href', 'xlink:href', 'src'];
let loadSeq = 0;

/** Same-origin URL or SVG text → sanitised, scoped SVG. */
export async function loadSvg(input: string, opts: { signal?: AbortSignal } = {}): Promise<LoadedSvg> {
	let text = input;
	if (!/^\s*</.test(input)) {
		const url = new URL(input, location.href);
		if (url.origin !== location.origin) throw new SignalDisplayError(`SVG URL must be same-origin: ${url.href}`);
		const res = await fetch(url, { signal: opts.signal, credentials: 'same-origin' });
		if (!res.ok) throw new SignalDisplayError(`SVG load failed (${res.status}): ${url.pathname}`);
		text = await res.text();
	}
	return parseSvg(text);
}

export function parseSvg(text: string): LoadedSvg {
	const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
	const root = doc.documentElement;
	if (doc.getElementsByTagName('parsererror').length || root.localName !== 'svg') throw new SignalDisplayError('Not a well-formed SVG document');

	const all = [root, ...Array.from(root.getElementsByTagName('*'))];
	for (const el of all) {
		const tag = el.localName.toLowerCase();
		if (BANNED_TAGS.has(tag)) throw new SignalDisplayError(`Unsupported SVG feature: <${el.localName}>`);
		for (const attr of Array.from(el.attributes)) {
			const name = attr.name.toLowerCase();
			const value = attr.value.trim();
			if (name.startsWith('on')) throw new SignalDisplayError(`Unsupported SVG feature: event handler ${attr.name}`);
			if (URL_ATTRS.includes(name) && value && !value.startsWith('#') && !/^data:image\/(png|jpeg|webp|gif);/i.test(value))
				throw new SignalDisplayError(`Unsupported SVG feature: external resource in ${attr.name}`);
			if (/url\(\s*(?!['"]?#)/i.test(value)) throw new SignalDisplayError(`Unsupported SVG feature: external url() in ${attr.name}`);
		}
		if (tag === 'style') {
			const css = el.textContent || '';
			if (/@import|url\(\s*(?!['"]?#)/i.test(css)) throw new SignalDisplayError('Unsupported SVG feature: external resource in <style>');
		}
	}

	// Scope ids and their references so instances can never collide.
	const prefix = `sd${++loadSeq}-`;
	const ids = new Map<string, string>();
	for (const el of all) {
		const id = el.getAttribute('id');
		if (id) {
			ids.set(id, prefix + id);
			el.setAttribute('id', prefix + id);
		}
	}
	const rewrite = (v: string) =>
		v.replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (m, q, id) => (ids.has(id) ? `url(#${ids.get(id)})` : m));
	for (const el of all) {
		for (const attr of Array.from(el.attributes)) {
			const n = attr.name.toLowerCase();
			if ((n === 'href' || n === 'xlink:href') && attr.value.startsWith('#')) {
				const id = attr.value.slice(1);
				if (ids.has(id)) el.setAttribute(attr.name, '#' + ids.get(id));
			} else if (attr.value.includes('url(')) el.setAttribute(attr.name, rewrite(attr.value));
		}
		if (el.localName === 'style' && el.textContent) el.textContent = rewrite(el.textContent).replace(/#([A-Za-z_][\w-]*)/g, (m, id) => (ids.has(id) ? '#' + ids.get(id) : m));
	}

	// viewBox (negative origins preserved) and intrinsic size.
	const vbAttr = root.getAttribute('viewBox');
	const wAttr = parseFloat(root.getAttribute('width') || '');
	const hAttr = parseFloat(root.getAttribute('height') || '');
	let viewBox: [number, number, number, number];
	if (vbAttr) {
		const v = vbAttr.trim().split(/[\s,]+/).map(Number);
		if (v.length !== 4 || v.some((n) => !Number.isFinite(n)) || v[2] <= 0 || v[3] <= 0) throw new SignalDisplayError('Invalid SVG viewBox');
		viewBox = v as [number, number, number, number];
	} else if (wAttr > 0 && hAttr > 0) viewBox = [0, 0, wAttr, hAttr];
	else throw new SignalDisplayError('SVG needs a viewBox or width and height');
	const width = wAttr > 0 ? wAttr : viewBox[2];
	const height = hAttr > 0 ? hAttr : (width * viewBox[3]) / viewBox[2];
	root.setAttribute('viewBox', viewBox.join(' '));
	return { markup: new XMLSerializer().serializeToString(root), viewBox, width, height, ids };
}

/** Rasterise a loaded SVG to an ImageBitmap at a bounded resolution. */
export async function rasterize(svg: LoadedSvg, opts: RasterOptions = {}): Promise<ImageBitmap> {
	const width = Math.max(1, Math.min(4096, Math.round(opts.width ?? svg.width)));
	const height = Math.max(1, Math.min(4096, Math.round((width * svg.viewBox[3]) / svg.viewBox[2])));
	const doc = new DOMParser().parseFromString(svg.markup, 'image/svg+xml');
	const root = doc.documentElement;
	root.setAttribute('width', String(width));
	root.setAttribute('height', String(height));
	root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
	root.setAttribute('color', opts.currentColor ?? '#ffffff'); // resolve currentColor explicitly
	const scoped = (id: string) => {
		const s = svg.ids.get(id);
		if (!s) throw new SignalDisplayError(`SVG has no element with id "${id}"`);
		return CSS.escape(s);
	};
	const rules: string[] = [];
	for (const p of opts.paint ?? []) {
		const sel = `#${scoped(p.id)}, #${scoped(p.id)} *`;
		if (p.fill) rules.push(`${sel} { fill: ${cssColor(p.fill)} !important; }`);
		if (p.stroke) rules.push(`${sel} { stroke: ${cssColor(p.stroke)} !important; }`);
		if (p.opacity !== undefined) rules.push(`#${scoped(p.id)} { opacity: ${Math.max(0, Math.min(1, p.opacity))} !important; }`);
	}
	if (opts.only?.length) {
		// Hide every element, then re-show the chosen subtrees and their ancestors.
		const keep = new Set<Element>();
		for (const id of opts.only) {
			const el = doc.getElementById(svg.ids.get(id) ?? '');
			if (!el) throw new SignalDisplayError(`SVG has no element with id "${id}"`);
			for (let n: Element | null = el; n && n !== root; n = n.parentElement) keep.add(n);
			el.querySelectorAll('*').forEach((c) => keep.add(c));
		}
		for (const el of Array.from(root.getElementsByTagName('*'))) {
			const graphic = !['defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop', 'pattern', 'filter', 'style', 'title', 'desc', 'symbol', 'marker'].includes(el.localName);
			const inDefs = !!el.closest('defs, clipPath, mask, pattern, symbol, marker, linearGradient, radialGradient, filter');
			if (graphic && !inDefs && !keep.has(el)) (el as SVGElement).setAttribute('visibility', 'hidden');
		}
	}
	for (const id of opts.hide ?? []) rules.push(`#${scoped(id)} { display: none !important; }`);
	if (rules.length) {
		const style = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
		style.textContent = rules.join('\n');
		root.insertBefore(style, root.firstChild);
	}
	const markup = new XMLSerializer().serializeToString(root);
	const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
	try {
		const img = new Image(width, height);
		img.decoding = 'async';
		img.src = url;
		await img.decode().catch(() => {
			throw new SignalDisplayError('SVG could not be decoded for rendering');
		});
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(img, 0, 0, width, height);
		if (opts.tint) {
			ctx.globalCompositeOperation = 'source-in';
			ctx.fillStyle = cssColor(opts.tint);
			ctx.fillRect(0, 0, width, height);
		}
		return await createImageBitmap(canvas);
	} finally {
		URL.revokeObjectURL(url);
	}
}

function cssColor(v: string): string {
	if (!/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(v.trim())) throw new SignalDisplayError(`Unsupported colour value "${v}"`);
	return v.trim();
}
