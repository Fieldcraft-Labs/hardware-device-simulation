// FR-005: AC-007, AC-008 (V-006).
import { expect, test } from '@playwright/test';
import { FIXTURES } from './helpers';

test.beforeEach(async ({ page }) => {
	await page.goto(`${FIXTURES}/bare.html`);
	await page.waitForFunction(() => (window as any).fixtureReady);
});

test('AC-007: fixed emitters; discrete scramble settling left to right', async ({ page }) => {
	const r = await page.evaluate(() => {
		const { createDotMatrix } = (window as any).dm;
		const d = createDotMatrix(document.getElementById('c'), { messages: ['ONE', 'SECOND MSG', 'THE THIRD ONE'], preset: 'mint' });
		d.pause();
		const { holdMs, transitionMs, scrambleMs } = d.getSettings();
		const span = holdMs + transitionMs;
		const gridKey = () => JSON.stringify(d.inspect().grid.map((g: any) => [g.x, g.y]));
		const grids: string[] = [];
		const maskBinary: boolean[] = [];
		const end = 2 * span + holdMs / 2 + 1;
		for (let ms = 0; ms <= end; ms += 1000 / 30) {
			d.render(ms);
			maskBinary.push(Array.from(d.inspect().mask as Uint8Array).every((v) => v === 0 || v === 1));
		}
		const held: string[] = [];
		for (const ms of [holdMs / 2, span + holdMs / 2, 2 * span + holdMs / 2]) {
			d.render(ms);
			grids.push(gridKey());
			held.push(d.charactersAt(ms).join('').trim());
		}
		// Every 5ms through the first change.
		const from = d.charactersAt(holdMs - 1);
		const to = d.charactersAt(span + 1);
		const slots = from.map((_: string, i: number) => ({ i, from: from[i], to: to[i], seq: [] as Array<[number, string]> }));
		for (let ms = holdMs; ms <= span; ms += 5) {
			d.render(ms);
			grids.push(gridKey());
			d.charactersAt(ms).forEach((ch: string, i: number) => {
				const s = slots[i];
				if (!s.seq.length || s.seq[s.seq.length - 1][1] !== ch) s.seq.push([ms, ch]);
			});
		}
		const changing = slots.filter((s: any) => s.from !== s.to);
		const report = changing.map((s: any) => {
			const inter = s.seq.filter(([, ch]: [number, string]) => ch !== s.from && ch !== s.to);
			// Glyph changes from the first scrambled glyph to the last: a scrambled glyph may briefly equal
			// the source or target letter, which is still a change on the scramble clock.
			const first = s.seq.indexOf(inter[0]);
			const last = s.seq.indexOf(inter[inter.length - 1]);
			const window = s.seq.slice(first, last + 1);
			const gaps = window.slice(1).map(([t]: [number, string], k: number) => t - window[k][0]);
			const settle = s.seq.findIndex(([, ch]: [number, string], k: number) => ch === s.to && s.seq.slice(k).every(([, c]: [number, string]) => c === s.to));
			return { i: s.i, intermediates: new Set(inter.map(([, ch]: [number, string]) => ch)).size, gaps, settleAt: s.seq[settle][0] };
		});
		return { held, gridsSame: grids.every((g) => g === grids[0]), maskBinary: maskBinary.every(Boolean), report, scrambleMs };
	});
	expect(r.held).toEqual(['ONE', 'SECOND MSG', 'THE THIRD ONE']);
	expect(r.gridsSame).toBe(true);
	expect(r.maskBinary).toBe(true);
	expect(r.report.length).toBeGreaterThan(5);
	for (const s of r.report) {
		expect(s.intermediates, `slot ${s.i}`).toBeGreaterThanOrEqual(2);
		for (const gap of s.gaps) expect(Math.abs(gap - r.scrambleMs), `slot ${s.i} gap ${gap}`).toBeLessThanOrEqual(15);
	}
	const settles = r.report.map((s: any) => s.settleAt);
	for (let k = 1; k < settles.length; k++) expect(settles[k]).toBeGreaterThanOrEqual(settles[k - 1]);
});

test('AC-008: afterglow only at newly extinguished dots, stationary, short-lived', async ({ page }) => {
	const r = await page.evaluate(() => {
		const { createDotMatrix } = (window as any).dm;
		const run = (trail?: number) => {
			const c = document.createElement('canvas');
			document.body.append(c);
			const d = createDotMatrix(c, { messages: ['ONE', 'SECOND MSG', 'THE THIRD ONE'], preset: 'mint' });
			d.pause();
			if (trail !== undefined) d.update({ trail });
			const { holdMs, transitionMs } = d.getSettings();
			const problems: string[] = [];
			let created = 0;
			let maxEntries = 0;
			let prev: Uint8Array | null = null;
			for (let ms = holdMs - 200; ms <= holdMs + transitionMs + 600; ms += 1000 / 30) {
				d.render(ms);
				const { mask, history } = d.inspect();
				maxEntries = Math.max(maxEntries, history.length);
				for (const e of history) {
					if (ms - e.time >= 420) problems.push(`entry aged ${ms - e.time}ms`);
					for (let i = 0; i < e.mask.length; i++) if (e.mask[i] && mask[i]) problems.push(`residual at lit dot ${i}`);
					if (e.time === ms) {
						created++;
						for (let i = 0; i < e.mask.length; i++) if (e.mask[i] && !(prev![i] && !mask[i])) problems.push(`entry marks dot ${i} not newly extinguished`);
					}
				}
				prev = Uint8Array.from(mask);
			}
			d.destroy();
			return { problems: problems.slice(0, 5), created, maxEntries };
		};
		return { normal: run(), none: run(0) };
	});
	expect(r.normal.problems).toEqual([]);
	expect(r.normal.created).toBeGreaterThan(3);
	expect(r.normal.maxEntries).toBeLessThanOrEqual(5);
	expect(r.none.created).toBe(0);
	expect(r.none.maxEntries).toBe(0);
});
