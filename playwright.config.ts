import { defineConfig, devices } from '@playwright/test';

// E2E checks run against built output: the package's dist/ (fixtures) and the built playground.
export default defineConfig({
	testDir: 'checks/e2e',
	timeout: 90_000,
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
	webServer: [
		{ command: 'npx vite preview playground --port 4173 --strictPort', url: 'http://localhost:4173/index.html', reuseExistingServer: true },
		{ command: 'node checks/serve.mjs 4174', url: 'http://127.0.0.1:4174/checks/e2e/fixtures/bare.html', reuseExistingServer: true },
	],
});
