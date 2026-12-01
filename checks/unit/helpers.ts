import { createDotMatrix, type DotMatrix, type DotMatrixOptions } from '@fieldcraft-labs/dot-matrix';

const made: DotMatrix[] = [];

/** A display on a canvas attached to the document, cleaned up by cleanup(). */
export function make(options: DotMatrixOptions = {}): DotMatrix {
	const canvas = document.createElement('canvas');
	document.body.append(canvas);
	const d = createDotMatrix(canvas, options);
	made.push(d);
	return d;
}

export function cleanup() {
	for (const d of made.splice(0)) {
		d.destroy();
		d.canvas.remove();
	}
}

export function pixels(d: DotMatrix): Uint8ClampedArray {
	return d.canvas.getContext('2d')!.getImageData(0, 0, d.canvas.width, d.canvas.height).data;
}

/** RGBA at the centre of the first lit dot (or a given dot index). */
export function litCentre(d: DotMatrix, nth = 0): [number, number, number, number] {
	const { grid, mask } = d.inspect();
	const lit = grid.filter((_, i) => mask![i]);
	const dot = lit[nth]!;
	const p = d.canvas.getContext('2d')!.getImageData(dot.x, dot.y, 1, 1).data;
	return [p[0]!, p[1]!, p[2]!, p[3]!];
}

/** Number of differing bytes between two pixel buffers (keeps failure output small). */
export function diffBytes(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
	if (a.length !== b.length) return Math.max(a.length, b.length);
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}
