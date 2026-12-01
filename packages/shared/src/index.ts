/**
 * Small utilities shared by the display packages: frame timing, visibility
 * and reduced motion. No rendering code lives here; each engine renders in
 * its own way.
 */
export { createFrameLoop } from './frame-loop';
export type { FrameLoop, FrameLoopOptions } from './frame-loop';
export { watchLifecycle } from './lifecycle';
export type { Lifecycle, LifecycleOptions } from './lifecycle';

/** Clamp to [0, 1]. */
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Smoothstep over [0, 1]. */
export const smooth01 = (v: number) => {
	v = clamp01(v);
	return v * v * (3 - 2 * v);
};
