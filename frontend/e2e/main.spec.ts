import { expect, test, type Page } from '@playwright/test';
import { blockExternal } from './helpers';

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, query = '') {
	const external = await blockExternal(page);
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await page.goto('/' + query);
	await page.waitForFunction(() => (window as any).__app?.ready, null, { timeout: 60_000 });
	return { external, errors };
}

async function noHorizontalScroll(page: Page) {
	const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
	expect(sw, '가로 스크롤 없음').toBeLessThanOrEqual(iw);
}

test('수용 기준 7: 모델 없이 사전 계산 모드로 교재 예문 흐름(다음 토큰 4회) → 범위 끝 안내 → 예문 밖 입력은 규칙 기반', async ({ page }) => {
	await page.route('**/*.onnx.part*', (r) => r.abort()); // 모델을 받을 수 없는 상황
	const { external, errors } = await open(page);
	const badge = page.getByTestId('mode-badge');
	await expect(badge).toHaveAttribute('data-mode', 'preset');
	await expect(badge).toContainText('사전 계산 모드');
	await noHorizontalScroll(page);

	// 셀프어텐션 예문 + 추천 헤드: '그것을' → '컴퓨터를' 이 가장 굵다
	await page.getByTestId('preset-select').selectOption('attn-1');
	await expect(page.getByTestId('token-chip').last()).toHaveText('␣그것을');
	await page.getByTestId('rec-head').click();
	const arcs = page.getByTestId('focus-arc');
	const weights = await arcs.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-weight'))));
	const chips = await page.getByTestId('token-chip').allTextContents();
	const best = weights.indexOf(Math.max(...weights.slice(1))); // 첫 토큰(쉼표 자리) 제외
	expect(chips[best]).toBe('␣컴퓨터를');

	// 생성 4회(미리 계산한 범위 = 깊이 4)
	for (let i = 1; i <= 4; i++) {
		await page.getByTestId('generate').click();
		await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(i);
		await expect(badge).toHaveAttribute('data-mode', 'preset');
	}
	await expect(page.getByTestId('notice')).toContainText('미리 계산된 범위를 다 봤어요');
	await expect(page.getByTestId('generate')).toBeEnabled();
	await page.getByTestId('generate').click(); // 범위 끝: 더 만들지 않음
	await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(4);

	// 사전 계산에 없는 문장 → 규칙 기반 모드, 어텐션·임베딩은 흉내 내지 않고 안내
	await page.getByTestId('input').fill('오늘 급식 메뉴는');
	await page.getByTestId('input').press('Enter');
	await expect(badge).toHaveAttribute('data-mode', 'rule');
	await expect(page.getByTestId('unavailable-attention')).toContainText('실시간 모드에서만 볼 수 있어요');
	await expect(page.getByTestId('unavailable-embedding')).toBeVisible();
	await expect(page.getByTestId('rule-label')).toContainText('LLM 아님');
	await expect(page.locator('[role=status]').filter({ hasText: '규칙 기반 모드로 바뀌었어요' })).toBeVisible();
	await page.getByTestId('generate').click();
	await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(1);
	// 교재 예문으로 돌아가는 버튼
	await page.getByTestId('unavailable-attention').getByRole('button', { name: '교재 예문으로 보기' }).click();
	await expect(badge).toHaveAttribute('data-mode', 'preset');
	await noHorizontalScroll(page);

	expect(external).toEqual([]);
	expect(errors).toEqual([]);
});

test('수용 기준 6: 온도를 바꾸면 100ms 안에 확률 막대가 바뀐다', async ({ page }) => {
	await page.route('**/*.onnx.part*', (r) => r.abort());
	await open(page);
	const times = await page.evaluate(async () => {
		const out: number[] = [];
		const slider = document.querySelector('[data-testid=temperature]') as HTMLInputElement;
		for (const v of ['0.3', '1.5', '0.8', '2', '0.1']) {
			const first = document.querySelector('[data-testid=prob-value]')!;
			const before = first.textContent;
			const t0 = performance.now();
			const done = new Promise<number>((res) => {
				const mo = new MutationObserver(() => {
					if (document.querySelector('[data-testid=prob-value]')!.textContent !== before) {
						mo.disconnect();
						res(performance.now() - t0);
					}
				});
				mo.observe(document.querySelector('[data-testid=prob-list]')!, { subtree: true, characterData: true, childList: true });
			});
			slider.value = v;
			slider.dispatchEvent(new Event('input', { bubbles: true }));
			out.push(await done);
		}
		return out;
	});
	console.log('온도 → 막대 갱신(ms):', times.map((t) => t.toFixed(1)).join(', '));
	for (const t of times) expect(t).toBeLessThan(100);
});

test('수용 기준 10: 금칙 후보는 ■■로 가리고 뽑히지 않는다(서버가 없으면 내장 목록)', async ({ page }) => {
	await page.route('**/*.onnx.part*', (r) => r.abort());
	await open(page);
	const src = await page.evaluate(() => (window as any).__app.blockedSource);
	expect(src).toBe(process.env.E2E_BASE_URL ? 'server' : 'builtin');

	// 지금 1위 후보를 금칙어로 지정
	const top = (await page.getByTestId('prob-row').first().locator('span').first().textContent())!.replace(/^␣/, '').replace('⏎', '\n');
	await page.evaluate((w) => (window as any).__app.setBlockedWords([w.trim()]), top);
	const first = page.getByTestId('prob-row').first();
	await expect(first).toHaveAttribute('data-blocked', 'true');
	await expect(first).toContainText('■■');
	// 가장 높은 확률만 선택해도 가린 후보는 뽑히지 않는다
	await page.getByText('가장 높은 확률만 선택').click();
	await page.getByTestId('generate').click();
	await expect(page.getByTestId('picked')).not.toHaveText(top);
});

test('실시간 모드: 모델을 받으면 자동 전환, 자유 입력의 어텐션·확률·생성(+심화 3단계)', async ({ page }) => {
	const { external, errors } = await open(page);
	const badge = page.getByTestId('mode-badge');
	await expect(badge).toHaveAttribute('data-mode', 'live', { timeout: 120_000 });
	await page.getByTestId('input').fill('용호는 새 컴퓨터를 샀다. 집에 들어와 그것을');
	await page.getByTestId('input').press('Enter');
	await expect(page.getByTestId('token-chip').last()).toHaveText('␣그것을');
	await expect(page.getByTestId('attention-view')).toBeVisible();
	await page.getByTestId('rec-head').click();
	await page.getByTestId('seed').check();
	for (let i = 1; i <= 3; i++) {
		await page.getByTestId('generate').click();
		await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(i);
	}
	await expect(page.getByTestId('history')).toContainText('실시간 모드');
	await expect(badge).toHaveAttribute('data-mode', 'live');
	// 심화 보기: 1층 계산 3단계(점수 → 가리기 → 소프트맥스)
	await page.getByTestId('advanced').check();
	await page.locator('[data-col=attention] h2 button').first().click();
	await expect(page.getByTestId('l0-steps')).toBeVisible();
	await expect(page.getByTestId('l0-steps').locator('figcaption')).toHaveText(['① 점수', '② 가리기(마스킹)', '③ 소프트맥스(어텐션)']);
	await noHorizontalScroll(page);
	expect(external).toEqual([]);
	expect(errors).toEqual([]);
});

test('키보드로 조작: 탭 이동 후 Enter 로 생성', async ({ page }) => {
	await page.route('**/*.onnx.part*', (r) => r.abort());
	await open(page);
	await page.getByTestId('generate').focus();
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(1);
	await page.locator('[data-col=tokenize] h2 button').first().focus();
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('tokenize-compare')).toBeVisible();
});
