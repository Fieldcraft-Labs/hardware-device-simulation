// FR-006: AC-009 (V-007). Requires DATUM_WORKS=<path to a Datum-Works checkout>.
// Datum's renderer and its messages are read from that checkout at run time; nothing Datum-specific is committed here.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { FIXTURES } from './helpers';

const DATUM = process.env.DATUM_WORKS;
const COMMIT = '9dcf5eb';

async function datumBundle(): Promise<string> {
	const source = execFileSync('git', ['-C', DATUM!, 'show', `${COMMIT}:src/components/dot-matrix.ts`], { encoding: 'utf8' });
	const dir = mkdtempSync(join(tmpdir(), 'datum-parity-'));
	const file = join(dir, 'reference.ts');
	writeFileSync(file, source);
	const out = await build({ entryPoints: [file], bundle: true, format: 'iife', globalName: 'DatumReference', write: false, target: 'es2022' });
	return out.outputFiles[0]!.text;
}

for (const layout of [
	{ name: 'one-line', viewport: { width: 1440, height: 900 } },
	{ name: 'two-line', viewport: { width: 390, height: 844 } },
]) {
	test(`AC-009: mint preset matches the Datum renderer at ${COMMIT}, ${layout.name} layout`, async ({ page }) => {
		test.skip(!DATUM, 'Set DATUM_WORKS to a Datum-Works checkout to run the parity check.');
		const reference = await datumBundle();
		await page.setViewportSize(layout.viewport);
		await page.goto(`${FIXTURES}/bare.html`);
		await page.waitForFunction(() => (window as any).fixtureReady);
		await page.addScriptTag({ content: reference });
		const r = await page.evaluate((twoLine) => {
			const ref = (window as any).DatumReference;
			const { createDotMatrix } = (window as any).dm;
			const root = document.createElement('div');
			const refCanvas = document.createElement('canvas');
			root.append(refCanvas);
			document.body.append(root);
			const datum = new ref.DotMatrix(root, {});
			datum.pause();
			const def = ref.defaults;
			const messages = twoLine ? [def.mobileLines, ...def.messages.map((m: any) => m.mobileLines)] : [def.text, ...def.messages.map((m: any) => m.text)];
			const pkgCanvas = document.createElement('canvas');
			document.body.append(pkgCanvas);
			const pkg = createDotMatrix(pkgCanvas, { messages, preset: 'mint' });
			pkg.pause();
			const size = [refCanvas.width, refCanvas.height, pkgCanvas.width, pkgCanvas.height];
			const a = refCanvas.getContext('2d')!;
			const b = pkgCanvas.getContext('2d')!;
			let worstMean = 0;
			let worstMax = 0;
			let frames = 0;
			let minLit = Infinity;
			for (let ms = 0; ms <= 12000; ms += 1000 / 30) {
				datum.render(ms);
				pkg.render(ms);
				const x = a.getImageData(0, 0, refCanvas.width, refCanvas.height).data;
				const y = b.getImageData(0, 0, pkgCanvas.width, pkgCanvas.height).data;
				let sum = 0;
				let max = 0;
				for (let i = 0; i < x.length; i += 4) {
					for (let c = 0; c < 3; c++) {
						const d = Math.abs((x[i + c]! * x[i + 3]!) / 255 - (y[i + c]! * y[i + 3]!) / 255);
						sum += d;
						if (d > max) max = d;
					}
					const da = Math.abs(x[i + 3]! - y[i + 3]!);
					sum += da;
					if (da > max) max = da;
				}
				let lit = 0;
				for (let i = 3; i < y.length; i += 4) if (y[i]! > 64) lit++;
				minLit = Math.min(minLit, lit);
				worstMean = Math.max(worstMean, sum / x.length);
				worstMax = Math.max(worstMax, max);
				frames++;
			}
			return { size, worstMean, worstMax, frames, minLit, rows: pkg.inspect().rows };
		}, layout.name === 'two-line');
		expect(r.rows).toBe(layout.name === 'two-line' ? 2 : 1);
		expect(r.size.slice(2)).toEqual(r.size.slice(0, 2));
		expect(r.frames).toBeGreaterThan(350);
		expect(r.minLit, 'every compared frame has lit dots').toBeGreaterThan(1000);
		expect(r.worstMean).toBeLessThanOrEqual(1);
		expect(r.worstMax).toBeLessThanOrEqual(8);
		console.log(`${layout.name}: ${r.frames} frames, worst mean ${r.worstMean.toFixed(4)}/255, worst max ${r.worstMax.toFixed(2)}/255`);
	});
}
