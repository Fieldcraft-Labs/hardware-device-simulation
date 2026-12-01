// On-air sign: red emitters inside a casing drawn with CSS.
// The casing is ordinary markup around the canvas; the package draws only the dots.
import { createDotMatrix } from '@fieldcraft-labs/dot-matrix';

export function mount(container: HTMLElement) {
	const casing = document.createElement('div');
	casing.className = 'casing';
	const glass = document.createElement('div');
	glass.className = 'casing-glass';
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	glass.append(canvas);
	for (const corner of ['tl', 'tr', 'bl', 'br']) {
		const screw = document.createElement('span');
		screw.className = `casing-screw casing-screw-${corner}`;
		casing.append(screw);
	}
	casing.append(glass);
	container.append(casing);
	return createDotMatrix(canvas, {
		preset: 'red',
		messages: ['ON AIR', 'QUIET PLEASE'],
		settings: { holdMs: 3000, trail: 0.5 },
	});
}
