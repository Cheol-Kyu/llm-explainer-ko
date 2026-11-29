import { expect, test } from '@playwright/test';
import { blockExternal } from './helpers';

test.describe.configure({ mode: 'serial' });

test('일시정지 → 재개 → 캐시 재사용, 이전 버전 캐시 삭제', async ({ page }) => {
	await blockExternal(page);
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	await page.evaluate(async () => {
		await caches.open('kogpt2-explainer-model-0.9.0'); // 이전 버전 흉내
		await (window as any).__diag.mm.clearCache();
	});

	// 다운로드 중 일시정지
	const paused = await page.evaluate(async () => {
		const d = (window as any).__diag;
		const p = d.load();
		await new Promise<void>((r) => {
			const off = d.mm.onProgress((x: any) => { if (x.cachedChunks >= 3) { off(); r(); } });
		});
		d.mm.pause();
		await p;
		return d.mm.state;
	});
	expect(paused).toBe('paused');
	const partial = await page.evaluate(() => (window as any).__diag.mm.cacheStatus());
	expect(partial.cachedChunks).toBeGreaterThanOrEqual(3);
	expect(partial.complete).toBe(false);

	// 재개 → 완료
	await page.evaluate(() => (window as any).__diag.load({ fold: true, threads: 1 }));
	const full = await page.evaluate(() => (window as any).__diag.mm.cacheStatus());
	expect(full.complete).toBe(true);
	expect(await page.evaluate(() => caches.keys())).not.toContain('kogpt2-explainer-model-0.9.0');

	// 새로고침 후에는 다시 받지 않는다(청크 요청 0건)
	const chunkRequests: string[] = [];
	page.on('request', (r) => r.url().includes('.onnx.part') && chunkRequests.push(r.url()));
	await page.reload();
	await page.waitForFunction(() => (window as any).__diag);
	await page.evaluate(() => (window as any).__diag.load({ fold: true, threads: 1 }));
	await expect(page.getByTestId('progress')).toContainText('저장된 모델 사용');
	expect(chunkRequests).toEqual([]);
});

test('손상된 모델 조각은 SHA-256 검증에서 거부된다', async ({ page }) => {
	await blockExternal(page);
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	await page.evaluate(() => (window as any).__diag.mm.clearCache());
	await page.route('**/*.onnx.part05', async (route) => {
		const res = await route.fetch();
		const body = Buffer.from(await res.body());
		body[1234] ^= 0xff;
		await route.fulfill({ response: res, body });
	});
	const err = await page.evaluate(() => (window as any).__diag.load().then(() => 'ok', (e: Error) => e.message));
	expect(err).toContain('손상');
	await expect(page.getByRole('alert')).toContainText('손상');
});

test('단어 수준 토큰화와 BPE 가 교재 결과와 일치 (브라우저)', async ({ page }) => {
	await blockExternal(page);
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	const words = await page.evaluate(() => (window as any).__diag.textToWordSequence('여름 벌레에게 얼음을 이야기 할 수 없다는 하충어빙'));
	expect(words).toEqual(['여름', '벌레에게', '얼음을', '이야기', '할', '수', '없다는', '하충어빙']);
	const golden = await (await page.request.get('/data/golden.json')).json();
	for (const it of golden.items) {
		const t = await page.evaluate((p) => (window as any).__diag.bpe(p), it.prompt);
		expect(t.ids).toEqual(it.tokenIds);
	}
});
