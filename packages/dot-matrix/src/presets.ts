/**
 * Versioned, serialisable presets.
 *
 *   { kind: 'dot-matrix', version: 1, settings: { ...twelve keys }, messages?: [...] }
 *
 * Built-in presets carry settings only. A preset exported from a display
 * also carries its messages.
 */
import { DotMatrixError } from './errors';
import { type DotMatrixSettings, type ResolvedSettings, resolveSettings } from './settings';

export const PRESET_KIND = 'dot-matrix';
export const PRESET_VERSION = 1;

/** One message: a single line, or up to the line limit of lines. */
export type DotMessage = string | string[];

export interface DotMatrixPreset {
	kind: typeof PRESET_KIND;
	version: typeof PRESET_VERSION;
	settings: DotMatrixSettings;
	messages?: DotMessage[];
}

const timing = { holdMs: 5400, transitionMs: 1500, scrambleMs: 90, trail: 0.34, maxFps: 30 } as const;

const preset = (settings: DotMatrixSettings): DotMatrixPreset => Object.freeze({ kind: PRESET_KIND, version: PRESET_VERSION, settings: Object.freeze(settings) }) as DotMatrixPreset;

export type PresetName = 'mint' | 'amber' | 'red' | 'white';

export const PRESETS: Readonly<Record<PresetName, DotMatrixPreset>> = Object.freeze({
	/** Cool green-white emitters with a mint halo. The default. */
	mint: preset({ color: '#BCEED6', glow: '#78D8BE', brightness: 0.94, flicker: 0.08, aberration: 0.8, glowStrength: 1.5, pixelVariation: 0.22, ...timing }),
	/** Warm sodium amber, as on transit signage. */
	amber: preset({ color: '#FFC870', glow: '#FF9A2E', brightness: 0.95, flicker: 0.06, aberration: 0.6, glowStrength: 1.7, pixelVariation: 0.2, ...timing }),
	/** Red LED. */
	red: preset({ color: '#FF7466', glow: '#E8392E', brightness: 0.92, flicker: 0.05, aberration: 0.5, glowStrength: 1.8, pixelVariation: 0.18, ...timing }),
	/** Cool white with a pale blue halo. */
	white: preset({ color: '#F2F6FA', glow: '#A9C4E2', brightness: 0.9, flicker: 0.07, aberration: 0.7, glowStrength: 1.3, pixelVariation: 0.2, ...timing }),
});

export const PRESET_NAMES: readonly PresetName[] = Object.freeze(['mint', 'amber', 'red', 'white']);

export const DEFAULT_SETTINGS: Readonly<DotMatrixSettings> = PRESETS.mint.settings;

export interface ParsedPreset extends ResolvedSettings {
	messages?: DotMessage[];
}

/**
 * Validate a preset object (for example, from JSON.parse). Throws a
 * DotMatrixError naming the field for a wrong kind, an unsupported version,
 * a non-object, or a wrong-typed setting. Missing settings fall back to the
 * defaults; out-of-range numbers are clamped and reported.
 */
export function parsePreset(input: unknown): ParsedPreset {
	if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DotMatrixError('Preset must be an object');
	const p = input as Record<string, unknown>;
	if (p.kind !== PRESET_KIND) throw new DotMatrixError(`Preset kind must be "${PRESET_KIND}", got ${JSON.stringify(p.kind)}`);
	if (p.version !== PRESET_VERSION) throw new DotMatrixError(`Unsupported preset version ${JSON.stringify(p.version)}; this package reads version ${PRESET_VERSION}`);
	const resolved = resolveSettings(p.settings ?? {}, DEFAULT_SETTINGS);
	if (p.messages === undefined) return resolved;
	if (!Array.isArray(p.messages)) throw new DotMatrixError('Preset messages must be an array');
	for (const m of p.messages) {
		const ok = typeof m === 'string' || (Array.isArray(m) && m.every((l) => typeof l === 'string'));
		if (!ok) throw new DotMatrixError('Preset messages must be strings or arrays of strings');
	}
	return { ...resolved, messages: structuredClone(p.messages as DotMessage[]) };
}
