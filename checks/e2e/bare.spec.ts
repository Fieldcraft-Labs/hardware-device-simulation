// FR-004: AC-006 (V-005).
import { expect, test } from '@playwright/test';
import { FIXTURES } from './helpers';

test('AC-006: renders on a bare canvas without touching the rest of the document', async ({ page }) => {
	await page.goto(`${FIXTURES}/bare.html`);
	await page.waitForFunction(() => (window as any).fixtureReady);
	const r = await page.evaluate(async () => {
		const canvas = document.getElementById('c') as HTMLCanvasElement;
		const before = { html: document.documentElement.outerHTML, w: getComputedStyle(canvas).width, h: getComputedStyle(canvas).height, sheets: document.styleSheets.length };
		const d = (window as any).dm.createDotMatrix(canvas);
		await new Promise((r) => setTimeout(r, 1500)); // past the 750ms entrance warm-up
		const ctx = canvas.getContext('2d')!;
		const { grid, mask } = d.inspect();
		const lit = grid.filter((_: unknown, i: number) => mask[i]);
		const litAlpha = lit.map((dot: any) => ctx.getImageData(dot.x, dot.y, 1, 1).data[3]);
		const after = { html: document.documentElement.outerHTML, w: getComputedStyle(canvas).width, h: getComputedStyle(canvas).height, sheets: document.styleSheets.length };
		return { before, after, litCount: lit.length, minLitAlpha: Math.min(...litAlpha), classes: canvas.className, style: canvas.getAttribute('style') };
	});
	expect(r.litCount).toBeGreaterThan(20);
	expect(r.minLitAlpha).toBeGreaterThanOrEqual(128);
	// Only the canvas's width/height attributes (its drawing buffer) may change.
	const strip = (html: string) => html.replace(/<canvas id="c"[^>]*>/, '<canvas id="c">');
	expect(strip(r.after.html)).toBe(strip(r.before.html));
	expect(r.after.sheets).toBe(r.before.sheets);
	expect(r.after.w).toBe(r.before.w);
	expect(r.after.h).toBe(r.before.h);
	expect(r.classes).toBe('');
	expect(r.style).toBeNull();
});
