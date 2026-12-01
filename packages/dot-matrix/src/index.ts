/**
 * @fieldcraft-labs/dot-matrix: a hardware-style dot-matrix character
 * display for the browser.
 *
 *   const display = createDotMatrix(canvas, { messages: ['HELLO', ['TWO', 'LINES']], preset: 'amber' });
 *   display.load(['NEW TEXT']);
 *   display.update({ trail: 0.5 });
 *   display.pause(); display.play();
 *   display.destroy();
 */
export { createDotMatrix, DotMatrix, SETTLED_MS } from './display';
export type { DotMatrixOptions, DotMatrixLimits, DotMatrixState, Dot } from './display';
export { DotMatrixError } from './errors';
export { GLYPHS } from './glyphs';
export type { Glyph } from './glyphs';
export { SETTING_BOUNDS, SETTING_KEYS, resolveSettings } from './settings';
export type { DotMatrixSettings, NumericSetting, ResolvedSettings } from './settings';
export { DEFAULT_SETTINGS, PRESETS, PRESET_NAMES, PRESET_KIND, PRESET_VERSION, parsePreset } from './presets';
export type { DotMatrixPreset, DotMessage, PresetName, ParsedPreset } from './presets';
