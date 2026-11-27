/**
 * Scene description and authored motion for the signal display engine.
 *
 * A scene is a list of layers in the 960x600 reference space. Each layer is
 * a rasterised image (optionally cropped), placed around an anchor, with an
 * optional clip rectangle in layer-local space and an optional damped-spring
 * arrival. The core knows nothing about what the layers depict.
 */
import type { SpringConfig } from './config';

export const REF_W = 960;
export const REF_H = 600;

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface LayerMotion {
	startMs: number;
	/** Opacity ramps 0→1 over this many ms after start. */
	fadeMs: number;
	/** Displacement at the start, decaying with the spring (reference px). */
	dx?: number;
	dy?: number;
	/** Rotation at the start, radians. */
	rotate?: number;
	/** Scale deltas at the start: scale = 1 + delta * (1 - p). */
	scaleX?: number;
	scaleY?: number;
	/** Uniform grow: scale = max(growFloor, p). */
	growFloor?: number;
}

export interface Layer {
	image: CanvasImageSource;
	/** Crop in image pixels; whole image when omitted. */
	crop?: Rect;
	/** Anchor (translation) in reference px. */
	at: { x: number; y: number };
	/** Destination rect relative to the anchor. */
	draw: Rect;
	/** Clip in anchor-relative space, applied after translation. */
	clip?: Rect;
	motion?: LayerMotion;
	/** Free-form label for diagnostics/tests. */
	name?: string;
}

export interface Scene {
	layers: Layer[];
}

export interface Pose {
	alpha: number;
	tx: number;
	ty: number;
	rotate: number;
	sx: number;
	sy: number;
	progress: number;
}

export function spring(tSeconds: number, s: SpringConfig): number {
	if (tSeconds <= 0) return 0;
	return 1 - Math.exp(-s.decayPerSecond * tSeconds) * (Math.cos(s.frequencyRadiansPerSecond * tSeconds) + s.sineWeight * Math.sin(s.frequencyRadiansPerSecond * tSeconds));
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function poseAt(layer: Layer, ms: number, s: SpringConfig): Pose {
	const m = layer.motion;
	if (!m) return { alpha: 1, tx: layer.at.x, ty: layer.at.y, rotate: 0, sx: 1, sy: 1, progress: 1 };
	const age = (ms - m.startMs) / 1000;
	if (age <= 0) return { alpha: 0, tx: layer.at.x + (m.dx ?? 0), ty: layer.at.y + (m.dy ?? 0), rotate: m.rotate ?? 0, sx: 1, sy: 1, progress: 0 };
	const p = spring(age, s);
	const q = 1 - p;
	const grow = m.growFloor !== undefined ? Math.max(m.growFloor, p) : 1;
	return {
		alpha: clamp01(age / Math.max(0.001, m.fadeMs / 1000)),
		tx: layer.at.x + (m.dx ?? 0) * q,
		ty: layer.at.y + (m.dy ?? 0) * q,
		rotate: (m.rotate ?? 0) * q,
		sx: (1 + (m.scaleX ?? 0) * q) * grow,
		sy: (1 + (m.scaleY ?? 0) * q) * grow,
		progress: p,
	};
}

/** Draw the scene's source frame (before any display processing). */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, ms: number, s: SpringConfig) {
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
	for (const layer of scene.layers) {
		const pose = poseAt(layer, ms, s);
		if (pose.alpha <= 0) continue;
		ctx.save();
		ctx.globalAlpha = pose.alpha;
		ctx.translate(pose.tx, pose.ty);
		if (layer.clip) {
			ctx.beginPath();
			ctx.rect(layer.clip.x, layer.clip.y, layer.clip.w, layer.clip.h);
			ctx.clip();
		}
		if (pose.rotate) ctx.rotate(pose.rotate);
		if (pose.sx !== 1 || pose.sy !== 1) ctx.scale(pose.sx, pose.sy);
		const d = layer.draw;
		if (layer.crop) ctx.drawImage(layer.image, layer.crop.x, layer.crop.y, layer.crop.w, layer.crop.h, d.x, d.y, d.w, d.h);
		else ctx.drawImage(layer.image, d.x, d.y, d.w, d.h);
		ctx.restore();
	}
}

/** The time after which no layer moves (last start + settle allowance). */
export function sceneSettleMs(scene: Scene): number {
	return Math.max(0, ...scene.layers.map((l) => (l.motion ? l.motion.startMs + 2500 : 0)));
}

/**
 * Whole-artwork scene: fit an image into the reference space (contain, with a
 * margin) and give it a default spring rise. Aspect ratio is preserved.
 */
export function fitImage(image: CanvasImageSource & { width: number; height: number }, opts: { box?: Rect; margin?: number; motion?: LayerMotion | null; name?: string } = {}): Layer {
	const box = opts.box ?? { x: 0, y: 0, w: REF_W, h: REF_H };
	const margin = opts.margin ?? 0.12;
	const availW = box.w * (1 - 2 * margin);
	const availH = box.h * (1 - 2 * margin);
	const k = Math.min(availW / image.width, availH / image.height);
	const w = image.width * k;
	const h = image.height * k;
	return {
		image,
		at: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
		draw: { x: -w / 2, y: -h / 2, w, h },
		motion: opts.motion === null ? undefined : (opts.motion ?? { startMs: 100, fadeMs: 140, dy: 80, rotate: 0.04, scaleX: 0.075, scaleY: -0.25 }),
		name: opts.name,
	};
}
