import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The playground runs the package's source, so edits show up live.
export default defineConfig({
	base: './',
	resolve: {
		alias: {
			'@fieldcraft-labs/dot-matrix': resolve(__dirname, '../packages/dot-matrix/src/index.ts'),
			'@fieldcraft-labs/shared': resolve(__dirname, '../packages/shared/src/index.ts'),
		},
	},
	build: {
		outDir: 'dist',
		rollupOptions: { input: { main: resolve(__dirname, 'index.html'), examples: resolve(__dirname, 'examples.html') } },
	},
	preview: { port: 4173, strictPort: true },
	server: { port: 5173 },
});
