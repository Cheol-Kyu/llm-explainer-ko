import { defineConfig } from '@playwright/test';

// 실제 WASM 추론을 포함한 E2E. 모델(../artifacts/model)이 있어야 한다.
export default defineConfig({
	testDir: 'e2e',
	timeout: 300_000,
	workers: 1,
	reporter: [['list']],
	// E2E_BASE_URL 을 주면 그 서버(예: Spring Boot http://localhost:8080)로 시험하고 미리보기 서버는 띄우지 않는다
	use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:4173', trace: 'off' },
	webServer: process.env.E2E_BASE_URL ? undefined : {
		command: 'npm run build && npx vite preview --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: true,
		timeout: 180_000
	}
});
