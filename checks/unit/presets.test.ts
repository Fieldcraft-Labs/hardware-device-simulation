// FR-008: AC-012, AC-013, AC-014 (V-009).
import { DotMatrixError, PRESETS, PRESET_NAMES, SETTING_KEYS } from '@fieldcraft-labs/dot-matrix';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, diffBytes, litCentre, make, pixels } from './helpers';

afterEach(cleanup);

describe('AC-012: export and reload give the same settings and frames', () => {
	it('round-trips through JSON', () => {
		const a = make({ messages: ['ROUND', ['TRIP', 'TEST']], preset: 'amber', autoplay: false });
		a.update({ trail: 0.5, flicker: 0.12, color: '#FFAA00', holdMs: 3000 });
		const json = JSON.stringify(a.toPreset());
		const parsed = JSON.parse(json);
		expect(parsed.kind).toBe('dot-matrix');
		expect(parsed.version).toBe(1);
		expect(Object.keys(parsed.settings).sort()).toEqual([...SETTING_KEYS].sort());
		expect(parsed.messages).toEqual(['ROUND', ['TRIP', 'TEST']]);

		const b = make({ messages: ['OTHER'], autoplay: false });
		b.loadPreset(parsed);
		expect(b.getSettings()).toEqual(a.getSettings());
		expect(b.getMessages()).toEqual(a.getMessages());
		// Same timeline on both: start each from a fresh replay of the same content.
		for (const d of [a, b]) {
			d.replay();
			d.pause();
		}
		for (const ms of [0, 2000, 6000]) {
			a.render(ms);
			b.render(ms);
			expect(diffBytes(pixels(b), pixels(a)), `frame ${ms}ms`).toBe(0);
		}
	});
});

describe('AC-013: wrong presets are rejected; out-of-range values are clamped', () => {
	const cases: Array<[string, unknown, RegExp]> = [
		['kind phosphor', { ...PRESETS.mint, kind: 'phosphor' }, /kind/],
		['version 2', { ...PRESETS.mint, version: 2 }, /version/],
		['a non-object', 42, /Preset must be an object/],
		['a wrong-typed setting', { ...PRESETS.mint, settings: { ...PRESETS.mint.settings, brightness: '0.5' } }, /brightness/],
	];
	for (const [name, input, message] of cases) {
		it(`${name}: throws naming the field, changes nothing`, () => {
			const d = make({ messages: ['KEEP'], preset: 'red', autoplay: false });
			const settings = d.getSettings();
			const messages = d.getMessages();
			let caught: unknown;
			try {
				d.loadPreset(input);
			} catch (error) {
				caught = error;
			}
			expect(caught).toBeInstanceOf(DotMatrixError);
			expect((caught as Error).message).toMatch(message);
			expect(d.getSettings()).toEqual(settings);
			expect(d.getMessages()).toEqual(messages);
		});
	}

	it('clamps an out-of-range value and reports it', () => {
		const d = make({ autoplay: false });
		const warnings = d.loadPreset({ ...PRESETS.mint, settings: { ...PRESETS.mint.settings, trail: 2, maxFps: 0 } });
		expect(d.getSettings().trail).toBe(0.65);
		expect(d.getSettings().maxFps).toBe(1);
		expect(warnings.join(' ')).toMatch(/trail/);
		expect(warnings.join(' ')).toMatch(/maxFps/);
	});
});

describe('AC-014: built-in presets', () => {
	it('each gives a visibly different core colour', () => {
		const colours = PRESET_NAMES.map((preset) => {
			const d = make({ messages: ['H'], preset, autoplay: false });
			d.render(2000, true);
			return litCentre(d, 3);
		});
		for (let i = 0; i < colours.length; i++)
			for (let j = i + 1; j < colours.length; j++) {
				const diff = Math.max(...[0, 1, 2].map((c) => Math.abs(colours[i]![c]! - colours[j]![c]!)));
				expect(diff, `${PRESET_NAMES[i]} vs ${PRESET_NAMES[j]}`).toBeGreaterThan(16);
			}
	});

	it("mint equals the Datum Works renderer's defaults at 9dcf5eb", () => {
		// Values from Datum-Works src/components/dot-matrix.ts lines 69-80 at commit 9dcf5eb.
		expect(PRESETS.mint.settings).toEqual({
			color: '#BCEED6',
			glow: '#78D8BE',
			brightness: 0.94,
			flicker: 0.08,
			aberration: 0.8,
			glowStrength: 1.5,
			pixelVariation: 0.22,
			holdMs: 5400,
			transitionMs: 1500,
			scrambleMs: 90,
			trail: 0.34,
			maxFps: 30,
		});
	});
});
