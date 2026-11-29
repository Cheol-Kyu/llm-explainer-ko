import { expect, test } from '@playwright/test';
import { blockExternal } from './helpers';

test('모델 청크를 막으면: 사전 계산 모드로 교재 예문 + 다음 토큰 4회, 예문 밖 입력은 규칙 기반', async ({ page }) => {
	await blockExternal(page);
	await page.route('**/*.onnx.part*', (r) => r.abort()); // 모델을 받을 수 없는 상황
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	const r = await page.evaluate(async () => {
		const d = (window as any).__diag;
		const loadErr = await d.load().then(() => null, (e: Error) => e.message);
		const mc = new d.modes.ModeController();
		const modes: string[] = [];
		mc.onChange((c: any) => modes.push(c.to));
		const store = d.modes.store;
		const item = await store.findByPrompt('달면 삼키고 쓰면');
		mc.update({ modelReady: false, inPreset: !!item });
		const p = await store.get(item.id);
		let v = p.view(0);
		const gen: string[] = [];
		for (let i = 0; i < 4; i++) {
			const next = v.children[0];
			v = p.view(next.nodeIndex);
			gen.push(next.tokenId);
		}
		const endOfTree = v.children.length === 0;
		// 사전 계산에 없는 문장
		const inPreset = !!(await store.findByPrompt('오늘 급식 메뉴는'));
		mc.update({ inPreset });
		const rule = await d.modes.RuleModel.load();
		const pred = rule.predict('오늘 급식 메뉴는');
		return { loadErr, modes, gen, endOfTree, mode: mc.mode, predLevel: pred.level, n: pred.candidates.length, llm: rule.data.llm };
	});
	expect(r.loadErr).toBeTruthy();
	expect(r.gen.length).toBe(4);
	expect(r.endOfTree).toBe(true);
	expect(r.modes).toEqual(['preset', 'rule']);
	expect(r.mode).toBe('rule');
	expect(r.llm).toBe(false);
	expect(r.n).toBeGreaterThan(0);
});

test('사전 계산 값 = 실시간 값 (루트와 트리 노드)', async ({ page }) => {
	await blockExternal(page);
	await page.goto('/diagnostics');
	await page.waitForFunction(() => (window as any).__diag);
	await page.evaluate(() => (window as any).__diag.load({ fold: false, threads: 1 }));
	const r = await page.evaluate(async () => {
		const d = (window as any).__diag;
		const out: any[] = [];
		for (const id of ['gen-1', 'attn-1']) {
			const p = await d.modes.store.get(id);
			let v = p.view(0);
			for (let depth = 0; depth <= 2; depth++) {
				const live = await d.live(v.ids);
				let maxScore = 0;
				if (v.scores.exact) for (let i = 0; i < 51200; i++) maxScore = Math.max(maxScore, Math.abs(live.logitsLast[i] - v.scores.values[i]));
				else v.scores.ids.forEach((tid: number, j: number) => (maxScore = Math.max(maxScore, Math.abs(live.logitsLast[tid] - v.scores.values[j]))));
				// 헤드 평균 어텐션(마지막 행, 11층) 비교
				const T = v.T, L = 11;
				let maxAttn = 0;
				for (let k = 0; k < T; k++) {
					let s = 0;
					for (let h = 0; h < 12; h++) s += live.attn[((L * 12 + h) * T + T - 1) * T + k];
					maxAttn = Math.max(maxAttn, Math.abs(s / 12 - v.attnHeadAvg[(L * T + T - 1) * T + k]));
				}
				out.push({ id, depth, maxScore, maxAttn });
				if (!v.children.length) break;
				v = p.view(v.children[1 % v.children.length].nodeIndex);
			}
		}
		return out;
	});
	console.log(JSON.stringify(r));
	for (const x of r) {
		expect(x.maxScore, JSON.stringify(x)).toBeLessThan(1e-3);
		expect(x.maxAttn, JSON.stringify(x)).toBeLessThan(1.5e-3); // 소수 3자리 저장
	}
});
