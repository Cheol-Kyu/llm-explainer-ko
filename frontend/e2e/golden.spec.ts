import { expect, test } from '@playwright/test';
import { blockExternal } from './helpers';

test('브라우저 토크나이저·WASM 추론이 골든과 일치하고 외부 요청이 0건', async ({ page }) => {
	const external = await blockExternal(page);
	const consoleErrors: string[] = [];
	page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

	await page.goto('/diagnostics');
	await expect(page.getByTestId('device')).toContainText('WASM SIMD: 지원');
	await page.waitForFunction(() => (window as any).__diag);

	// 결정적 비교를 위해 fold 설정을 두 가지 모두 시험
	for (const fold of [true, false]) {
		const init = await page.evaluate((fold) => (window as any).__diag.load({ fold, threads: 1 }), fold);
		expect(init).not.toBeNull();
		const rows = await page.evaluate(() => (window as any).__diag.selfTest());
		for (const r of rows) {
			expect.soft(r.tokensMatch, `토큰 ${r.prompt}`).toBe(true);
			expect.soft(r.top10Order, `상위10 순서 ${r.prompt} got=${r.got} want=${r.want}`).toBe(true);
			expect.soft(r.maxProbErr, `확률 오차 ${r.prompt}`).toBeLessThan(1e-3);
		}
		console.log(`fold=${fold}`, rows.map((r: any) => `${r.top10Order ? '✓' : '✗'} err=${r.maxProbErr.toExponential(1)} ${r.ms.toFixed(0)}ms`).join(' | '));
	}
	expect(external, '외부 요청').toEqual([]);
	expect(consoleErrors.filter((e) => !e.includes('favicon'))).toEqual([]);
});

test('이어서 계산(KV 캐시) 결과 == 처음부터 계산 결과', async ({ page }) => {
	const external = await blockExternal(page);
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	await page.evaluate(() => (window as any).__diag.load({ fold: false, threads: 1 }));
	for (const p of ['용호는 새 컴퓨터를 샀다. 집에 들어와 그것을', '달면 삼키고 쓰면']) {
		const r = await page.evaluate((p) => (window as any).__diag.incrementalCheck(p, 3), p);
		console.log(p, JSON.stringify(r));
		expect(r.maxLogit).toBeLessThan(1e-3);
		expect(r.maxAttn).toBeLessThan(1e-4);
	}
	expect(external).toEqual([]);
});
