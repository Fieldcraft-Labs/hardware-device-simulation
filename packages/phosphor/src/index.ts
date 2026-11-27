/**
 * Signal display engine: public API.
 *
 *   const display = new SignalDisplay(canvas, { config: { preset: 'live' } });
 *   await display.setScene(datumScene());          // or any scene of layers
 *   display.pause(); display.play(); display.setConfig({ preset: 'sequence' });
 *   display.destroy();                             // on teardown
 *
 * Any supported SVG gets whole-artwork motion:
 *   const svg = await loadSvg('/brand/mark.svg');
 *   const image = await rasterize(svg, { width: 600, tint: '#FF8068' });
 *   await display.setScene({ layers: [fitImage(image)] });
 * Per-part motion needs ids: rasterize(svg, { only: ['part-a'] }) per layer.
 */
export { SignalDisplay, SignalDisplayError } from './engine';
export { CONFIG_VERSION, DEFAULT_CONFIG, PRESETS, PRESET_ORDER, resolveConfig } from './config';
export type { SignalDisplayConfig, PresetName, DeepPartial } from './config';
export { loadSvg, parseSvg, rasterize } from './svg';
export type { LoadedSvg, RasterOptions, PaintOverride } from './svg';
export { REF_W, REF_H, fitImage, poseAt, spring, drawScene } from './scene';
export type { Scene, Layer, LayerMotion, Rect } from './scene';
