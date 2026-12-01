import type { Page } from '@playwright/test';

export const FIXTURES = 'http://127.0.0.1:4174/checks/e2e/fixtures';
export const PLAYGROUND = 'http://localhost:4173';

/**
 * Instrument a page before its scripts run:
 * - window.__ticks counts scheduled frames named dotMatrixTick;
 * - window.__listeners tracks listeners added and not yet removed;
 * - window.__observers counts IntersectionObservers created and disconnected.
 */
export async function instrument(page: Page) {
	await page.addInitScript(() => {
		const w = window as any;
		w.__ticks = 0;
		const raf = window.requestAnimationFrame.bind(window);
		window.requestAnimationFrame = (cb: FrameRequestCallback) => {
			if (cb.name === 'dotMatrixTick') w.__ticks++;
			return raf(cb);
		};
		w.__listeners = new Set();
		const add = EventTarget.prototype.addEventListener;
		const remove = EventTarget.prototype.removeEventListener;
		const keyOf = (t: EventTarget, type: string, fn: unknown) => ({ t, type, fn });
		EventTarget.prototype.addEventListener = function (type: string, fn: any, opts?: any) {
			if (w.__trackListeners && fn) w.__listeners.add(keyOf(this, type, fn));
			return add.call(this, type, fn, opts);
		};
		EventTarget.prototype.removeEventListener = function (type: string, fn: any, opts?: any) {
			for (const k of w.__listeners) if (k.t === this && k.type === type && k.fn === fn) w.__listeners.delete(k);
			return remove.call(this, type, fn, opts);
		};
		w.__observers = { created: 0, disconnected: 0 };
		const IO = window.IntersectionObserver;
		window.IntersectionObserver = class extends IO {
			constructor(cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
				super(cb, opts);
				w.__observers.created++;
			}
			override disconnect() {
				w.__observers.disconnected++;
				super.disconnect();
			}
		} as typeof IntersectionObserver;
	});
}

export const ticks = (page: Page) => page.evaluate(() => (window as any).__ticks as number);
export const nextFrames = (page: Page, n = 2) =>
	page.evaluate((n) => new Promise<void>((done) => {
		let i = 0;
		const step = () => (++i >= n ? done() : requestAnimationFrame(step));
		requestAnimationFrame(step);
	}), n);
