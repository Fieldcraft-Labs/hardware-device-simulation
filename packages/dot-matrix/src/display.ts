/**
 * Dot-matrix display: a hardware-style character display on a canvas.
 *
 * Each character occupies a fixed cell of five dot columns plus a spacer
 * and seven rows; dot centres never move. Each dot is strictly on or off.
 * Messages hold, then change by cycling character slots through discrete
 * glyphs (every `scrambleMs`) and settling left to right. Newly extinguished
 * dots leave a short, stationary red/green/blue afterglow (85/120/170ms,
 * gone within 420ms), cleared where a dot lights again.
 *
 * Rendering composites cached sprite layers: no blur filters and no pixel
 * readback during playback. Layers rebuild only when the characters change.
 *
 * The display draws only on the canvas it is given. It sets the canvas's
 * drawing-buffer size; the page sets its CSS size.
 */
import { clamp01 as clamp, createFrameLoop, smooth01 as smooth, watchLifecycle, type FrameLoop, type Lifecycle } from '@fieldcraft-labs/shared';
import { DotMatrixError } from './errors';
import { GLYPHS, type Glyph, mergeGlyphs } from './glyphs';
import { DEFAULT_SETTINGS, PRESETS, PRESET_KIND, PRESET_VERSION, type DotMatrixPreset, type DotMessage, type PresetName, parsePreset } from './presets';
import { type DotMatrixSettings, resolveSettings } from './settings';

/** Settled time used for stills: past the 750ms entrance warm-up. */
export const SETTLED_MS = 1800;

/** Content limits. Defaults: 4 lines, 64 characters per line, 16 messages. */
export interface DotMatrixLimits {
	lines: number;
	chars: number;
	messages: number;
}
const DEFAULT_LIMITS: DotMatrixLimits = { lines: 4, chars: 64, messages: 16 };
const HARD_LIMITS: DotMatrixLimits = { lines: 8, chars: 128, messages: 64 };

export interface DotMatrixOptions {
	/** Messages to cycle through. Each is one line, or an array of lines. Default ['DOT MATRIX']. */
	messages?: DotMessage[];
	/** A built-in preset name or a preset object. Default 'mint'. */
	preset?: PresetName | DotMatrixPreset;
	/** Settings applied over the preset. */
	settings?: Partial<DotMatrixSettings>;
	/** Extra or replacement 5x7 glyphs, keyed by character. */
	glyphs?: Record<string, Glyph>;
	/** Content limits, up to 8 lines, 128 characters per line and 64 messages. */
	limits?: Partial<DotMatrixLimits>;
	/** Start playing when visible (default true). false starts paused. */
	autoplay?: boolean;
	/** Stop while offscreen (default true). */
	pauseOffscreen?: boolean;
	/** Stop while the tab is hidden (default true). */
	pauseWhenHidden?: boolean;
	/** Show a settled still and schedule no frames under prefers-reduced-motion (default true). */
	respectReducedMotion?: boolean;
}

/** A dot address on the fixed grid, in canvas pixels. */
export interface Dot {
	readonly x: number;
	readonly y: number;
	readonly index: number;
	readonly bin: number;
	readonly gain: number;
}

/** Read-only diagnostic snapshot, for tests and tooling. */
export interface DotMatrixState {
	readonly slots: number;
	readonly rows: number;
	readonly grid: readonly Dot[];
	readonly mask: Uint8Array | null;
	readonly history: ReadonlyArray<{ readonly mask: Uint8Array; readonly time: number }>;
	readonly messages: readonly (readonly string[])[];
	readonly renders: number;
}

interface Frame {
	chars: string[];
}
interface HistoryEntry {
	mask: Uint8Array;
	time: number;
	layers: HTMLCanvasElement[];
}
interface Phase {
	from: string[];
	to: string[];
	seed: number;
	index: number;
	progress: number;
	changing: boolean;
}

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
const SCRAMBLE_ALPHABET = 'ABCDEFGHJKLMNPRSTUVWXYZ23456789';

/** Create a display on `canvas`. Throws DotMatrixError for invalid options. */
export function createDotMatrix(canvas: HTMLCanvasElement, options: DotMatrixOptions = {}): DotMatrix {
	return new DotMatrix(canvas, options);
}

export class DotMatrix {
	readonly canvas: HTMLCanvasElement;
	#ctx: CanvasRenderingContext2D;
	#settings: DotMatrixSettings;
	#glyphs: Readonly<Record<string, Glyph>>;
	#limits: DotMatrixLimits;
	#messages: string[][] = [];
	#source: DotMessage[] = [];
	#slots = 0;
	#rows = 0;
	#grid: Dot[] = [];
	#frames: Frame[] = [];
	#intro: string[] | null = null;
	#origin = 0;
	#mask: Uint8Array | null = null;
	#history: HistoryEntry[] = [];
	#historyPool: HistoryEntry[] = [];
	#sprites: HTMLCanvasElement[] = [];
	#ghostSprites: HTMLCanvasElement[][] = [];
	#layers: HTMLCanvasElement[] = [];
	#signalKey: string | null = null;
	#lastRenderMs: number | null = null;
	#activeMessage = 0;
	#renders = 0;
	#userPaused: boolean;
	#destroyed = false;
	#loop: FrameLoop;
	#life: Lifecycle;

	constructor(canvas: HTMLCanvasElement, options: DotMatrixOptions = {}) {
		if (!(canvas instanceof HTMLCanvasElement)) throw new DotMatrixError('createDotMatrix needs a canvas element');
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new DotMatrixError('Canvas 2D is not available');
		const fromObject = options.preset !== undefined && typeof options.preset !== 'string' ? parsePreset(options.preset) : null;
		const base = options.preset === undefined ? PRESETS.mint.settings : fromObject ? fromObject.settings : PRESETS[options.preset as PresetName]?.settings;
		if (!base) throw new DotMatrixError(`Unknown preset: ${String(options.preset)}`);
		const initial = options.messages ?? fromObject?.messages ?? ['DOT MATRIX'];
		this.#settings = resolveSettings(options.settings, base).settings;
		this.#glyphs = mergeGlyphs(GLYPHS, options.glyphs);
		this.#limits = resolveLimits(options.limits);
		const messages = this.#validate(initial);
		this.canvas = canvas;
		this.#ctx = ctx;
		this.#source = structuredClone(initial);
		this.#messages = messages;
		this.#userPaused = options.autoplay === false;
		this.#layout();
		this.render(SETTLED_MS, true);

		this.#loop = createFrameLoop({ name: 'dotMatrixTick', maxFps: () => this.#settings.maxFps, paint: (ms) => this.render(ms) });
		this.#life = watchLifecycle({
			target: canvas,
			pauseOffscreen: options.pauseOffscreen,
			pauseWhenHidden: options.pauseWhenHidden,
			respectReducedMotion: options.respectReducedMotion,
			onChange: () => {
				if (this.#life.reducedMotion) this.#settle();
				this.#sync();
			},
		});
		if (this.#life.reducedMotion) this.#settle();
		this.#sync();
	}

	// ------------------------------------------------------------ public API

	/** Show new messages: scrambles from what is on screen to the first, then cycles them. */
	load(messages: DotMessage[]): void {
		if (this.#destroyed) return;
		const next = this.#validate(messages);
		const onScreen = this.#lastRenderMs === null ? (this.#frames[0]?.chars ?? []) : this.charactersAt(this.#lastRenderMs, this.#lastStill);
		const shownLines = Array.from({ length: this.#rows }, (_, r) => onScreen.slice(r * this.#slots, (r + 1) * this.#slots).join('').trim()).filter(Boolean);
		const now = this.#now();
		this.#source = structuredClone(messages);
		this.#messages = next;
		this.#layout();
		this.#intro = this.#place(shownLines.map((l) => l.slice(0, this.#slots)).slice(0, this.#rows));
		this.#origin = now - this.#settings.holdMs;
		if (this.#life.reducedMotion) this.#settle();
		else if (!this.#loop.running) this.render(now);
		this.#sync();
	}

	/** Merge settings. Returns warnings for clamped values. Throws DotMatrixError and changes nothing on invalid input. */
	update(settings: Partial<DotMatrixSettings>): string[] {
		if (this.#destroyed) return [];
		const { settings: next, warnings } = resolveSettings(settings, this.#settings);
		this.#settings = next;
		this.#relayoutKeepingTime();
		return warnings;
	}

	/** Apply a preset (a built-in name or preset object). Messages are applied when present. Returns warnings. */
	loadPreset(preset: PresetName | DotMatrixPreset | unknown): string[] {
		if (this.#destroyed) return [];
		const parsed = typeof preset === 'string' ? (PRESETS[preset as PresetName] ? parsePreset(PRESETS[preset as PresetName]) : null) : parsePreset(preset);
		if (!parsed) throw new DotMatrixError(`Unknown preset: ${String(preset)}`);
		if (parsed.messages) this.#validate(parsed.messages);
		this.#settings = parsed.settings;
		if (parsed.messages) this.load(parsed.messages);
		else this.#relayoutKeepingTime();
		return parsed.warnings;
	}

	/** The current settings and messages as a versioned preset. */
	toPreset(): DotMatrixPreset {
		return { kind: PRESET_KIND, version: PRESET_VERSION, settings: this.getSettings(), messages: this.getMessages() };
	}

	getSettings(): DotMatrixSettings {
		return { ...this.#settings };
	}

	getMessages(): DotMessage[] {
		return structuredClone(this.#source);
	}

	play(): void {
		if (this.#destroyed) return;
		this.#userPaused = false;
		this.#sync();
	}

	pause(): void {
		if (this.#destroyed) return;
		this.#userPaused = true;
		this.#sync();
	}

	/** Restart from the entrance and play. */
	replay(): void {
		if (this.#destroyed) return;
		this.#loop.elapsed = 0;
		this.#intro = null;
		this.#origin = 0;
		// A restart leaves no afterglow from what was shown before it.
		this.#history = [];
		this.#mask = null;
		this.#signalKey = null;
		this.#lastRenderMs = null;
		this.#userPaused = false;
		if (this.#life.reducedMotion) this.render(SETTLED_MS, true);
		this.#sync();
	}

	/** Stop, release listeners, observers and cached surfaces. Later calls do nothing. */
	destroy(): void {
		if (this.#destroyed) return;
		this.#destroyed = true;
		this.#loop.stop();
		this.#life.dispose();
		this.#history = [];
		this.#historyPool = [];
		this.#sprites = [];
		this.#ghostSprites = [];
		this.#layers = [];
	}

	get paused(): boolean {
		return this.#userPaused;
	}
	get destroyed(): boolean {
		return this.#destroyed;
	}
	/** True while frames are being scheduled. */
	get running(): boolean {
		return this.#loop.running;
	}
	/** Animation time in ms; excludes time spent paused, hidden or offscreen. */
	get elapsed(): number {
		return this.#loop.elapsed;
	}
	set elapsed(ms: number) {
		if (this.#destroyed || !Number.isFinite(ms)) return;
		this.#loop.elapsed = Math.max(0, ms);
	}
	/** Index of the message currently held or being left. */
	get activeMessage(): number {
		return this.#activeMessage;
	}
	/** Drawing-buffer size the display set on the canvas. */
	get size(): { width: number; height: number } {
		return { width: this.canvas.width, height: this.canvas.height };
	}

	/** Diagnostic snapshot (read-only views of internal state). */
	inspect(): DotMatrixState {
		return {
			slots: this.#slots,
			rows: this.#rows,
			grid: this.#grid,
			mask: this.#mask,
			history: this.#history,
			messages: this.#messages,
			renders: this.#renders,
		};
	}

	/** Characters (row-major, slots x rows) shown at `ms`. */
	charactersAt(ms: number, still = false): string[] {
		if (this.#destroyed) return [];
		const state = this.#phase(ms, still);
		if (!state.changing) return state.from;
		const { from, to, progress: p } = state;
		return to.map((target, i) => {
			if (from[i] === target) return target;
			const position = i / Math.max(1, to.length - 1);
			const start = 0.02 + position * 0.18;
			const finish = 0.52 + position * 0.4;
			if (p < start) return from[i];
			if (p >= finish) return target;
			const step = Math.floor(((p - start) * this.#settings.transitionMs) / this.#settings.scrambleMs);
			return SCRAMBLE_ALPHABET[(Math.floor(hash(i + state.seed * 71) * SCRAMBLE_ALPHABET.length) + step * 7) % SCRAMBLE_ALPHABET.length];
		});
	}

	/** The on/off mask for a row-major character array. */
	maskFor(chars: string[]): Uint8Array {
		const mask = new Uint8Array(this.#grid.length);
		chars.forEach((ch, cell) => {
			const bits = (this.#glyphs[ch] ?? this.#glyphs[' '] ?? '00000/00000/00000/00000/00000/00000/00000').replaceAll('/', '');
			for (let i = 0; i < 35; i++) mask[cell * 35 + i] = bits[i] === '1' ? 1 : 0;
		});
		return mask;
	}

	/** Draw the frame at `ms`. `still` draws the settled first message with no motion or history. */
	render(ms: number, still = false): void {
		if (this.#destroyed) return;
		this.#renders++;
		this.#lastStill = still;
		const ctx = this.#ctx;
		const { width: w, height: h } = this.canvas;
		const o = this.#settings;
		const t = ms / 1000;
		const chars = this.charactersAt(ms, still);
		this.#updateSignal(chars, ms, still);
		ctx.clearRect(0, 0, w, h);
		ctx.globalCompositeOperation = 'screen';
		this.#activeMessage = this.#phase(ms, still).index;
		// Afterglow is optical persistence at OFF dot addresses, never moved glyph geometry.
		this.#history.forEach((entry) =>
			entry.layers.forEach((layer, c) => {
				const age = ms - entry.time;
				ctx.globalAlpha = o.trail * Math.exp(-age / [85, 120, 170][c]!) * (1 - smooth((age - 300) / 120));
				ctx.drawImage(layer, 0, 0);
			})
		);
		const entrance = still ? 1 : 0.55 + 0.45 * smooth(ms / 750);
		const exposure = still ? 1 : 1 + 0.025 * Math.sin(t * 0.71) + 0.014 * Math.sin(t * 1.13);
		this.#layers.forEach((layer, i) => {
			const shimmer = still ? 1 : 1 - o.flicker * (0.5 + 0.5 * Math.sin(t * (0.7 + i * 0.07) + i * 2.3));
			ctx.globalAlpha = clamp(o.brightness * exposure * shimmer * entrance);
			ctx.drawImage(layer, 0, 0);
		});
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = 'source-over';
	}

	// -------------------------------------------------------------- internals

	#lastStill = false;

	#validate(messages: unknown): string[][] {
		const lim = this.#limits;
		if (!Array.isArray(messages) || messages.length < 1 || messages.length > lim.messages) throw new DotMatrixError(`Use between 1 and ${lim.messages} messages`);
		return messages.map((m, mi) => {
			const lines = typeof m === 'string' ? [m] : m;
			if (!Array.isArray(lines) || lines.length < 1 || lines.length > lim.lines) throw new DotMatrixError(`Message ${mi + 1}: use between 1 and ${lim.lines} lines`);
			return lines.map((raw) => {
				if (typeof raw !== 'string') throw new DotMatrixError(`Message ${mi + 1}: lines must be strings`);
				const chars = [...raw].map((c) => {
					if (this.#glyphs[c]) return c;
					const up = c.toUpperCase();
					if ([...up].length === 1 && this.#glyphs[up]) return up;
					throw new DotMatrixError(`Unsupported character "${c}" in "${raw}"`);
				});
				if (chars.length < 1 || chars.length > lim.chars) throw new DotMatrixError(`Message ${mi + 1}: each line needs 1 to ${lim.chars} characters`);
				return chars.join('');
			});
		});
	}

	/** Centre lines in whole slots on the current grid. */
	#place(lines: string[]): string[] {
		const chars: string[] = Array(this.#slots * this.#rows).fill(' ');
		lines.forEach((line, row) => {
			const glyphs = [...line];
			const offset = Math.floor((this.#slots - glyphs.length) / 2);
			glyphs.forEach((ch, i) => (chars[row * this.#slots + offset + i] = ch));
		});
		return chars;
	}

	#layout() {
		const o = this.#settings;
		const lines = this.#messages;
		this.#slots = Math.max(...lines.flat().map((l) => [...l].length));
		this.#rows = Math.max(...lines.map((l) => l.length));
		const columns = this.#slots * 6 - 1;
		this.canvas.width = columns * 10 + 32;
		this.canvas.height = this.#rows === 1 ? 102 : this.#rows * 110 - 20;
		const w = this.canvas.width;
		const h = this.canvas.height;
		// Bake each optical dot once; playback only composites bounded cached layers.
		this.#sprites = Array.from({ length: 8 }, (_, i) => {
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
		// Every character occupies a fixed six-column cell, centred only in whole cells.
		this.#grid = [];
		const top = this.#rows === 1 ? 21 : 15;
		for (let row = 0; row < this.#rows; row++)
			for (let slot = 0; slot < this.#slots; slot++)
				for (let y = 0; y < 7; y++)
					for (let x = 0; x < 5; x++) {
						const px = 21 + (slot * 6 + x) * 10;
						const py = top + (row * 11 + y) * 10;
						const seed = px * 13 + py * 37;
						this.#grid.push({ x: px, y: py, index: this.#grid.length, bin: Math.floor(hash(seed) * 8), gain: 1 - o.pixelVariation * hash(seed + 8) });
					}
		this.#frames = lines.map((message) => ({ chars: this.#place(message) }));
		// Tinted sprites are baked once. Afterimages never receive spatial offsets.
		this.#ghostSprites = ['#e87e83', '#87dac1', '#739ce5'].map((color) =>
			this.#sprites.map((sprite) => {
				const c = surface(36, 36);
				const ctx = c.getContext('2d')!;
				ctx.drawImage(sprite, 0, 0);
				ctx.globalCompositeOperation = 'source-in';
				ctx.fillStyle = color;
				ctx.fillRect(0, 0, 36, 36);
				return c;
			})
		);
		this.#mask = null;
		this.#signalKey = null;
		this.#history = [];
		this.#lastRenderMs = null;
		this.#layers = Array.from({ length: 8 }, () => surface(w, h));
		// Pool five history sets; scratch states are overwritten, never accumulated.
		this.#historyPool = Array.from({ length: 5 }, () => ({ mask: new Uint8Array(this.#grid.length), time: 0, layers: Array.from({ length: 3 }, () => surface(w, h)) }));
	}

	/** Re-bake for new settings, keep time and content, and repaint when not playing. */
	#relayoutKeepingTime() {
		const now = this.#now();
		this.#layout();
		if (this.#life.reducedMotion) this.#settle();
		else if (!this.#loop.running) this.render(now, this.#lastStill);
		this.#sync();
	}

	/** The time currently on screen: the last frame drawn, or the clock before any frame. */
	#now(): number {
		return this.#lastRenderMs ?? this.elapsed;
	}

	#settle() {
		this.#loop.elapsed = Math.max(SETTLED_MS, this.#loop.elapsed);
		this.render(this.#loop.elapsed, true);
	}

	#phase(ms: number, still: boolean): Phase {
		const frames = this.#frames;
		const first = frames[0]!.chars;
		if (still) return { from: first, to: first, seed: 0, index: 0, progress: 0, changing: false };
		const { holdMs, transitionMs } = this.#settings;
		const span = holdMs + transitionMs;
		let local = Math.max(0, ms - this.#origin);
		if (this.#intro) {
			if (local < holdMs) return { from: this.#intro, to: this.#intro, seed: -1, index: 0, progress: 0, changing: false };
			if (local < span) return { from: this.#intro, to: first, seed: -1, index: 0, progress: clamp((local - holdMs) / transitionMs), changing: true };
			local -= span;
		}
		if (frames.length === 1) return { from: first, to: first, seed: 0, index: 0, progress: 0, changing: false };
		const index = Math.floor(local / span) % frames.length;
		const inSpan = local % span;
		const next = (index + 1) % frames.length;
		return { from: frames[index]!.chars, to: frames[next]!.chars, seed: index, index, progress: clamp((inSpan - holdMs) / transitionMs), changing: inSpan >= holdMs };
	}

	#buildHistory(entry: HistoryEntry) {
		entry.layers.forEach((layer, c) => {
			const ctx = layer.getContext('2d')!;
			ctx.clearRect(0, 0, layer.width, layer.height);
			for (let i = 0; i < entry.mask.length; i++)
				if (entry.mask[i]) {
					const d = this.#grid[i]!;
					ctx.globalAlpha = d.gain;
					ctx.drawImage(this.#ghostSprites[c]![d.bin]!, d.x - 18, d.y - 18);
				}
			ctx.globalAlpha = 1;
		});
	}

	#updateSignal(chars: string[], ms: number, still: boolean) {
		const key = chars.join('');
		if (still || (this.#lastRenderMs !== null && ms < this.#lastRenderMs)) {
			this.#history = [];
			this.#mask = null;
			this.#signalKey = null;
		}
		this.#lastRenderMs = ms;
		this.#history = this.#history.filter((entry) => ms - entry.time < 420);
		if (key === this.#signalKey) return;
		const next = this.maskFor(chars);
		// Once a dot is re-energised, discard its old afterglow.
		this.#history.forEach((entry) => {
			for (let i = 0; i < next.length; i++) if (next[i]) entry.mask[i] = 0;
			this.#buildHistory(entry);
		});
		if (this.#mask && !still && this.#settings.trail > 0) {
			let entry = this.#historyPool.find((item) => !this.#history.includes(item));
			if (!entry) entry = this.#history.shift()!;
			entry.time = ms;
			let any = false;
			for (let i = 0; i < next.length; i++) {
				entry.mask[i] = this.#mask[i] && !next[i] ? 1 : 0;
				any = any || !!entry.mask[i];
			}
			if (any) {
				this.#buildHistory(entry);
				this.#history.push(entry);
			}
		}
		this.#mask = next;
		this.#signalKey = key;
		this.#layers.forEach((layer) => layer.getContext('2d')!.clearRect(0, 0, layer.width, layer.height));
		next.forEach((on, i) => {
			if (on) {
				const d = this.#grid[i]!;
				const ctx = this.#layers[d.bin]!.getContext('2d')!;
				ctx.globalAlpha = d.gain;
				ctx.drawImage(this.#sprites[d.bin]!, d.x - 18, d.y - 18);
			}
		});
	}

	#sync() {
		if (this.#destroyed) return;
		this.#loop.stop();
		if (this.#userPaused || !this.#life.canAnimate) return;
		this.#loop.start();
	}
}

function resolveLimits(input: Partial<DotMatrixLimits> | undefined): DotMatrixLimits {
	const out = { ...DEFAULT_LIMITS };
	if (input === undefined) return out;
	if (!input || typeof input !== 'object') throw new DotMatrixError('limits must be an object');
	for (const key of Object.keys(input) as (keyof DotMatrixLimits)[]) {
		const v = input[key];
		if (v === undefined) continue;
		if (!(key in DEFAULT_LIMITS)) throw new DotMatrixError(`Unknown limit: ${String(key)}`);
		if (!Number.isInteger(v) || v < 1 || v > HARD_LIMITS[key]) throw new DotMatrixError(`limits.${key} must be an integer from 1 to ${HARD_LIMITS[key]}`);
		out[key] = v;
	}
	return out;
}

export { DEFAULT_SETTINGS };
