// Departure board: amber emitters, with a custom ':' glyph for times.
import { createDotMatrix } from '@fieldcraft-labs/dot-matrix';

export function mount(container: HTMLElement) {
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	container.append(canvas);
	return createDotMatrix(canvas, {
		preset: 'amber',
		glyphs: { ':': '00000/01100/01100/00000/01100/01100/00000' },
		messages: [
			['09:42 HARBOUR', 'PLATFORM 4'],
			['09:51 NORTH LINE', 'ON TIME'],
			['10:05 AIRPORT', 'DELAYED 6 MIN'],
		],
		settings: { holdMs: 4200 },
	});
}
