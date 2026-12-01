/** Examples page: each example renders live, with its source shown as copyable code. */
import type { DotMatrix } from '@fieldcraft-labs/dot-matrix';
import * as departures from './examples/departures';
import departuresSource from './examples/departures.ts?raw';
import * as lift from './examples/lift';
import liftSource from './examples/lift.ts?raw';
import * as onAir from './examples/on-air';
import onAirSource from './examples/on-air.ts?raw';

const EXAMPLES = [
	{ id: 'departures', title: 'Departure board', note: 'Amber preset, two-line messages and a custom colon glyph.', module: departures, source: departuresSource },
	{ id: 'on-air', title: 'On-air sign', note: 'Red preset inside a casing drawn with CSS. The casing is ordinary markup around the canvas.', module: onAir, source: onAirSource },
	{ id: 'lift', title: 'Lift indicator', note: 'White preset with custom arrow glyphs and quick transitions.', module: lift, source: liftSource },
];

const list = document.getElementById('example-list')!;
const root = document.getElementById('examples')!;
const displays: Record<string, DotMatrix> = {};

for (const ex of EXAMPLES) {
	const li = document.createElement('li');
	const a = document.createElement('a');
	a.href = `#${ex.id}`;
	a.textContent = ex.title;
	li.append(a);
	list.append(li);

	const section = document.createElement('section');
	section.className = 'example';
	section.id = ex.id;
	section.setAttribute('aria-labelledby', `${ex.id}-title`);
	section.dataset.example = ex.id;
	const h2 = document.createElement('h2');
	h2.id = `${ex.id}-title`;
	h2.textContent = ex.title;
	const p = document.createElement('p');
	p.textContent = ex.note;
	const stage = document.createElement('div');
	stage.className = 'example-stage';
	const details = document.createElement('details');
	const summary = document.createElement('summary');
	summary.textContent = 'Source';
	const pre = document.createElement('pre');
	const code = document.createElement('code');
	code.className = 'example-source';
	code.textContent = ex.source;
	pre.append(code);
	const copy = document.createElement('button');
	copy.type = 'button';
	copy.textContent = 'Copy code';
	copy.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(ex.source);
			copy.textContent = 'Copied';
		} catch {
			copy.textContent = 'Select the code to copy';
		}
	});
	details.append(summary, copy, pre);
	section.append(h2, p, stage, details);
	root.append(section);
	displays[ex.id] = ex.module.mount(stage);
}

(window as unknown as { examples: unknown }).examples = { displays };
