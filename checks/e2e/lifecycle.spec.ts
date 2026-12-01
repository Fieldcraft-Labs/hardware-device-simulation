// FR-009: AC-015, AC-016 (V-010).
import { expect, test, type Page } from '@playwright/test';
import { FIXTURES, PLAYGROUND, instrument, ticks } from './helpers';

const FRAME = 1000 / 30;
const elapsed = (page: Page) => page.evaluate(() => (window as any).playground.display.elapsed as number);
const running = (page: Page) => page.evaluate(() => (window as any).playground.display.running as boolean);

/** Frames stop within 100ms, then stay stopped. Returns elapsed at the stop. */
async function expectStops(page: Page, what: string) {
	await page.waitForTimeout(100);
	const t0 = await ticks(page);
	const e0 = await elapsed(page);
	await page.waitForTimeout(600);
	expect(await ticks(page), `${what}: no frames after 100ms`).toBe(t0);
	expect(await elapsed(page), `${what}: clock stopped`).toBe(e0);
	return e0;
}
type Resume = 'scroll-back' | 'visible' | 'play';
/**
 * Trigger a resume inside the page, then read elapsed on the first frame the
 * display is running again, so test-runner latency isn't counted.
 */
async function expectResumes(page: Page, from: number, how: Resume) {
	const e = await page.evaluate(
		(how) =>
			new Promise<number>((done, fail) => {
				const d = (window as any).playground.display;
				if (how === 'scroll-back') window.scrollTo(0, 0);
				if (how === 'visible') {
					Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
					Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
					document.dispatchEvent(new Event('visibilitychange'));
				}
				if (how === 'play') (document.getElementById('toggle') as HTMLButtonElement).click();
				const started = performance.now();
				const wait = () => {
					if (d.running) return requestAnimationFrame(() => done(d.elapsed));
					if (performance.now() - started > 2000) return fail(new Error('did not resume'));
					requestAnimationFrame(wait);
				};
				wait();
			}),
		how
	);
	expect(e - from, `${how}: resumed from the stopped value`).toBeGreaterThanOrEqual(0);
	expect(e - from, `${how}: within one frame`).toBeLessThanOrEqual(FRAME + 1);
}

test('AC-015: stops offscreen, hidden and paused; pause survives; resumes without jumping', async ({ page }) => {
	await instrument(page);
	await page.goto(`${PLAYGROUND}/index.html`);
	await page.evaluate(() => {
		const spacer = document.createElement('div');
		spacer.style.height = '3000px';
		document.body.append(spacer);
	});
	await expect.poll(() => ticks(page)).toBeGreaterThan(10);

	// Offscreen.
	await page.evaluate(() => window.scrollTo(0, 2500));
	let e = await expectStops(page, 'offscreen');
	await expectResumes(page, e, 'scroll-back');

	// Hidden tab.
	const setHidden = (hidden: boolean) =>
		page.evaluate((hidden) => {
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
			document.dispatchEvent(new Event('visibilitychange'));
		}, hidden);
	await setHidden(true);
	e = await expectStops(page, 'hidden');
	await expectResumes(page, e, 'visible');

	// Explicit pause survives scrolling away and back.
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	e = await expectStops(page, 'paused');
	await page.evaluate(() => window.scrollTo(0, 2500));
	await page.waitForTimeout(200);
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(300);
	expect(await running(page), 'pause survives returning into view').toBe(false);
	expect(await elapsed(page)).toBe(e);
	await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
	await expectResumes(page, e, 'play');
});

test('AC-016: reduced motion shows the settled first message and schedules no frames', async ({ page }) => {
	await instrument(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${PLAYGROUND}/index.html`);
	await page.waitForTimeout(1000);
	expect(await ticks(page)).toBe(0);
	const still = await page.evaluate(() => {
		const d = (window as any).playground.display;
		const { grid, mask } = d.inspect();
		const expected = d.maskFor(d.charactersAt(0, true));
		const ctx = d.canvas.getContext('2d');
		const alphaAt = (dot: any) => ctx.getImageData(dot.x, dot.y, 1, 1).data[3];
		const litOk = grid.filter((_: unknown, i: number) => expected[i]).every((dot: any) => alphaAt(dot) >= 128);
		// An isolated unlit dot: none of its 8 neighbours lit.
		const isolated = grid.filter((g: any, i: number) => !expected[i] && !grid.some((o: any, j: number) => expected[j] && Math.abs(o.x - g.x) <= 10 && Math.abs(o.y - g.y) <= 10));
		const unlitOk = isolated.every((dot: any) => alphaAt(dot) < 64);
		return { sameMask: Array.from(mask).join('') === Array.from(expected).join(''), litOk, unlitOk, isolated: isolated.length, text: d.charactersAt(0, true).join('').trim() };
	});
	expect(still.sameMask).toBe(true);
	expect(still.litOk).toBe(true);
	expect(still.isolated).toBeGreaterThan(10);
	expect(still.unlitOk).toBe(true);
	expect(still.text).toBe('DOT MATRIX');

	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await expect.poll(() => ticks(page)).toBeGreaterThan(0);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.waitForTimeout(100);
	const t = await ticks(page);
	await page.waitForTimeout(500);
	expect(await ticks(page)).toBe(t);
});

test('AC-016: respectReducedMotion: false animates regardless', async ({ page }) => {
	await instrument(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${FIXTURES}/bare.html`);
	await page.waitForFunction(() => (window as any).fixtureReady);
	await page.evaluate(() => (window as any).dm.createDotMatrix(document.getElementById('c'), { respectReducedMotion: false }));
	await expect.poll(() => ticks(page)).toBeGreaterThan(5);
});
