/**
 * Dot-matrix contact display renderer, v3 (BUILD-006).
 *
 * Typed ES-module port of the updated handoff's footer/dot-matrix.js v3: a
 * hardware-style character display. Each character occupies a fixed cell of
 * five dot columns plus a spacer and seven rows; dot centres never move. The
 * source signal is strictly on/off per dot. Messages hold, then change by
 * cycling slots through discrete glyphs (~90ms) and settling left to right.
 * Newly extinguished dots leave a short stationary rose/mint/blue residual
 * (85/120/170ms, hard 420ms lifetime), cleared where a dot lights again.
 *
 * Rendering composites cached sprite layers: no blur filters and no pixel
 * readback in playback. Layers rebuild only when the character string changes.
 *
 * Lifecycle: IntersectionObserver and document visibility gate the loop; an
 * explicit pause survives both; reduced motion renders the completed primary
 * message and schedules nothing; elapsed time excludes suspended time.
 */

export const glyphs: Record<string, string> = {
	A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110', C: '01111/10000/10000/10000/10000/10000/01111',
	D: '11110/10001/10001/10001/10001/10001/11110', E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
	G: '01111/10000/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001', I: '11111/00100/00100/00100/00100/00100/11111',
	J: '00111/00010/00010/00010/10010/10010/01100', K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
	M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/11001/10101/10011/10011/10001', O: '01110/10001/10001/10001/10001/10001/01110',
	P: '11110/10001/10001/11110/10000/10000/10000', Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
	S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100', U: '10001/10001/10001/10001/10001/10001/01110',
	V: '10001/10001/10001/10001/10001/01010/00100', W: '10001/10001/10001/10101/10101/11011/10001', X: '10001/10001/01010/00100/01010/10001/10001',
	Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
	'0': '01110/10001/10011/10101/11001/10001/01110', '1': '00100/01100/00100/00100/00100/00100/01110', '2': '01110/10001/00001/00010/00100/01000/11111',
	'3': '11110/00001/00001/01110/00001/00001/11110', '4': '00010/00110/01010/10010/11111/00010/00010', '5': '11111/10000/10000/11110/00001/00001/11110',
	'6': '01110/10000/10000/11110/10001/10001/01110', '7': '11111/00001/00010/00100/01000/01000/01000', '8': '01110/10001/10001/01110/10001/10001/01110',
	'9': '01110/10001/10001/01111/00001/00001/01110',
	"'": '00100/00100/00000/00000/00000/00000/00000', '?': '01110/10001/00001/00010/00100/00000/00100', '!': '00100/00100/00100/00100/00100/00000/00100',
	'.': '00000/00000/00000/00000/00000/00100/00100', '-': '00000/00000/00000/11111/00000/00000/00000', ' ': '00000/00000/00000/00000/00000/00000/00000',
};

export interface DotMessage {
	text: string;
	mobileLines?: string[];
}

export interface DotMatrixOptions {
	text: string;
	mobileLines: string[];
	/** Additional messages after the primary one; [] holds the primary alone. Up to seven. */
	messages: DotMessage[];
	color: string;
	glow: string;
	brightness: number;
	flicker: number;
	aberration: number;
	glowStrength: number;
	pixelVariation: number;
	holdMs: number;
	transitionMs: number;
	scrambleMs: number;
	trail: number;
	maxFps: number;
}

export const defaults: Readonly<DotMatrixOptions> = Object.freeze({
	text: 'WHAT ARE YOU MAKING?',
	mobileLines: ['WHAT ARE YOU', 'MAKING?'],
	messages: [
		{ text: 'IDEAS INTO MATTER', mobileLines: ['IDEAS INTO', 'MATTER'] },
		{ text: "LET'S MAKE IT REAL", mobileLines: ["LET'S MAKE", 'IT REAL'] },
	],
	color: '#BCEED6',
	glow: '#78D8BE',
	brightness: 0.94,
	flicker: 0.08,
	aberration: 0.8,
	glowStrength: 1.5,
	pixelVariation: 0.22,
	holdMs: 5400,
	transitionMs: 1500,
	scrambleMs: 90,
	trail: 0.34,
	maxFps: 30,
});

/** Settled time used for stills: past the 750ms entrance warm-up. */
export const SETTLED_MS = 1800;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
	v = clamp(v);
	return v * v * (3 - 2 * v);
};
const hash = (n: number) => {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
};
const surface = (w: number, h: number) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
};

export interface Dot {
	x: number;
	y: number;
	index: number;
	bin: number;
	gain: number;
}
interface Frame {
	chars: string[];
	mask: Uint8Array;
	dots: Dot[];
}
interface HistoryEntry {
	mask: Uint8Array;
	time: number;
	layers: HTMLCanvasElement[];
}

export class DotMatrix {
	readonly root: HTMLElement;
	readonly options: DotMatrixOptions;
	elapsed = 0;
	activeMessage = 0;
	// Exposed for diagnostics/tests; treat as read-only.
	slots = 0;
	rows = 0;
	grid: Dot[] = [];
	frames: Frame[] = [];
	dots: Dot[] = [];
	mask: Uint8Array | null = null;
	history: HistoryEntry[] = [];
	private canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D;
	private pauseButton: HTMLButtonElement | null;
	private replayButton: HTMLButtonElement | null;
	private motion: MediaQueryList;
	private small: MediaQueryList;
	private sprites: HTMLCanvasElement[] = [];
	private ghostSprites: HTMLCanvasElement[][] = [];
	private layers: HTMLCanvasElement[] = [];
	private historyPool: HistoryEntry[] = [];
	private signalKey: string | null = null;
	private lastRenderMs: number | null = null;
	private lastTime: number | null = null;
	private lastPaint = -1;
	private raf = 0;
	private visible = false;
	private userPaused = false;
	private destroyed = false;
	private listeners: Array<() => void> = [];
	private observer: IntersectionObserver;

	constructor(root: HTMLElement, options: Partial<DotMatrixOptions> = {}) {
		this.root = root;
		this.options = { ...defaults, ...options } as DotMatrixOptions;
		if (options.text && !options.mobileLines) this.options.mobileLines = [options.text];
		if (options.text && !Object.hasOwn(options, 'messages')) this.options.messages = [];
		const bounds: Array<[keyof DotMatrixOptions, number, number]> = [
			['brightness', 0, 1], ['flicker', 0, 0.3], ['aberration', 0, 2], ['maxFps', 1, 60], ['glowStrength', 0, 3],
			['pixelVariation', 0, 0.5], ['holdMs', 2000, 30000], ['transitionMs', 600, 3000], ['scrambleMs', 60, 180], ['trail', 0, 0.65],
		];
		for (const [key, min, max] of bounds) {
			const v = this.options[key] as number;
			if (!Number.isFinite(v)) throw Error('Invalid display option: ' + key);
			(this.options[key] as number) = Math.max(min, Math.min(max, v));
		}
		const canvas = root.querySelector('canvas');
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) throw Error('Dot display needs a 2D canvas');
		this.canvas = canvas;
		this.ctx = ctx;
		this.pauseButton = root.querySelector<HTMLButtonElement>('[data-dot-pause]');
		this.replayButton = root.querySelector<HTMLButtonElement>('[data-dot-replay]');
		this.motion = matchMedia('(prefers-reduced-motion: reduce)');
		this.small = matchMedia('(max-width: 600px)');

		// Validate every message's layouts before installing any listener.
		this.layout();
		this.render(SETTLED_MS, true);
		root.classList.add('dot-ready');

		this.on(this.pauseButton, 'click', () => (this.userPaused ? this.play() : this.pause()));
		this.on(this.replayButton, 'click', () => this.replay());
		this.on(this.motion, 'change', () => {
			if (this.motion.matches) {
				this.elapsed = Math.max(SETTLED_MS, this.elapsed);
				this.render(this.elapsed, true);
			}
			this.sync();
		});
		this.on(this.small, 'change', () => {
			this.layout();
			this.render(this.elapsed, this.motion.matches);
		});
		this.on(document, 'visibilitychange', () => this.sync());
		this.observer = new IntersectionObserver(
			([entry]) => {
				this.visible = entry.isIntersecting;
				this.sync();
			},
			{ threshold: 0.08 }
		);
		this.observer.observe(root);
		this.sync();
	}

	private on(target: EventTarget | null, event: string, fn: EventListener) {
		if (!target) return;
		target.addEventListener(event, fn);
		this.listeners.push(() => target.removeEventListener(event, fn));
	}

	private layout() {
		const o = this.options;
		if (!Array.isArray(o.messages) || o.messages.length > 7) throw Error('Use up to seven additional messages');
		const messages: DotMessage[] = [{ text: o.text, mobileLines: o.mobileLines }, ...o.messages];
		const normalize = (lines: string[]) => {
			if (!Array.isArray(lines) || !lines.length || lines.length > 2) throw Error('Use one or two display lines');
			const result = lines.map((l) => String(l).toUpperCase());
			if (result.some((l) => !l.length || l.length > 32 || [...l].some((c) => !glyphs[c]))) throw Error('Unsupported dot-matrix text');
			return result;
		};
		const layouts = messages.map((m) => ({ desktop: normalize([m.text]), mobile: normalize(m.mobileLines || [m.text]) }));
		const lines = layouts.map((m) => (this.small.matches ? m.mobile : m.desktop));
		this.slots = Math.max(...lines.flat().map((l) => l.length));
		this.rows = Math.max(...lines.map((l) => l.length));
		const columns = this.slots * 6 - 1;
		this.canvas.width = columns * 10 + 32;
		this.canvas.height = Math.max(...lines.map((l) => l.length)) === 1 ? 102 : 200;
		const w = this.canvas.width;
		const h = this.canvas.height;
		// Bake each optical dot once; runtime only composites bounded cached layers.
		this.sprites = Array.from({ length: 8 }, (_, i) => {
			const c = surface(36, 36);
			const ctx = c.getContext('2d')!;
			const r = 2.35 + hash(i + 20) * 0.65;
			const halo = (color: string, radius: number, alpha: number) => {
				const g = ctx.createRadialGradient(18, 18, 0, 18, 18, radius);
				g.addColorStop(0, color);
				g.addColorStop(0.25, color);
				g.addColorStop(1, 'transparent');
				ctx.globalAlpha = clamp(alpha);
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, 36, 36);
			};
			halo(o.glow, 16, 0.12 * o.glowStrength);
			halo(o.glow, 7, 0.34 * o.glowStrength);
			const core = (color: string, dx: number, radius: number, alpha: number) => {
				ctx.fillStyle = color;
				ctx.globalAlpha = alpha;
				ctx.beginPath();
				ctx.arc(18 + dx, 18, radius, 0, Math.PI * 2);
				ctx.fill();
			};
			core('#ff827e', o.aberration, r + 0.3, 0.2);
			core('#709dff', -o.aberration, r + 0.3, 0.25);
			core(o.color, 0, r, 0.9);
			core('#e5ffe9', 0, r * 0.38, 0.38);
			return c;
		});
		// Every character occupies a fixed six-column cell. Centre only in whole cells.
		this.grid = [];
		for (let row = 0; row < this.rows; row++)
			for (let slot = 0; slot < this.slots; slot++)
				for (let y = 0; y < 7; y++)
					for (let x = 0; x < 5; x++) {
						const px = 21 + (slot * 6 + x) * 10;
						const py = (h === 200 ? 15 : 21) + (row * 11 + y) * 10;
						const seed = px * 13 + py * 37;
						this.grid.push({ x: px, y: py, index: this.grid.length, bin: Math.floor(hash(seed) * 8), gain: 1 - o.pixelVariation * hash(seed + 8) });
					}
		this.frames = lines.map((message) => {
			const chars: string[] = Array(this.slots * this.rows).fill(' ');
			message.forEach((line, row) => {
				const offset = Math.floor((this.slots - line.length) / 2);
				[...line].forEach((ch, i) => (chars[row * this.slots + offset + i] = ch));
			});
			const mask = this.maskFor(chars);
			return { chars, mask, dots: this.grid.filter((_, i) => mask[i]) };
		});
		// Tinted sprites are baked once. Afterimages never receive spatial offsets.
		this.ghostSprites = ['#e87e83', '#87dac1', '#739ce5'].map((color) =>
			this.sprites.map((sprite) => {
				const c = surface(36, 36);
				const ctx = c.getContext('2d')!;
				ctx.drawImage(sprite, 0, 0);
				ctx.globalCompositeOperation = 'source-in';
				ctx.fillStyle = color;
				ctx.fillRect(0, 0, 36, 36);
				return c;
			})
		);
		this.dots = this.frames[0].dots;
		this.mask = null;
		this.signalKey = null;
		this.history = [];
		this.lastRenderMs = null;
		this.layers = Array.from({ length: 8 }, () => surface(w, h));
		// Pool five history sets; scratch states are overwritten, never accumulated.
		this.historyPool = Array.from({ length: 5 }, () => ({ mask: new Uint8Array(this.grid.length), time: 0, layers: Array.from({ length: 3 }, () => surface(w, h)) }));
	}

	maskFor(chars: string[]): Uint8Array {
		const mask = new Uint8Array(this.grid.length);
		chars.forEach((ch, cell) => {
			const bits = glyphs[ch].replaceAll('/', '');
			for (let i = 0; i < 35; i++) mask[cell * 35 + i] = bits[i] === '1' ? 1 : 0;
		});
		return mask;
	}

	charactersAt(ms: number, still = false): string[] {
		const state = this.phase(ms, still);
		const from = this.frames[state.index].chars;
		if (!state.changing) return from;
		const to = this.frames[state.next].chars;
		const p = state.progress;
		const alphabet = 'ABCDEFGHJKLMNPRSTUVWXYZ23456789';
		return to.map((target, i) => {
			if (from[i] === target) return target;
			const position = i / Math.max(1, to.length - 1);
			const start = 0.02 + position * 0.18;
			const finish = 0.52 + position * 0.4;
			if (p < start) return from[i];
			if (p >= finish) return target;
			const step = Math.floor(((p - start) * this.options.transitionMs) / this.options.scrambleMs);
			return alphabet[(Math.floor(hash(i + state.index * 71) * alphabet.length) + step * 7) % alphabet.length];
		});
	}

	private buildHistory(entry: HistoryEntry) {
		entry.layers.forEach((layer, c) => {
			const ctx = layer.getContext('2d')!;
			ctx.clearRect(0, 0, layer.width, layer.height);
			for (let i = 0; i < entry.mask.length; i++)
				if (entry.mask[i]) {
					const d = this.grid[i];
					ctx.globalAlpha = d.gain;
					ctx.drawImage(this.ghostSprites[c][d.bin], d.x - 18, d.y - 18);
				}
			ctx.globalAlpha = 1;
		});
	}

	private updateSignal(chars: string[], ms: number, still: boolean) {
		const key = chars.join('');
		if (still || (this.lastRenderMs !== null && ms < this.lastRenderMs)) {
			this.history = [];
			this.mask = null;
			this.signalKey = null;
		}
		this.lastRenderMs = ms;
		this.history = this.history.filter((entry) => ms - entry.time < 420);
		if (key === this.signalKey) return;
		const next = this.maskFor(chars);
		// Once a pixel is re-energised, discard its old residual emission.
		this.history.forEach((entry) => {
			for (let i = 0; i < next.length; i++) if (next[i]) entry.mask[i] = 0;
			this.buildHistory(entry);
		});
		if (this.mask && !still && this.options.trail > 0) {
			let entry = this.historyPool.find((item) => !this.history.includes(item));
			if (!entry) entry = this.history.shift()!;
			entry.time = ms;
			let any = false;
			for (let i = 0; i < next.length; i++) {
				entry.mask[i] = this.mask[i] && !next[i] ? 1 : 0;
				any = any || !!entry.mask[i];
			}
			if (any) {
				this.buildHistory(entry);
				this.history.push(entry);
			}
		}
		this.mask = next;
		this.signalKey = key;
		this.layers.forEach((layer) => layer.getContext('2d')!.clearRect(0, 0, layer.width, layer.height));
		next.forEach((on, i) => {
			if (on) {
				const d = this.grid[i];
				const ctx = this.layers[d.bin].getContext('2d')!;
				ctx.globalAlpha = d.gain;
				ctx.drawImage(this.sprites[d.bin], d.x - 18, d.y - 18);
			}
		});
	}

	phase(ms: number, still = false) {
		if (still || this.frames.length === 1) return { index: 0, next: 0, progress: 0, changing: false };
		const span = this.options.holdMs + this.options.transitionMs;
		const index = Math.floor(ms / span) % this.frames.length;
		const local = ms % span;
		return { index, next: (index + 1) % this.frames.length, progress: clamp((local - this.options.holdMs) / this.options.transitionMs), changing: local >= this.options.holdMs };
	}

	render(ms: number, still = false) {
		const ctx = this.ctx;
		const { width: w, height: h } = this.canvas;
		const o = this.options;
		const t = ms / 1000;
		const chars = this.charactersAt(ms, still);
		this.updateSignal(chars, ms, still);
		ctx.clearRect(0, 0, w, h);
		ctx.globalCompositeOperation = 'screen';
		this.activeMessage = this.phase(ms, still).index;
		// Decay is optical persistence at OFF pixel locations, never interpolated glyph geometry.
		this.history.forEach((entry) =>
			entry.layers.forEach((layer, c) => {
				const age = ms - entry.time;
				ctx.globalAlpha = o.trail * Math.exp(-age / [85, 120, 170][c]) * (1 - smooth((age - 300) / 120));
				ctx.drawImage(layer, 0, 0);
			})
		);
		const entrance = still ? 1 : 0.55 + 0.45 * smooth(ms / 750);
		const exposure = still ? 1 : 1 + 0.025 * Math.sin(t * 0.71) + 0.014 * Math.sin(t * 1.13);
		this.layers.forEach((layer, i) => {
			const shimmer = still ? 1 : 1 - o.flicker * (0.5 + 0.5 * Math.sin(t * (0.7 + i * 0.07) + i * 2.3));
			ctx.globalAlpha = clamp(o.brightness * exposure * shimmer * entrance);
			ctx.drawImage(layer, 0, 0);
		});
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = 'source-over';
	}

	private sync() {
		if (this.destroyed) return;
		cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.lastTime = null;
		this.lastPaint = -1;
		if (this.pauseButton) {
			this.pauseButton.textContent = this.userPaused ? 'Play display' : 'Pause display';
			this.pauseButton.disabled = this.motion.matches;
		}
		if (this.replayButton) this.replayButton.disabled = this.motion.matches;
		if (this.motion.matches || this.userPaused || !this.visible || document.hidden) return;
		const tick = (now: number) => {
			if (this.destroyed) return;
			if (this.lastTime !== null) this.elapsed += Math.max(0, now - this.lastTime);
			this.lastTime = now;
			if (this.lastPaint < 0 || now - this.lastPaint >= 1000 / this.options.maxFps) {
				this.render(this.elapsed);
				const interval = 1000 / this.options.maxFps;
				// Preserve the cadence remainder so 30fps holds on 60/120Hz displays.
				this.lastPaint = this.lastPaint < 0 ? now : now - ((now - this.lastPaint) % interval);
			}
			this.raf = requestAnimationFrame(dotMatrixTick);
		};
		// Named so tests can attribute scheduled frames to this component.
		const dotMatrixTick = (now: number) => tick(now);
		Object.defineProperty(dotMatrixTick, 'name', { value: 'dotMatrixTick' });
		this.raf = requestAnimationFrame(dotMatrixTick);
	}

	play() {
		this.userPaused = false;
		this.sync();
	}
	pause() {
		this.userPaused = true;
		this.sync();
	}
	get paused() {
		return this.userPaused;
	}
	replay() {
		this.elapsed = 0;
		this.userPaused = false;
		if (this.motion.matches) this.render(SETTLED_MS, true);
		this.sync();
	}
	destroy() {
		if (this.destroyed) return;
		this.destroyed = true;
		cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer.disconnect();
		this.listeners.forEach((off) => off());
		this.listeners = [];
		this.frames = [];
		this.dots = [];
		this.layers = [];
		this.history = [];
		this.historyPool = [];
		this.sprites = [];
		this.ghostSprites = [];
		this.grid = [];
	}
}
