/**
 * The twelve display settings, their bounds and validation.
 *
 * Numbers must be finite. Finite values outside a bound are clamped to it
 * and reported as warnings. Colours are #rrggbb.
 */
import { DotMatrixError } from './errors';

export interface DotMatrixSettings {
	/** Lit dot core colour, #rrggbb. */
	color: string;
	/** Halo colour around each dot, #rrggbb. */
	glow: string;
	/** Overall brightness, 0-1. */
	brightness: number;
	/** Slow brightness shimmer per dot group, 0-0.3. */
	flicker: number;
	/** Red/blue fringe offset in px, 0-2. */
	aberration: number;
	/** Halo strength, 0-3. */
	glowStrength: number;
	/** Per-dot brightness variation, 0-0.5. */
	pixelVariation: number;
	/** How long each message holds, ms, 2000-30000. */
	holdMs: number;
	/** How long a change between messages takes, ms, 600-3000. */
	transitionMs: number;
	/** How often a scrambling character changes glyph, ms, 60-180. */
	scrambleMs: number;
	/** Afterglow strength of newly extinguished dots, 0-0.65. */
	trail: number;
	/** Paint cap, frames per second, 1-60. */
	maxFps: number;
}

export type NumericSetting = Exclude<keyof DotMatrixSettings, 'color' | 'glow'>;

/** Bounds for every numeric setting, [min, max]. */
export const SETTING_BOUNDS: Readonly<Record<NumericSetting, readonly [number, number]>> = Object.freeze({
	brightness: [0, 1],
	flicker: [0, 0.3],
	aberration: [0, 2],
	glowStrength: [0, 3],
	pixelVariation: [0, 0.5],
	holdMs: [2000, 30000],
	transitionMs: [600, 3000],
	scrambleMs: [60, 180],
	trail: [0, 0.65],
	maxFps: [1, 60],
});

/** Setting keys, in display order. */
export const SETTING_KEYS: readonly (keyof DotMatrixSettings)[] = Object.freeze([
	'color',
	'glow',
	'brightness',
	'flicker',
	'aberration',
	'glowStrength',
	'pixelVariation',
	'holdMs',
	'transitionMs',
	'scrambleMs',
	'trail',
	'maxFps',
]);

const HEX = /^#[0-9a-f]{6}$/i;

export interface ResolvedSettings {
	settings: DotMatrixSettings;
	/** One line per clamped value. */
	warnings: string[];
}

/**
 * Merge `overrides` over `base`, validating every supplied key. Throws a
 * DotMatrixError for unknown keys, wrong types, non-finite numbers or bad
 * colours; clamps finite out-of-range numbers. Never mutates its inputs.
 */
export function resolveSettings(overrides: unknown, base: DotMatrixSettings): ResolvedSettings {
	if (overrides === undefined) return { settings: { ...base }, warnings: [] };
	if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new DotMatrixError('settings must be an object');
	const out: DotMatrixSettings = { ...base };
	const warnings: string[] = [];
	for (const [key, value] of Object.entries(overrides)) {
		if (value === undefined) continue;
		if (!(SETTING_KEYS as readonly string[]).includes(key)) throw new DotMatrixError(`Unknown setting: ${key}`);
		if (key === 'color' || key === 'glow') {
			if (typeof value !== 'string' || !HEX.test(value)) throw new DotMatrixError(`Invalid setting: ${key} must be a #rrggbb colour`);
			out[key] = value;
			continue;
		}
		const k = key as NumericSetting;
		if (typeof value !== 'number' || !Number.isFinite(value)) throw new DotMatrixError(`Invalid setting: ${k} must be a finite number`);
		const [min, max] = SETTING_BOUNDS[k];
		const clamped = Math.max(min, Math.min(max, value));
		if (clamped !== value) warnings.push(`${k} ${value} clamped to ${clamped}`);
		out[k] = clamped;
	}
	return { settings: out, warnings };
}
