// FR-002: AC-002, AC-003 (V-002).
import { expect, test } from '@playwright/test';
import { FIXTURES, instrument, nextFrames, ticks } from './helpers';

test.beforeEach(async ({ page }) => {
	await instrument(page);
	await page.goto(`${FIXTURES}/bare.html`);
	await page.waitForFunction(() => (window as any).fixtureReady);
});

test('AC-002: load and update change what is shown, on the same canvas', async ({ page }) => {
	const r = await page.evaluate(() => {
		const { createDotMatrix, PRESETS } = (window as any).dm;
		const canvas = document.getElementById('c') as HTMLCanvasElement;
		const d = createDotMatrix(canvas, { messages: ['HELLO'], preset: 'mint' });
		d.pause();
		d.render(2000);
		d.load(['GOODBYE']);
		const start = 2000; // load() anchors to the frame on screen
		const { transitionMs } = d.getSettings();
		for (let ms = start; ms <= start + transitionMs + 700; ms += 1000 / 30) d.render(ms);
		const T = start + transitionMs + 700;
		const held = d.charactersAt(T).join('').trim();
		d.update(PRESETS.amber.settings);
		d.render(T);
		const sample = (x: any) => {
			const { grid, mask } = x.inspect();
			return grid.filter((_: any, i: number) => mask[i]).map((dot: any) => Array.from(x.canvas.getContext('2d').getImageData(dot.x, dot.y, 1, 1).data).slice(0, 3));
		};
		const ref = (preset: string) => {
			const c = document.createElement('canvas');
			document.body.append(c);
			const x = createDotMatrix(c, { messages: ['GOODBYE'], preset, autoplay: false });
			x.render(T);
			const s = sample(x);
			x.destroy();
			c.remove();
			return s;
		};
		const got = sample(d);
		const amber = ref('amber');
		const mint = ref('mint');
		const sameCanvas = d.canvas === canvas && document.getElementById('c') === canvas;
		const maxVsAmber = Math.max(...got.flatMap((p: number[], i: number) => p.map((v, c) => Math.abs(v - amber[i][c]))));
		const differsFromMint = got.filter((p: number[], i: number) => p.some((v, c) => Math.abs(v - mint[i][c]) > 16)).length / got.length;
		return { held, sameCanvas, maxVsAmber, differsFromMint, count: got.length };
	});
	expect(r.held).toBe('GOODBYE');
	expect(r.sameCanvas).toBe(true);
	expect(r.count).toBeGreaterThan(50);
	expect(r.maxVsAmber).toBeLessThanOrEqual(8);
	expect(r.differsFromMint).toBeGreaterThan(0.5);
});

test('AC-003: pause, play and destroy', async ({ page }) => {
	await page.evaluate(() => {
		(window as any).__trackListeners = true;
		const { createDotMatrix } = (window as any).dm;
		(window as any).d = createDotMatrix(document.getElementById('c'), { messages: ['ABC', 'DEF'] });
		(window as any).__trackListeners = false;
	});
	await expect.poll(() => ticks(page)).toBeGreaterThan(5);

	// Pause: no frames, pixels unchanged for 1s.
	const atPause = await page.evaluate(() => {
		const d = (window as any).d;
		d.pause();
		return { ticks: (window as any).__ticks, elapsed: d.elapsed, image: d.canvas.toDataURL() };
	});
	await page.waitForTimeout(1000);
	const afterPause = await page.evaluate(() => ({ ticks: (window as any).__ticks, image: (window as any).d.canvas.toDataURL(), running: (window as any).d.running }));
	expect(afterPause.ticks).toBe(atPause.ticks);
	expect(afterPause.image).toBe(atPause.image);
	expect(afterPause.running).toBe(false);

	// Play: elapsed resumes from the paused value, within one frame.
	await page.evaluate(() => (window as any).d.play());
	await nextFrames(page, 2);
	const resumed = await page.evaluate(() => (window as any).d.elapsed);
	expect(resumed - atPause.elapsed).toBeGreaterThanOrEqual(0);
	expect(resumed - atPause.elapsed).toBeLessThan(1000 / 30 + 1);

	// Destroy: frames stop, observer disconnected, listeners removed, later calls are silent no-ops.
	const after = await page.evaluate(async () => {
		const w = window as any;
		const d = w.d;
		d.destroy();
		const t0 = w.__ticks;
		const image = d.canvas.toDataURL();
		const thrown: string[] = [];
		const calls: Array<[string, () => unknown]> = [
			['load', () => d.load(['€€€'])],
			['update', () => d.update({ brightness: NaN })],
			['loadPreset', () => d.loadPreset({ kind: 'nope' })],
			['play', () => d.play()],
			['pause', () => d.pause()],
			['replay', () => d.replay()],
			['render', () => d.render(5000)],
			['charactersAt', () => d.charactersAt(5000)],
			['destroy', () => d.destroy()],
			['elapsed=', () => (d.elapsed = 99)],
		];
		for (const [name, fn] of calls) {
			try {
				fn();
			} catch {
				thrown.push(name);
			}
		}
		await new Promise((r) => setTimeout(r, 500));
		return { destroyed: d.destroyed, newTicks: w.__ticks - t0, imageSame: d.canvas.toDataURL() === image, thrown, listeners: w.__listeners.size, observers: w.__observers, running: d.running };
	});
	expect(after.destroyed).toBe(true);
	expect(after.newTicks).toBe(0);
	expect(after.running).toBe(false);
	expect(after.imageSame).toBe(true);
	expect(after.thrown).toEqual([]);
	expect(after.listeners).toBe(0);
	expect(after.observers.created).toBe(1);
	expect(after.observers.disconnected).toBe(1);
});
