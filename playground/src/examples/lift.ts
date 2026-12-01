// Lift indicator: white emitters and custom arrow glyphs.
import { createDotMatrix } from '@fieldcraft-labs/dot-matrix';

export function mount(container: HTMLElement) {
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	container.append(canvas);
	return createDotMatrix(canvas, {
		preset: 'white',
		glyphs: {
			'↑': '00100/01110/10101/00100/00100/00100/00100',
			'↓': '00100/00100/00100/00100/10101/01110/00100',
		},
		messages: ['↑ 3', '↑ 4', '↑ 5', '5 ↓'],
		settings: { holdMs: 2000, transitionMs: 900 },
	});
}
