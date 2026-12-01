/**
 * A requestAnimationFrame loop with a frame-rate cap and an elapsed clock
 * that excludes suspended time.
 *
 * - `elapsed` advances only while the loop runs, by real milliseconds
 *   between frames. Stopping and starting again never counts the gap.
 * - Paints are capped at `maxFps`. The cadence remainder is kept, so a
 *   30fps cap holds on 60Hz and 120Hz displays.
 * - The scheduled callback is given `name`, so tests and profiles can
 *   attribute frames to the component that owns them.
 */
export interface FrameLoopOptions {
	/** Name given to the scheduled rAF callback (diagnostics). */
	name: string;
	/** Paint cap, frames per second. Read on every frame, so it can change live. */
	maxFps: () => number;
	/** Called at most maxFps times a second with the elapsed animation time. */
	paint: (elapsedMs: number) => void;
}

export interface FrameLoop {
	start(): void;
	stop(): void;
	readonly running: boolean;
	/** Animation time in ms. Settable, e.g. to seek or restore. */
	elapsed: number;
}

export function createFrameLoop(opts: FrameLoopOptions): FrameLoop {
	let raf = 0;
	let lastTime: number | null = null;
	let lastPaint = -1;
	let elapsed = 0;

	const tick = (now: number) => {
		if (lastTime !== null) elapsed += Math.max(0, now - lastTime);
		lastTime = now;
		const interval = 1000 / opts.maxFps();
		if (lastPaint < 0 || now - lastPaint >= interval) {
			opts.paint(elapsed);
			lastPaint = lastPaint < 0 ? now : now - ((now - lastPaint) % interval);
		}
		raf = requestAnimationFrame(named);
	};
	const named = (now: number) => tick(now);
	Object.defineProperty(named, 'name', { value: opts.name });

	return {
		start() {
			if (raf) return;
			lastTime = null;
			lastPaint = -1;
			raf = requestAnimationFrame(named);
		},
		stop() {
			if (raf) cancelAnimationFrame(raf);
			raf = 0;
			lastTime = null;
			lastPaint = -1;
		},
		get running() {
			return raf !== 0;
		},
		get elapsed() {
			return elapsed;
		},
		set elapsed(ms: number) {
			elapsed = ms;
		},
	};
}
