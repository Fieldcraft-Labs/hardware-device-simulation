/**
 * Watches the conditions under which an animated display should stop:
 * scrolled offscreen, tab hidden, or the reader prefers reduced motion.
 * It reports changes through one callback and cleans up everything it adds.
 *
 * Each condition can be switched off. Without IntersectionObserver, the
 * element counts as visible.
 */
export interface LifecycleOptions {
	/** Element whose visibility gates the display. */
	target: Element;
	/** Called after any watched condition changes. */
	onChange: () => void;
	/** Stop while the target is offscreen (default true). */
	pauseOffscreen?: boolean;
	/** Stop while the document is hidden (default true). */
	pauseWhenHidden?: boolean;
	/** Honour prefers-reduced-motion (default true). */
	respectReducedMotion?: boolean;
	/** IntersectionObserver threshold (default 0.08). */
	threshold?: number;
}

export interface Lifecycle {
	/** True while the target counts as on screen. */
	readonly visible: boolean;
	/** True while the document counts as hidden. */
	readonly hidden: boolean;
	/** True while reduced motion applies. */
	readonly reducedMotion: boolean;
	/** True when nothing prevents animation. */
	readonly canAnimate: boolean;
	dispose(): void;
}

export function watchLifecycle(opts: LifecycleOptions): Lifecycle {
	const pauseOffscreen = opts.pauseOffscreen ?? true;
	const pauseWhenHidden = opts.pauseWhenHidden ?? true;
	const respectReducedMotion = opts.respectReducedMotion ?? true;
	const cleanups: Array<() => void> = [];
	const hasObserver = typeof IntersectionObserver !== 'undefined';
	let visible = !pauseOffscreen || !hasObserver;
	let disposed = false;

	const changed = () => {
		if (!disposed) opts.onChange();
	};

	const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
	if (motion && respectReducedMotion) {
		motion.addEventListener('change', changed);
		cleanups.push(() => motion.removeEventListener('change', changed));
	}
	if (pauseWhenHidden) {
		document.addEventListener('visibilitychange', changed);
		cleanups.push(() => document.removeEventListener('visibilitychange', changed));
	}
	if (pauseOffscreen && hasObserver) {
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[entries.length - 1];
				if (!entry) return;
				visible = entry.isIntersecting;
				changed();
			},
			{ threshold: opts.threshold ?? 0.08 }
		);
		observer.observe(opts.target);
		cleanups.push(() => observer.disconnect());
	}

	return {
		get visible() {
			return visible;
		},
		get hidden() {
			return pauseWhenHidden && document.hidden;
		},
		get reducedMotion() {
			return respectReducedMotion && !!motion?.matches;
		},
		get canAnimate() {
			return visible && !this.hidden && !this.reducedMotion;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			cleanups.forEach((off) => off());
			cleanups.length = 0;
		},
	};
}
