import { defineConfig } from 'tsup';

export default defineConfig({
	entry: ['src/index.ts'],
	format: ['esm'],
	target: 'es2022',
	dts: true,
	clean: true,
	sourcemap: false,
	// The shared utilities are bundled in; the published package has no dependencies.
	noExternal: ['@fieldcraft-labs/shared'],
});
