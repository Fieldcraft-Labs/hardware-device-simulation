import { resolve } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Unit checks run in real Chromium: the renderer needs Canvas 2D.
export default defineConfig({
	resolve: {
		alias: {
			'@fieldcraft-labs/dot-matrix': resolve(import.meta.dirname, 'packages/dot-matrix/src/index.ts'),
			'@fieldcraft-labs/shared': resolve(import.meta.dirname, 'packages/shared/src/index.ts'),
		},
	},
	test: {
		include: ['checks/unit/**/*.test.ts'],
		browser: {
			enabled: true,
			headless: true,
			provider: playwright(),
			instances: [{ browser: 'chromium' }],
		},
	},
});
