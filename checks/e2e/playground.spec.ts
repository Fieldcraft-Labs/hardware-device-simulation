// FR-011: AC-019 (V-013). FR-012: AC-020 (V-014).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FIXTURES, PLAYGROUND } from './helpers';

const settings = (page: Page) => page.evaluate(() => (window as any).playground.display.getSettings());
const messages = (page: Page) => page.evaluate(() => (window as any).playground.display.getMessages());
const image = (page: Page) => page.evaluate(() => (window as any).playground.display.canvas.toDataURL());
// Settings that change a held frame. Timing settings (hold, transition, scramble step, frame cap) and
// afterglow only show during a change, so for those the check is the display's settings.
const VISUAL = ['color', 'glow', 'brightness', 'flicker', 'aberration', 'glowStrength', 'pixelVariation'];
const SELECT_ALL = process.platform === 'darwin' ? 'Meta+A' : 'Control+A';

test('AC-019: a labelled keyboard control for every setting and the messages; live, no reload', async ({ page }) => {
	await page.goto(`${PLAYGROUND}/index.html`);
	let navigations = 0;
	page.on('framenavigated', (f) => f === page.mainFrame() && navigations++);
	// Hold a live (not still) frame so visual changes are attributable to the control.
	// A still frame ignores flicker by design, so wait until playback has drawn frames.
	await page.waitForFunction(() => (window as any).playground.display.elapsed > 1000);
	await page.evaluate(() => (window as any).playground.display.pause());
	const keys = Object.keys(await settings(page));
	expect(keys).toHaveLength(12);

	for (const key of keys) {
		const controls = page.locator(`[name="${key}"]`);
		await expect(controls, `${key}: exactly one control`).toHaveCount(1);
		const label = (await controls.evaluate((el: HTMLInputElement) => el.labels?.[0]?.textContent ?? '')).trim();
		expect(label, `${key}: has a label`).not.toBe('');
		await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('name', key);

		const before = await settings(page);
		const imgBefore = await image(page);
		const control = controls.first();
		await control.focus();
		const type = await control.getAttribute('type');
		const t0 = Date.now();
		if (type === 'range') {
			const atMax = (await control.inputValue()) === (await control.getAttribute('max'));
			await page.keyboard.press(atMax ? 'ArrowLeft' : 'ArrowRight');
		} else {
			await page.keyboard.press(SELECT_ALL);
			await page.keyboard.type('#3366FF');
		}
		await expect.poll(async () => (await settings(page))[key], { timeout: 100, intervals: [10] }).not.toEqual(before[key]);
		if (VISUAL.includes(key)) await expect.poll(async () => (await image(page)) !== imgBefore, { message: `${key}: canvas changes`, timeout: 100, intervals: [10] }).toBe(true);
		expect(Date.now() - t0, `${key}: applied within 100ms of the last key`).toBeLessThan(1500);
	}

	// Messages by keyboard.
	const editor = page.getByLabel(/One message per line/);
	await editor.focus();
	await page.keyboard.press(SELECT_ALL);
	await page.keyboard.type('HELLO THERE\nSECOND / LINE');
	await expect.poll(() => messages(page), { timeout: 100, intervals: [10] }).toEqual(['HELLO THERE', ['SECOND', 'LINE']]);

	// An invalid message shows the package error next to the editor; content stays.
	await page.keyboard.type('\nPRICE €5');
	await expect(page.locator('#message-error')).toContainText('€');
	await expect(editor).toHaveAttribute('aria-invalid', 'true');
	// Editing is live, so the last valid text ("PRICE ", before the €) is what stays on the display.
	expect(await messages(page)).toEqual(['HELLO THERE', ['SECOND', 'LINE'], 'PRICE']);
	expect(navigations).toBe(0);
});

test('AC-020: save, reload, export, reset, import; malformed import changes nothing', async ({ page }, testInfo) => {
	await page.goto(`${PLAYGROUND}/index.html`);
	await page.evaluate(() => localStorage.clear());
	const editor = page.getByLabel(/One message per line/);
	await editor.fill('SAVED LOOK\nTWO / LINES');
	await page.getByLabel('Dot colour', { exact: true }).fill('#FFAA22');
	await page.getByLabel('Afterglow', { exact: true }).fill('0.5');
	await page.getByLabel('Hold (ms)', { exact: true }).fill('3000');
	const wanted = { settings: await settings(page), messages: await messages(page) };
	expect(wanted.settings.color).toBe('#FFAA22');
	expect(wanted.settings.trail).toBe(0.5);
	expect(wanted.messages).toEqual(['SAVED LOOK', ['TWO', 'LINES']]);

	await page.getByLabel('Save current as').fill('my look');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.reload();
	await page.getByLabel('Load preset').selectOption({ label: 'my look' });
	expect(await settings(page)).toEqual(wanted.settings);
	expect(await messages(page)).toEqual(wanted.messages);
	await expect(editor).toHaveValue('SAVED LOOK\nTWO / LINES');

	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON file' }).click()]);
	const file = testInfo.outputPath('exported.json');
	await download.saveAs(file);
	const exported = JSON.parse(readFileSync(file, 'utf8'));
	expect(exported.kind).toBe('dot-matrix');
	expect(exported.version).toBe(1);
	expect(exported.settings).toEqual(wanted.settings);

	await page.getByRole('button', { name: 'Reset to default' }).click();
	expect((await settings(page)).color).toBe('#BCEED6');
	await page.getByLabel('Import JSON file').setInputFiles(file);
	await expect.poll(() => settings(page)).toEqual(wanted.settings);
	expect(await messages(page)).toEqual(wanted.messages);

	await page.getByLabel('Import JSON file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{ not json') });
	await expect(page.locator('#preset-error')).toContainText('bad.json');
	expect(await settings(page)).toEqual(wanted.settings);
	expect(await messages(page)).toEqual(wanted.messages);
	await page.getByLabel('Import JSON file').setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...exported, version: 9 })) });
	await expect(page.locator('#preset-error')).toContainText('version');
	expect(await settings(page)).toEqual(wanted.settings);

	// The exported file loads with the package's own API outside the playground.
	await page.goto(`${FIXTURES}/bare.html`);
	await page.waitForFunction(() => (window as any).fixtureReady);
	const outside = await page.evaluate((preset) => {
		const d = (window as any).dm.createDotMatrix(document.getElementById('c'));
		d.loadPreset(preset);
		return { settings: d.getSettings(), messages: d.getMessages() };
	}, exported);
	expect(outside).toEqual(wanted);
});
