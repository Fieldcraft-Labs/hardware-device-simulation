// FR-010: AC-018 (V-012). Thresholds from Datum-Works BUILD-006 AC-407.
import { expect, test } from '@playwright/test';
import { PLAYGROUND } from './helpers';

for (const rate of [1, 4]) {
	test(`AC-018: default example at CPU x${rate}`, async ({ page }) => {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate });
		await page.goto(`${PLAYGROUND}/index.html`);
		// Start 3.5s in so the 5s window spans the end of a hold and the change (hold 5400ms, transition 1500ms).
		await page.waitForFunction(() => (window as any).playground.display.elapsed > 3500, null, { timeout: 30_000 });
		const r = await page.evaluate(() =>
			new Promise<{ renders: number; raf: number; longest: number; from: number; to: number }>((done) => {
				const d = (window as any).playground.display;
				const longs: number[] = [];
				const obs = new PerformanceObserver((list) => list.getEntries().forEach((e) => longs.push(e.duration)));
				obs.observe({ type: 'longtask', buffered: false });
				const r0 = d.inspect().renders;
				const from = d.elapsed;
				const t0 = performance.now();
				let frames = 0;
				const loop = () => {
					frames++;
					if (performance.now() - t0 < 5000) requestAnimationFrame(loop);
					else {
						obs.disconnect();
						const secs = (performance.now() - t0) / 1000;
						done({ renders: (d.inspect().renders - r0) / secs, raf: frames / secs, longest: Math.max(0, ...longs), from, to: d.elapsed });
					}
				};
				requestAnimationFrame(loop);
			})
		);
		console.log(`cpu x${rate}: ${r.renders.toFixed(1)} renders/s, page ${r.raf.toFixed(1)} fps, longest task ${r.longest.toFixed(0)}ms, window ${r.from.toFixed(0)}-${r.to.toFixed(0)}ms`);
		expect(r.from).toBeLessThan(5400);
		expect(r.to).toBeGreaterThan(5400 + 1500);
		expect(r.renders).toBeGreaterThanOrEqual(25);
		expect(r.renders).toBeLessThanOrEqual(31);
		expect(r.raf).toBeGreaterThanOrEqual(rate === 1 ? 55 : 50);
		expect(r.longest).toBeLessThanOrEqual(50);
	});
}
