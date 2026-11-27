/**
 * Versioned, serialisable configuration for the signal display engine.
 *
 * Values default to the approved handoff reference (capture/capture.js and
 * capture/presets.js). Spatial values are in the 960x600 reference space.
 * No executable strings; every number is finite and bounded on merge.
 */

export const CONFIG_VERSION = 1;

export type HistoryMode = 'decay' | 'sequence';
export type PresetName = 'uniform' | 'soft' | 'live' | 'long' | 'sequence';

export interface SpringConfig {
	decayPerSecond: number;
	frequencyRadiansPerSecond: number;
	sineWeight: number;
}

export interface MaterialConfig {
	enabled: boolean; // false = raw history straight to output (diagnostics/tests)
	historyMode: HistoryMode;
	decayMs: [number, number, number];
	echoDelayMs: [number, number, number];
	echoStrength: [number, number, number];
	echoCoreSuppression: number;
	channelOffsetPx: [number, number, number];
	warpScale: number; // multiplies the reference row/vertical displacement
	aperture: { strength: number; rowStrength: number };
	grain: { strength: number; updateMs: number; seed: number };
	whitening: { threshold: number; strength: number };
}

export interface BloomLayer {
	radiusPx: number;
	opacity: number;
	breathe: number; // amplitude of opacity breathing (sin t*1.1)
}

export interface OpticsConfig {
	enabled: boolean;
	focusPx: [number, number];
	focusOpacity: number;
	bloom: BloomLayer[];
	driftPx: [number, number];
}

export interface RuntimeConfig {
	maxFps: number;
	reducedMotion: 'still' | 'animate';
	pauseOffscreen: boolean;
	settledMs: number;
}

export interface SignalDisplayConfig {
	version: number;
	preset: PresetName | 'custom';
	palette: { background: string };
	motion: { spring: SpringConfig };
	material: MaterialConfig;
	optics: OpticsConfig;
	runtime: RuntimeConfig;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends Array<unknown> ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** Art-directed decay constants (ms to 1/e); not measured phosphors. From presets.js. */
export const PRESETS: Readonly<Record<PresetName, { label: string; material: DeepPartial<MaterialConfig> }>> = Object.freeze({
	uniform: { label: 'Original echo', material: { historyMode: 'decay', decayMs: [132, 132, 132] } },
	soft: { label: 'Soft RGB trace', material: { historyMode: 'decay', decayMs: [165, 132, 205] } },
	live: { label: 'Living RGB trace', material: { historyMode: 'decay', decayMs: [205, 125, 285] } },
	long: { label: 'Long RGB trace', material: { historyMode: 'decay', decayMs: [285, 110, 380] } },
	sequence: {
		label: 'RGB colour echoes',
		material: { historyMode: 'sequence', decayMs: [132, 132, 132], echoDelayMs: [70, 140, 230], echoStrength: [0.85, 0.72, 0.6], echoCoreSuppression: 0.94 },
	},
});
export const PRESET_ORDER: PresetName[] = ['uniform', 'soft', 'live', 'long', 'sequence'];

export const DEFAULT_CONFIG: Readonly<SignalDisplayConfig> = Object.freeze({
	version: CONFIG_VERSION,
	preset: 'live',
	palette: { background: '#070B08' },
	motion: { spring: { decayPerSecond: 5.2, frequencyRadiansPerSecond: 12, sineWeight: 0.28 } },
	material: {
		enabled: true,
		historyMode: 'decay',
		decayMs: [205, 125, 285],
		echoDelayMs: [70, 140, 230],
		echoStrength: [0.85, 0.72, 0.6],
		echoCoreSuppression: 0.94,
		channelOffsetPx: [1, 0, -1],
		warpScale: 1,
		aperture: { strength: 0.18, rowStrength: 0.065 },
		grain: { strength: 0.058, updateMs: 83, seed: 441 },
		whitening: { threshold: 0.67, strength: 0.36 },
	},
	optics: {
		enabled: true,
		focusPx: [0.35, 0.65],
		focusOpacity: 0.92,
		bloom: [
			{ radiusPx: 1.8, opacity: 0.34, breathe: 0.055 },
			{ radiusPx: 7, opacity: 0.16, breathe: 0 },
			{ radiusPx: 18, opacity: 0.065, breathe: 0 },
		],
		driftPx: [0.75, 0.55],
	},
	runtime: { maxFps: 24, reducedMotion: 'still', pauseOffscreen: true, settledMs: 6000 },
} as SignalDisplayConfig);

export class SignalDisplayError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SignalDisplayError';
	}
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function merge<T>(base: T, over: unknown): T {
	if (!isObj(over)) return structuredClone(base);
	const out = structuredClone(base) as Record<string, unknown>;
	for (const [k, v] of Object.entries(over)) {
		if (v === undefined) continue;
		const b = (base as Record<string, unknown>)[k];
		out[k] = isObj(b) && isObj(v) ? merge(b, v) : structuredClone(v);
	}
	return out as T;
}

const num = (path: string, v: unknown, min: number, max: number): number => {
	if (typeof v !== 'number' || !Number.isFinite(v)) throw new SignalDisplayError(`Invalid config: ${path} must be a finite number`);
	return Math.max(min, Math.min(max, v));
};
const triple = (path: string, v: unknown, min: number, max: number): [number, number, number] => {
	if (!Array.isArray(v) || v.length !== 3) throw new SignalDisplayError(`Invalid config: ${path} must be three numbers`);
	return v.map((x, i) => num(`${path}[${i}]`, x, min, max)) as [number, number, number];
};

/**
 * Build a validated config: defaults ← preset ← overrides. Never mutates its
 * inputs or the shared defaults. Rejects non-positive decay constants.
 */
export function resolveConfig(overrides: DeepPartial<SignalDisplayConfig> = {}, base: SignalDisplayConfig = DEFAULT_CONFIG): SignalDisplayConfig {
	if (overrides.version !== undefined && overrides.version !== CONFIG_VERSION) throw new SignalDisplayError(`Unsupported config version ${overrides.version}`);
	const presetName = (overrides.preset ?? base.preset) as SignalDisplayConfig['preset'];
	let c = base;
	if (presetName !== 'custom') {
		const preset = PRESETS[presetName as PresetName];
		if (!preset) throw new SignalDisplayError(`Unknown preset ${String(presetName)}`);
		c = merge(c, { preset: presetName, material: preset.material });
	}
	c = merge(c, overrides);
	const m = c.material;
	if (!Array.isArray(m.decayMs) || m.decayMs.some((t) => typeof t !== 'number' || !(t > 0))) throw new SignalDisplayError('Invalid config: material.decayMs must be positive');
	m.decayMs = triple('material.decayMs', m.decayMs, 1, 10000);
	m.echoDelayMs = triple('material.echoDelayMs', m.echoDelayMs, 1, 2000);
	m.echoStrength = triple('material.echoStrength', m.echoStrength, 0, 1);
	m.echoCoreSuppression = num('material.echoCoreSuppression', m.echoCoreSuppression, 0, 1);
	m.channelOffsetPx = triple('material.channelOffsetPx', m.channelOffsetPx, -4, 4);
	m.warpScale = num('material.warpScale', m.warpScale, 0, 4);
	m.aperture.strength = num('material.aperture.strength', m.aperture.strength, 0, 1);
	m.aperture.rowStrength = num('material.aperture.rowStrength', m.aperture.rowStrength, 0, 1);
	m.grain.strength = num('material.grain.strength', m.grain.strength, 0, 0.5);
	m.grain.updateMs = num('material.grain.updateMs', m.grain.updateMs, 16, 2000);
	m.grain.seed = Math.round(num('material.grain.seed', m.grain.seed, 0, 2 ** 32 - 1));
	m.whitening.threshold = num('material.whitening.threshold', m.whitening.threshold, 0, 0.99);
	m.whitening.strength = num('material.whitening.strength', m.whitening.strength, 0, 1);
	if (m.historyMode !== 'decay' && m.historyMode !== 'sequence') throw new SignalDisplayError('Invalid config: material.historyMode');
	const o = c.optics;
	o.focusPx = [num('optics.focusPx[0]', o.focusPx[0], 0, 4), num('optics.focusPx[1]', o.focusPx[1], 0, 4)];
	o.focusOpacity = num('optics.focusOpacity', o.focusOpacity, 0, 1);
	if (!Array.isArray(o.bloom) || o.bloom.length > 3) throw new SignalDisplayError('Invalid config: optics.bloom must be up to three layers');
	o.bloom = o.bloom.map((b, i) => ({ radiusPx: num(`optics.bloom[${i}].radiusPx`, b.radiusPx, 0, 32), opacity: num(`optics.bloom[${i}].opacity`, b.opacity, 0, 1), breathe: num(`optics.bloom[${i}].breathe`, b.breathe ?? 0, 0, 0.5) }));
	o.driftPx = [num('optics.driftPx[0]', o.driftPx[0], 0, 8), num('optics.driftPx[1]', o.driftPx[1], 0, 8)];
	const s = c.motion.spring;
	s.decayPerSecond = num('motion.spring.decayPerSecond', s.decayPerSecond, 0.1, 50);
	s.frequencyRadiansPerSecond = num('motion.spring.frequencyRadiansPerSecond', s.frequencyRadiansPerSecond, 0, 100);
	s.sineWeight = num('motion.spring.sineWeight', s.sineWeight, -5, 5);
	const r = c.runtime;
	r.maxFps = num('runtime.maxFps', r.maxFps, 1, 60);
	r.settledMs = num('runtime.settledMs', r.settledMs, 0, 600000);
	if (!/^#[0-9a-f]{6}$/i.test(c.palette.background)) throw new SignalDisplayError('Invalid config: palette.background must be #rrggbb');
	return c;
}

/** True when switching from a to b invalidates temporal history. */
export function historyIncompatible(a: SignalDisplayConfig, b: SignalDisplayConfig): boolean {
	return a.preset !== b.preset || a.material.historyMode !== b.material.historyMode || JSON.stringify(a.material) !== JSON.stringify(b.material);
}
