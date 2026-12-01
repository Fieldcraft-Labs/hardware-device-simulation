// FR-007: AC-010, AC-011 (V-008).
import { DotMatrixError } from '@fieldcraft-labs/dot-matrix';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, diffBytes, make, pixels } from './helpers';

afterEach(cleanup);

describe('AC-010: lowercase and caller-supplied glyphs', () => {
	it("'hello' shows the same mask as 'HELLO'", () => {
		const upper = make({ messages: ['HELLO'], autoplay: false });
		const lower = make({ messages: ['hello'], autoplay: false });
		upper.render(2000);
		lower.render(2000);
		expect(Array.from(lower.inspect().mask!)).toEqual(Array.from(upper.inspect().mask!));
		expect(lower.charactersAt(2000).join('').trim()).toBe('HELLO');
	});

	it("load(['hello']) on a HELLO display holds the same mask", () => {
		const d = make({ messages: ['HELLO'], autoplay: false });
		d.render(2000);
		const before = Array.from(d.inspect().mask!);
		d.load(['hello']);
		d.render(d.elapsed + 3000);
		expect(Array.from(d.inspect().mask!)).toEqual(before);
	});

	it('a supplied glyph displays its bitmap', () => {
		const arrow = '00000/00100/00010/11111/00010/00100/00000';
		const d = make({ messages: ['A→B'], glyphs: { '→': arrow }, autoplay: false });
		d.render(2000);
		const { mask, slots } = d.inspect();
		const cell = d.charactersAt(2000).indexOf('→');
		expect(slots).toBe(3);
		const bits = Array.from(mask!.slice(cell * 35, cell * 35 + 35)).join('');
		expect(bits).toBe(arrow.replaceAll('/', ''));
	});
});

describe('AC-011: invalid content is rejected and nothing changes', () => {
	const bad: Array<[string, (d: ReturnType<typeof make>) => void, RegExp]> = [
		['unsupported character', (d) => d.load(['PRICE €5']), /"€"/],
		['five lines', (d) => d.load([['A', 'B', 'C', 'D', 'E']]), /lines/],
		['a 65-character line', (d) => d.load(['X'.repeat(65)]), /characters/],
		['seventeen messages', (d) => d.load(Array.from({ length: 17 }, () => 'A')), /messages/],
		['a non-finite setting', (d) => d.update({ brightness: Number.NaN }), /brightness/],
	];

	for (const [name, call, message] of bad) {
		it(`${name}: throws DotMatrixError, leaves characters and pixels unchanged`, () => {
			const d = make({ messages: ['HELLO'], autoplay: false });
			d.render(2000);
			const chars = d.charactersAt(2000);
			const before = pixels(d).slice();
			const settings = d.getSettings();
			let caught: unknown;
			try {
				call(d);
			} catch (error) {
				caught = error;
			}
			expect(caught).toBeInstanceOf(DotMatrixError);
			expect((caught as Error).message).toMatch(message);
			expect(d.charactersAt(2000)).toEqual(chars);
			expect(d.getSettings()).toEqual(settings);
			expect(d.getMessages()).toEqual(['HELLO']);
			expect(diffBytes(pixels(d), before)).toBe(0);
		});

		it(`${name}: a running display keeps running`, () => {
			const d = make({ messages: ['HELLO'], pauseOffscreen: false, respectReducedMotion: false });
			expect(d.running).toBe(true);
			expect(() => call(d)).toThrow(DotMatrixError);
			expect(d.running).toBe(true);
			expect(d.paused).toBe(false);
		});
	}
});
