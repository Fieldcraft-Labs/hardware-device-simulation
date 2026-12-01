// FR-013: AC-021 (V-015).
import { expect, test } from '@playwright/test';
import { PLAYGROUND } from './helpers';

test('AC-021: at least two non-Datum examples, one in a CSS casing, each showing API-only source', async ({ page }) => {
	await page.goto(`${PLAYGROUND}/examples.html`);
	const links = page.getByRole('navigation', { name: 'Examples' }).getByRole('link');
	expect(await links.count()).toBeGreaterThanOrEqual(2);
	const r = await page.evaluate(() => {
		const { displays } = (window as any).examples;
		return Object.entries(displays).map(([id, d]: [string, any]) => {
			const section = document.getElementById(id)!;
			const source = section.querySelector('.example-source')!.textContent ?? '';
			const imports = [...source.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
			const casing = section.querySelector('.casing');
			const raster = casing ? [casing, ...casing.querySelectorAll('*')].some((el) => el.tagName === 'IMG' || /url\(/.test(getComputedStyle(el).backgroundImage)) : null;
			const { mask } = d.inspect();
			return { id, messages: JSON.stringify(d.getMessages()), imports, hasCasing: !!casing, raster, lit: Array.from(mask as Uint8Array).filter(Boolean).length };
		});
	});
	expect(r.length).toBeGreaterThanOrEqual(2);
	for (const ex of r) {
		expect(ex.messages, ex.id).not.toMatch(/datum|what are you making|ideas into matter|let's make it real/i);
		expect(ex.imports, ex.id).toEqual(['@fieldcraft-labs/dot-matrix']);
		expect(ex.lit, `${ex.id} renders`).toBeGreaterThan(10);
	}
	const cased = r.filter((ex) => ex.hasCasing);
	expect(cased.length).toBeGreaterThanOrEqual(1);
	for (const ex of cased) expect(ex.raster, `${ex.id} casing has no raster images`).toBe(false);
});
