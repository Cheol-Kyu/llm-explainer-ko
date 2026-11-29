import { defineConfig } from '@playwright/test';

// 실제 WASM 추론을 포함한 E2E. 모델(../artifacts/model)이 있어야 한다.
export default defineConfig({
	testDir: 'e2e',
	timeout: 300_000,
	workers: 1,
	reporter: [['list']],
	use: { baseURL: 'http://localhost:4173', trace: 'off' },
	webServer: {
		command: 'npm run build && npx vite preview --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: true,
		timeout: 180_000
	}
});
