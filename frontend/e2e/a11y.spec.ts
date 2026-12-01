import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { blockExternal } from './helpers';

// 접근성 자동 점검(WCAG 2.1 A·AA: 명도 대비, 이름 없는 버튼, 라벨, 키보드 등)
test.use({ viewport: { width: 1366, height: 768 } });
const PAGES = ['/', '/lab/a', '/lab/b', '/lab/c', '/lab/d', '/lab/e', '/teacher', '/prefetch', '/about'];

for (const path of PAGES) {
	test(`접근성: ${path}`, async ({ page }) => {
		await blockExternal(page);
		await page.route('**/*.onnx.part*', (r) => r.abort());
		await page.goto(path);
		if (path !== '/teacher' && path !== '/about') await page.waitForFunction(() => (window as any).__app?.ready, null, { timeout: 60_000 });
		await page.waitForTimeout(600);
		const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
		const v = r.violations.map((x) => `${x.id} (${x.impact}) ×${x.nodes.length}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
		expect(v, v.join('\n')).toEqual([]);
	});
}

test('접근성: 펼친 상태(심화 보기·자세히 보기·실험실 C 결과·수업 진행 모드)', async ({ page }) => {
	await blockExternal(page);
	await page.route('**/*.onnx.part*', (r) => r.abort());
	await page.goto('/?present=1');
	await page.waitForFunction(() => (window as any).__app?.ready);
	await page.getByTestId('advanced').check();
	for (const col of ['tokenize', 'attention', 'probability']) {
		await page.locator(`[data-col=${col}] h2 button`).first().click();
		await page.waitForTimeout(300);
		const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
		expect(r.violations.map((x) => `${col}: ${x.id} ${x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
	}
	await page.goto('/lab/c');
	await page.waitForFunction(() => (window as any).__app?.ready);
	await page.getByTestId('guess-word').nth(2).click();
	await page.getByTestId('reveal').click();
	const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
	expect(r.violations.map((x) => `${x.id} ${x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
