/**
 * Signal display engine: a framework-independent WebGL2 renderer that turns
 * a scene of vector-derived layers into a living display surface.
 *
 * Knows nothing about any particular artwork: scenes come from adapters.
 * Each instance owns its GL context, history, timers and listeners.
 *
 * Time: `elapsed` is animation time, advanced only while running, capped by
 * runtime.maxFps using real elapsed milliseconds. Suspension (offscreen,
 * hidden, user pause, context loss) freezes source, material and decay;
 * resuming never replays the entrance.
 */
import { BLUR_FRAG, COMPOSITE_FRAG, COPY_FRAG, DISPLAY_FRAG, VERT, compile, gaussian, radiusOf, texture } from './gl';
import { type DeepPartial, type SignalDisplayConfig, SignalDisplayError, historyIncompatible, resolveConfig } from './config';
import { REF_H, REF_W, type Scene, drawScene, poseAt } from './scene';

export interface WorkingSize {
	w: number;
	h: number;
}

export { SignalDisplayError };

interface Target {
	tex: WebGLTexture;
	fbo: WebGLFramebuffer;
	w: number;
	h: number;
}

interface GlState {
	gl: WebGL2RenderingContext;
	vao: WebGLVertexArrayObject;
	buf: WebGLBuffer;
	pDisplay: WebGLProgram;
	pCopy: WebGLProgram;
	pBlur: WebGLProgram;
	pComposite: WebGLProgram;
	uni: Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>;
	src: WebGLTexture;
	grain: WebGLTexture;
	hist: [Target, Target];
	histFloat: boolean;
	signal: Target;
	ring: Target[];
	full: { tmp: Target; l0: Target; l1: Target };
	half: { down: Target; tmp: Target; out: Target };
	quarter: { down: Target; tmp: Target; out: Target };
	displayFbo: WebGLFramebuffer;
}

export interface SignalDisplayOptions {
	config?: DeepPartial<SignalDisplayConfig>;
	/** Start the animation loop automatically when visible (default true). */
	autoplay?: boolean;
	/**
	 * Working (backing) size in reference pixels; default 960x600. Material
	 * spatial constants stay in reference-pixel units; the moving light patch
	 * scales with the size, so 960x600 output is unchanged.
	 */
	size?: WorkingSize;
}

/** Echo snapshots needed to cover the longest delay plus interpolation margin at the frame cap. */
const ringSize = (c: SignalDisplayConfig) => Math.min(64, Math.ceil((Math.max(...c.material.echoDelayMs) * c.runtime.maxFps) / 1000) + 4);

export class SignalDisplay {
	readonly canvas: HTMLCanvasElement;
	readonly W: number;
	readonly H: number;
	config: SignalDisplayConfig;
	scene: Scene | null = null;
	elapsed = 0;
	/** Diagnostics: frames scheduled and renders performed. */
	frames = 0;
	renders = 0;
	private g: GlState | null = null;
	private source: HTMLCanvasElement;
	private sctx: CanvasRenderingContext2D;
	private grainData: Float32Array;
	private histIndex = 0;
	private resetNext = true;
	private previousRender = -1;
	private sourceTick = -1;
	private ringTimes: Array<{ time: number; slot: number }> = [];
	private ringNext = 0;
	private last: { t: number; alphas: [number, number, number, number]; drift: [number, number] } = { t: 0, alphas: [1, 0, 0, 0], drift: [0, 0] };
	private raf = 0;
	private lastTime: number | null = null;
	private lastPaint = -1;
	private userPaused = false;
	private visible: boolean;
	private manual = false;
	private destroyed = false;
	private contextLost = false;
	private sceneToken = 0;
	private listeners: Array<() => void> = [];
	private observer: IntersectionObserver | null = null;
	private reduced: MediaQueryList;
	private onStateChange: ((s: { running: boolean; paused: boolean }) => void) | null = null;

	constructor(canvas: HTMLCanvasElement, opts: SignalDisplayOptions = {}) {
		this.canvas = canvas;
		this.config = resolveConfig(opts.config ?? {});
		const size = opts.size ?? { w: REF_W, h: REF_H };
		if (![size.w, size.h].every((v) => Number.isInteger(v) && v >= 64 && v <= 2048)) throw new SignalDisplayError('Working size must be integers between 64 and 2048');
		this.W = size.w;
		this.H = size.h;
		canvas.width = this.W;
		canvas.height = this.H;
		this.source = document.createElement('canvas');
		this.source.width = this.W;
		this.source.height = this.H;
		this.sctx = this.source.getContext('2d', { willReadFrequently: false })!;
		this.grainData = makeGrain(this.config.material.grain.seed, this.W * this.H);
		this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
		this.visible = !this.config.runtime.pauseOffscreen;
		this.initGl();
		if (opts.autoplay === false) this.manual = true;

		this.on(canvas, 'webglcontextlost', (e) => {
			e.preventDefault();
			this.contextLost = true;
			this.g = null;
			this.sync();
		});
		this.on(canvas, 'webglcontextrestored', () => {
			if (this.destroyed) return;
			this.contextLost = false;
			this.initGl();
			this.resetNext = true;
			this.sourceTick = -1;
			this.previousRender = -1;
			this.ringTimes = [];
			if (this.scene) this.render(this.elapsed);
			this.sync();
		});
		this.on(this.reduced, 'change', () => {
			if (this.stillMode()) this.renderStill();
			this.sync();
		});
		this.on(document, 'visibilitychange', () => this.sync());
		if (this.config.runtime.pauseOffscreen && 'IntersectionObserver' in window) {
			this.observer = new IntersectionObserver(([entry]) => {
				this.visible = entry.isIntersecting;
				this.sync();
			});
			this.observer.observe(canvas);
		}
	}

	// ---------------------------------------------------------------- public API

	/** Replace the scene. Stale loads are discarded; history is cleared. */
	async setScene(next: Scene | Promise<Scene>, opts: { replay?: boolean } = {}): Promise<boolean> {
		const token = ++this.sceneToken;
		const scene = await next;
		if (token !== this.sceneToken || this.destroyed) return false;
		this.scene = scene;
		if (opts.replay !== false) this.elapsed = 0;
		this.clearHistory();
		if (this.stillMode()) this.renderStill();
		else if (!this.isRunning()) this.render(this.elapsed);
		this.sync();
		return true;
	}

	/** Merge configuration. Clears history when the temporal model changes; keeps the pose. */
	setConfig(overrides: DeepPartial<SignalDisplayConfig>) {
		const next = resolveConfig(overrides, this.config);
		const clear = historyIncompatible(this.config, next);
		if (next.material.grain.seed !== this.config.material.grain.seed) {
			this.grainData = makeGrain(next.material.grain.seed, this.W * this.H);
			if (this.g) this.uploadGrain();
		}
		this.config = next;
		if (clear) this.clearHistory();
		if (!this.isRunning() && this.scene) {
			if (this.stillMode()) this.renderStill();
			else this.render(this.elapsed);
		}
		this.sync();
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
		this.clearHistory();
		if (this.stillMode()) this.renderStill();
		this.sync();
	}
	/** Settled, processed frame with no history (reduced motion / fallback). */
	renderStill(ms = this.config.runtime.settledMs) {
		this.elapsed = Math.max(this.elapsed, ms);
		this.clearHistory();
		this.render(this.elapsed);
	}
	/** Working resolution is fixed to the reference space; CSS scales the canvas. */
	resize() {
		if (!this.isRunning() && this.scene) this.render(this.elapsed);
	}
	onState(cb: (s: { running: boolean; paused: boolean }) => void) {
		this.onStateChange = cb;
	}
	isRunning() {
		return this.raf !== 0;
	}

	destroy() {
		if (this.destroyed) return;
		this.destroyed = true;
		cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer?.disconnect();
		this.listeners.forEach((off) => off());
		this.listeners = [];
		const g = this.g;
		if (g) {
			const { gl } = g;
			const targets = [...g.hist, g.signal, ...g.ring, g.full.tmp, g.full.l0, g.full.l1, g.half.down, g.half.tmp, g.half.out, g.quarter.down, g.quarter.tmp, g.quarter.out];
			for (const t of targets) {
				gl.deleteFramebuffer(t.fbo);
				gl.deleteTexture(t.tex);
			}
			gl.deleteTexture(g.src);
			gl.deleteTexture(g.grain);
			gl.deleteFramebuffer(g.displayFbo);
			[g.pDisplay, g.pCopy, g.pBlur, g.pComposite].forEach((p) => gl.deleteProgram(p));
			gl.deleteBuffer(g.buf);
			gl.deleteVertexArray(g.vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
		this.g = null;
	}

	// ------------------------------------------------------ diagnostics / tests

	/** Deterministic stepping: stop the loop and render at `ms` (dt from the previous step). */
	step(ms: number) {
		this.manual = true;
		this.sync();
		this.elapsed = ms;
		this.render(ms);
	}
	/** Reset to t=0 with empty history for stepped tests. */
	resetForSteps() {
		this.manual = true;
		this.sync();
		this.elapsed = 0;
		this.clearHistory();
	}
	/** Force the source to be redrawn on the next render (after mutating `scene` in place). */
	invalidateSource() {
		this.sourceTick = -1;
	}
	/** Hand control back to the runtime loop. */
	resume() {
		this.manual = false;
		this.sync();
	}
	pose(ms: number) {
		return (this.scene?.layers ?? []).map((l) => ({ name: l.name, start: l.motion?.startMs ?? 0, ...poseAt(l, ms, this.config.motion.spring) }));
	}
	/** Current output, top row first, RGBA8. Re-runs the final composite to read it. */
	readPixels(): Uint8Array {
		const g = this.g;
		if (!g) return new Uint8Array(this.W * this.H * 4);
		this.composite();
		const { gl } = g;
		const raw = new Uint8Array(this.W * this.H * 4);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
		return flipRows(raw, this.W, this.H);
	}
	/** History energy at (x, y) with y from the top, 0..1 per channel. */
	readHistory(x: number, y: number): [number, number, number] {
		const g = this.g;
		if (!g) return [0, 0, 0];
		const { gl } = g;
		const t = g.hist[this.histIndex];
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		const fy = this.H - 1 - y;
		if (g.histFloat) {
			const out = new Float32Array(4);
			gl.readPixels(x, fy, 1, 1, gl.RGBA, gl.FLOAT, out);
			return [out[0], out[1], out[2]];
		}
		const out = new Uint8Array(4);
		gl.readPixels(x, fy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
		return [out[0] / 255, out[1] / 255, out[2] / 255];
	}
	get historyFloat() {
		return !!this.g?.histFloat;
	}

	// ----------------------------------------------------------------- runtime

	private on(target: EventTarget, event: string, fn: (e: Event) => void) {
		target.addEventListener(event, fn);
		this.listeners.push(() => target.removeEventListener(event, fn));
	}
	private stillMode() {
		return this.config.runtime.reducedMotion === 'still' && this.reduced.matches;
	}
	private clearHistory() {
		this.resetNext = true;
		this.previousRender = -1;
		this.sourceTick = -1;
		this.ringTimes = [];
	}

	private sync() {
		cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.lastTime = null;
		this.lastPaint = -1;
		const run = !this.destroyed && !this.contextLost && !!this.g && !!this.scene && !this.manual && !this.userPaused && this.visible && !document.hidden && !this.stillMode();
		this.onStateChange?.({ running: run, paused: this.userPaused });
		if (!run) return;
		this.previousRender = -1; // decay resumes from one step, not the suspended gap
		const step = 1000 / this.config.runtime.maxFps;
		const tick = (now: number) => {
			if (this.destroyed || !this.g) return;
			this.frames++;
			if (this.lastTime !== null) this.elapsed += Math.max(0, now - this.lastTime);
			this.lastTime = now;
			if (this.lastPaint < 0 || now - this.lastPaint >= step - 0.2) {
				this.render(this.elapsed);
				this.lastPaint = now;
			}
			this.raf = requestAnimationFrame(signalDisplayTick);
		};
		// Named so diagnostics can attribute scheduled frames to this engine.
		const signalDisplayTick = (now: number) => tick(now);
		Object.defineProperty(signalDisplayTick, 'name', { value: 'signalDisplayTick' });
		this.raf = requestAnimationFrame(signalDisplayTick);
	}

	// ------------------------------------------------------------------ render

	private render(ms: number) {
		const g = this.g;
		if (!g || !this.scene) return;
		const { gl } = g;
		const cfg = this.config;
		const m = cfg.material;
		const step = 1000 / cfg.runtime.maxFps;
		const reset = this.resetNext;
		this.resetNext = false;
		this.renders++;

		// Epsilon: exact multiples of the step (e.g. 1000 / (1000/60)) must land on their own tick.
		const tick = Math.floor(ms / step + 1e-6);
		if (tick !== this.sourceTick || reset) {
			drawScene(this.sctx, this.scene, ms, cfg.motion.spring);
			gl.bindTexture(gl.TEXTURE_2D, g.src);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
			this.sourceTick = tick;
		}
		const dt = this.previousRender < 0 ? step : Math.max(0, ms - this.previousRender);
		this.previousRender = ms;
		const t = ms / 1000;

		// Echo ring (sequence mode): write this frame's emission into the next slot.
		const sequential = m.historyMode === 'sequence';
		if (reset) this.ringTimes = [];
		if (g.ring.length < ringSize(cfg)) this.growRing(ringSize(cfg));
		const slot = this.ringNext;
		this.ringNext = (this.ringNext + 1) % g.ring.length;
		this.ringTimes = this.ringTimes.filter((e) => e.slot !== slot);
		this.ringTimes.push({ time: ms, slot });
		const taps = m.echoDelayMs.map((d) => (sequential ? this.echoAt(ms - d, slot) : null));

		// ---- display pass (MRT)
		const read = g.hist[this.histIndex];
		const write = g.hist[1 - this.histIndex];
		gl.bindFramebuffer(gl.FRAMEBUFFER, g.displayFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, write.tex, 0);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, g.signal.tex, 0);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, g.ring[slot].tex, 0);
		gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
		gl.viewport(0, 0, this.W, this.H);
		const p = g.pDisplay;
		gl.useProgram(p);
		const u = (n: string) => this.loc(p, n);
		this.bind(0, g.src, u('uSrc'));
		this.bind(1, read.tex, u('uHist'));
		this.bind(2, g.grain, u('uGrain'));
		const names = [['uE0a', 'uE0b'], ['uE1a', 'uE1b'], ['uE2a', 'uE2b']];
		const mix: number[] = [];
		const valid: number[] = [];
		taps.forEach((tap, c) => {
			this.bind(3 + c * 2, tap ? g.ring[tap.a].tex : g.ring[slot === 0 ? 1 : 0].tex, u(names[c][0]));
			this.bind(4 + c * 2, tap ? g.ring[tap.b].tex : g.ring[slot === 0 ? 1 : 0].tex, u(names[c][1]));
			mix.push(tap ? tap.mix : 0);
			valid.push(tap ? 1 : 0);
		});
		gl.uniform3fv(u('uEchoMix'), mix);
		gl.uniform3iv(u('uEchoValid'), valid);
		gl.uniform2i(u('uSize'), this.W, this.H);
		gl.uniform1f(u('uT'), t);
		gl.uniform1f(u('uExposure'), 0.91 + 0.085 * Math.sin(t * 1.85) + 0.035 * Math.sin(t * 4.1 + 0.4));
		const kx = this.W / REF_W, ky = this.H / REF_H;
		gl.uniform2f(u('uHot'), (480 + 350 * Math.sin(t * 0.72)) * kx, (260 + 110 * Math.sin(t * 0.91)) * ky);
		gl.uniform2f(u('uRefScale'), kx, ky);
		gl.uniform1i(u('uGrainPhase'), Math.floor(ms / m.grain.updateMs) % this.W);
		gl.uniform3fv(u('uDecay'), m.decayMs.map((tau) => Math.exp(-dt / tau)));
		gl.uniform1i(u('uReset'), reset ? 1 : 0);
		gl.uniform1i(u('uMode'), sequential ? 1 : 0);
		gl.uniform3fv(u('uStrength'), m.echoStrength);
		gl.uniform1f(u('uSuppression'), m.echoCoreSuppression);
		gl.uniform1i(u('uMaterial'), m.enabled ? 1 : 0);
		gl.uniform3i(u('uChannelOffset'), ...(m.channelOffsetPx.map(Math.round) as [number, number, number]));
		gl.uniform1f(u('uWarp'), m.warpScale);
		gl.uniform1f(u('uAperture'), m.aperture.strength);
		gl.uniform1f(u('uApertureRow'), m.aperture.rowStrength);
		gl.uniform1f(u('uGrainStrength'), m.grain.strength);
		gl.uniform1f(u('uWhiteThreshold'), m.whitening.threshold);
		gl.uniform1f(u('uWhiteStrength'), m.whitening.strength);
		this.draw();
		gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
		this.histIndex = 1 - this.histIndex;

		// Bound the echo store to the longest delay plus an interpolation margin.
		const cutoff = ms - Math.max(...m.echoDelayMs) - step * 2;
		while (this.ringTimes.length > 2 && this.ringTimes[1].time < cutoff) this.ringTimes.shift();

		// ---- optics
		const o = cfg.optics;
		if (o.enabled) {
			const focus = o.focusPx[0] + (o.focusPx[1] - o.focusPx[0]) * (0.5 + 0.5 * Math.sin(t * 0.83));
			this.blur(g.signal, g.full.tmp, g.full.l0, focus);
			const layers: Target[] = [g.full.l0];
			const alphas = [o.focusOpacity];
			let halfReady = false;
			let quarterReady = false;
			o.bloom.forEach((b) => {
				const a = b.opacity + b.breathe * Math.sin(t * 1.1);
				if (b.radiusPx <= 3) {
					this.blur(g.signal, g.full.tmp, g.full.l1, b.radiusPx);
					layers.push(g.full.l1);
				} else if (b.radiusPx <= 10) {
					if (!halfReady) this.copy(g.signal, g.half.down);
					halfReady = true;
					this.blur(g.half.down, g.half.tmp, g.half.out, b.radiusPx / 2);
					layers.push(g.half.out);
				} else {
					if (!halfReady) this.copy(g.signal, g.half.down);
					halfReady = true;
					if (!quarterReady) this.copy(g.half.down, g.quarter.down);
					quarterReady = true;
					this.blur(g.quarter.down, g.quarter.tmp, g.quarter.out, b.radiusPx / 4);
					layers.push(g.quarter.out);
				}
				alphas.push(a);
			});
			while (layers.length < 4) {
				layers.push(g.full.l0);
				alphas.push(0);
			}
			this.layerTargets = layers;
			this.last = { t, alphas: alphas.slice(0, 4) as [number, number, number, number], drift: [o.driftPx[0] * Math.sin(t * 0.7), o.driftPx[1] * Math.sin(t * 0.9 + 0.5)] };
		} else {
			this.layerTargets = [g.signal, g.signal, g.signal, g.signal];
			this.last = { t, alphas: [1, 0, 0, 0], drift: [0, 0] };
		}
		this.composite();
	}

	private layerTargets: Target[] = [];

	private composite() {
		const g = this.g;
		if (!g || this.layerTargets.length < 4) return;
		const { gl } = g;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.W, this.H);
		const p = g.pComposite;
		gl.useProgram(p);
		this.layerTargets.forEach((l, i) => this.bind(i, l.tex, this.loc(p, `uL${i}`)));
		gl.uniform4fv(this.loc(p, 'uAlpha'), this.last.alphas);
		gl.uniform2f(this.loc(p, 'uSize'), this.W, this.H);
		gl.uniform2fv(this.loc(p, 'uDrift'), this.last.drift);
		const bg = this.config.palette.background;
		gl.uniform3f(this.loc(p, 'uBackground'), parseInt(bg.slice(1, 3), 16) / 255, parseInt(bg.slice(3, 5), 16) / 255, parseInt(bg.slice(5, 7), 16) / 255);
		this.draw();
	}

	private blur(src: Target, tmp: Target, out: Target, sigma: number) {
		const g = this.g!;
		const { gl } = g;
		const p = g.pBlur;
		gl.useProgram(p);
		const w = gaussian(sigma);
		const r = radiusOf(sigma);
		gl.uniform1fv(this.loc(p, 'uW'), w);
		gl.uniform1i(this.loc(p, 'uRadius'), r);
		for (const [from, to, dir] of [[src, tmp, [1 / src.w, 0]], [tmp, out, [0, 1 / tmp.h]]] as Array<[Target, Target, number[]]>) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
			gl.viewport(0, 0, to.w, to.h);
			this.bind(0, from.tex, this.loc(p, 'uTex'));
			gl.uniform2f(this.loc(p, 'uOutSize'), to.w, to.h);
			gl.uniform2fv(this.loc(p, 'uDir'), dir);
			this.draw();
		}
	}

	private copy(src: Target, out: Target) {
		const g = this.g!;
		const { gl } = g;
		gl.useProgram(g.pCopy);
		gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
		gl.viewport(0, 0, out.w, out.h);
		this.bind(0, src.tex, this.loc(g.pCopy, 'uTex'));
		gl.uniform2f(this.loc(g.pCopy, 'uOutSize'), out.w, out.h);
		this.draw();
	}

	private echoAt(time: number, writing: number): { a: number; b: number; mix: number } | null {
		const r = this.ringTimes;
		if (!r.length || time < r[0].time) return null;
		for (let i = 1; i < r.length; i++) {
			if (r[i].time >= time) {
				if (r[i].slot === writing || r[i - 1].slot === writing) return null;
				return { a: r[i - 1].slot, b: r[i].slot, mix: (time - r[i - 1].time) / (r[i].time - r[i - 1].time) };
			}
		}
		return null; // never stretch an old snapshot across a gap
	}

	// -------------------------------------------------------------------- GL

	private initGl() {
		const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'default' });
		if (!gl) throw new SignalDisplayError('WebGL2 is not available');
		const histFloat = !!gl.getExtension('EXT_color_buffer_float');
		const vao = gl.createVertexArray()!;
		gl.bindVertexArray(vao);
		const buf = gl.createBuffer()!;
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const target = (w: number, h: number, internal: number, format: number, type: number, filter: number): Target => {
			const tex = texture(gl, w, h, internal, format, type, filter);
			const fbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
			return { tex, fbo, w, h };
		};
		const rgba8 = (w: number, h: number, f: number = gl.LINEAR) => target(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, f);
		const hist = (): Target => (histFloat ? target(this.W, this.H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST) : rgba8(this.W, this.H, gl.NEAREST));
		const hw = Math.round(this.W / 2), hh = Math.round(this.H / 2), qw = Math.round(this.W / 4), qh = Math.round(this.H / 4);
		this.g = {
			gl,
			vao,
			buf,
			pDisplay: compile(gl, VERT, DISPLAY_FRAG),
			pCopy: compile(gl, VERT, COPY_FRAG),
			pBlur: compile(gl, VERT, BLUR_FRAG),
			pComposite: compile(gl, VERT, COMPOSITE_FRAG),
			uni: new Map(),
			src: texture(gl, this.W, this.H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST),
			grain: texture(gl, this.W, this.H, gl.R32F, gl.RED, gl.FLOAT, gl.NEAREST),
			hist: [hist(), hist()],
			histFloat,
			signal: rgba8(this.W, this.H),
			ring: [],
			full: { tmp: rgba8(this.W, this.H), l0: rgba8(this.W, this.H), l1: rgba8(this.W, this.H) },
			half: { down: rgba8(hw, hh), tmp: rgba8(hw, hh), out: rgba8(hw, hh) },
			quarter: { down: rgba8(qw, qh), tmp: rgba8(qw, qh), out: rgba8(qw, qh) },
			displayFbo: gl.createFramebuffer()!,
		};
		this.uploadGrain();
		this.growRing(ringSize(this.config));
		this.layerTargets = [];
		this.histIndex = 0;
	}

	/** Allocate echo snapshot targets (R8) up to n; existing snapshots are discarded. */
	private growRing(n: number) {
		const g = this.g!;
		const { gl } = g;
		while (g.ring.length < n) {
			const tex = texture(gl, this.W, this.H, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.NEAREST);
			const fbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
			g.ring.push({ tex, fbo, w: this.W, h: this.H });
		}
		this.ringTimes = [];
		this.ringNext = 0;
	}

	private uploadGrain() {
		const { gl, grain } = this.g!;
		gl.bindTexture(gl.TEXTURE_2D, grain);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RED, gl.FLOAT, this.grainData);
	}
	private loc(p: WebGLProgram, name: string) {
		const g = this.g!;
		let m = g.uni.get(p);
		if (!m) g.uni.set(p, (m = new Map()));
		if (!m.has(name)) m.set(name, g.gl.getUniformLocation(p, name));
		return m.get(name)!;
	}
	private bind(unit: number, tex: WebGLTexture, loc: WebGLUniformLocation | null) {
		const { gl } = this.g!;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		if (loc) gl.uniform1i(loc, unit);
	}
	private draw() {
		const { gl, vao } = this.g!;
		gl.bindVertexArray(vao);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}
}

/** The reference's seeded LCG grain field, values in [-0.5, 0.5). */
function makeGrain(seed: number, n: number): Float32Array {
	const out = new Float32Array(n);
	let s = seed >>> 0;
	for (let i = 0; i < out.length; i++) {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		out[i] = s / 4294967296 - 0.5;
	}
	return out;
}

function flipRows(raw: Uint8Array, w: number, h: number): Uint8Array {
	const out = new Uint8Array(raw.length);
	const row = w * 4;
	for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * row, (h - y) * row), y * row);
	return out;
}
