import { expect, test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { blockExternal } from './helpers';

// 성능 측정(수용 기준 5). PERF=1 일 때만 실행. 결과는 ../artifacts/perf/perf.json
// THROTTLE=4 → CDP CPU 스로틀(메인 스레드 + 워커 대상 모두) 로 저사양 기기를 근사한다.
test.skip(!process.env.PERF, 'PERF=1 일 때만');
const RATE = Number(process.env.THROTTLE || 1);

async function throttleAll(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
	// 워커에도 같은 스로틀을 건다(자동 연결된 하위 대상에 메시지 전달)
	await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
	let n = 0;
	cdp.on('Target.attachedToTarget', (e: any) => {
		cdp.send('Target.sendMessageToTarget', {
			sessionId: e.sessionId,
			message: JSON.stringify({ id: ++n, method: 'Emulation.setCPUThrottlingRate', params: { rate: RATE } })
		}).catch(() => {});
	});
}

function rendererMB(): number {
	const ps = execSync('ps -eo rss,args').toString().split('\n').filter((l) => l.includes('--type=renderer'));
	return Math.round(Math.max(...ps.map((l) => Number(l.trim().split(/\s+/)[0]))) / 1024);
}

async function rendererMBNow(page: Page) {
	await page.waitForTimeout(1500); // GC 여유
	return rendererMB();
}

test('캐시된 모델 로딩 · 32토큰 추론 · 탭 메모리', async ({ browser }) => {
	const results: any[] = [];
	for (const cfg of [{ fold: true, threads: 1 }, { fold: false, threads: 1 }, { fold: false, threads: 4 }]) {
		// 설정마다 새 컨텍스트(새 렌더러 프로세스)에서 측정: 1) 첫 로딩으로 캐시 채움 + 메모리  2) 새로고침 후 캐시 로딩 시간
		const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:4173' });
		const page = await ctx.newPage();
		await blockExternal(page);
		await page.goto('/diagnostics');
		await page.waitForFunction(() => (window as any).__diag);
		await page.evaluate((c) => (window as any).__diag.load(c), cfg);
		await page.evaluate(() => (window as any).__diag.benchmark(32, 1));
		const tabMB = await rendererMBNow(page);
		await page.reload();
		await throttleAll(page);
		await page.waitForFunction(() => (window as any).__diag);
		const t0 = Date.now();
		const init = await page.evaluate((c) => (window as any).__diag.load(c), cfg);
		const loadMs = Date.now() - t0;
		const bench = await page.evaluate(() => (window as any).__diag.benchmark(32, 3));
		results.push({ ...cfg, throttle: RATE, cachedLoadMs: loadMs, sessionMs: Math.round(init.createMs), warmupMs: Math.round(init.warmupMs), infer32Ms: Math.round(bench.ms), nextTokenMs: Math.round(bench.nextTokenMs), tabMB });
		console.log(JSON.stringify(results.at(-1)));
		await ctx.close();
	}
	fs.mkdirSync('../artifacts/perf', { recursive: true });
	const f = '../artifacts/perf/perf.json';
	const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
	all[`x${RATE}`] = results;
	fs.writeFileSync(f, JSON.stringify(all, null, 1));
	expect(results.length).toBe(3);
});
