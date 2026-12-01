import { expect, test, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import { blockExternal } from './helpers';

// 교사 화면 흐름(Spring 서버 필요: E2E_BASE_URL)
test.skip(!process.env.E2E_BASE_URL, 'Spring 서버(E2E_BASE_URL) 필요');
test.use({ viewport: { width: 1366, height: 768 } });

async function studentPage(browser: Browser) {
	const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, baseURL: process.env.E2E_BASE_URL });
	const page = await ctx.newPage();
	const external = await blockExternal(page);
	await page.route('**/*.onnx.part*', (r) => r.abort());
	return { page, external, ctx };
}
async function ready(page: Page) {
	await page.waitForFunction(() => (window as any).__app?.ready, null, { timeout: 60_000 });
}

test('수용 기준 9: 교사 학급 발급 → 학생 입장 → 예문 → 생성 3회 → 실험실 C 응답 → 교사 화면 확인·CSV', async ({ page, browser }) => {
	const tExternal = await blockExternal(page);
	// 교사: 학급 코드 발급
	await page.goto('/teacher');
	await page.getByTestId('t-create-name').fill('2학년 3반 정보');
	await page.getByTestId('t-create-pin').fill('482193');
	await page.getByTestId('t-create').click();
	await expect(page.getByTestId('t-class')).toContainText('학급 코드');
	const code = (await page.getByTestId('t-class').locator('strong').textContent())!.trim();
	expect(code).toMatch(/^[A-Z2-9]{6}$/);

	// 학생(다른 브라우저 컨텍스트)
	const s = await studentPage(browser);
	await s.page.goto('/');
	await ready(s.page);
	await s.page.getByTestId('join-open').click();
	await s.page.getByTestId('join-code').fill(code.toLowerCase());
	await s.page.getByTestId('join-nick').fill('푸른별');
	await s.page.getByTestId('join-submit').click();
	await expect(s.page.getByTestId('joined')).toContainText('푸른별');
	await s.page.getByTestId('preset-select').selectOption('attn-1');
	for (let i = 1; i <= 3; i++) {
		await s.page.getByTestId('generate').click();
		await expect(s.page.getByTestId('history').locator('tbody tr')).toHaveCount(i);
	}
	await s.page.getByRole('link', { name: 'C', exact: true }).click();
	await ready(s.page);
	await s.page.getByTestId('guess-word').nth(2).click();
	await s.page.getByTestId('reveal').click();
	const box = s.page.getByTestId('activity-A4-3');
	await box.locator('textarea').fill('앞 문장의 컴퓨터와 관계를 봐야 그것이 무엇인지 알 수 있어요');
	await box.getByRole('button', { name: '제출' }).click();
	await expect(box.getByRole('status')).toHaveText('제출했어요.');

	// 교사: 응답 확인(닉네임만), CSV
	await page.getByTestId('t-refresh').click();
	const group = page.getByTestId('t-group-A4-3');
	await expect(group).toContainText('푸른별');
	await expect(group).toContainText('컴퓨터와 관계');
	const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('t-csv').click()]);
	const csv = fs.readFileSync((await dl.path())!, 'utf8');
	expect(csv.startsWith('﻿닉네임,')).toBe(true);
	expect(csv).toContain('"푸른별"');
	expect(s.external).toEqual([]);
	expect(tExternal).toEqual([]);
	await s.ctx.close();
});

test('교사 설정 → 학생 화면: 규칙 기반 고정, 공개할 절, 시드 고정 / 금칙어 추가 → ■■', async ({ page, browser }) => {
	await page.goto('/teacher');
	await page.getByTestId('t-create-name').fill('설정반');
	await page.getByTestId('t-create-pin').fill('1357');
	await page.getByTestId('t-create').click();
	const code = (await page.getByTestId('t-class').locator('strong').textContent())!.trim();

	await page.getByTestId('t-tab-settings').click();
	await page.getByTestId('t-mode-RULE').check();
	await page.getByLabel('2. 토큰화 전처리').uncheck();
	await page.getByTestId('t-seed').check();
	await page.getByTestId('t-save').click();
	await expect(page.getByRole('status')).toContainText('설정을 저장했어요');

	const s = await studentPage(browser);
	await s.page.goto('/');
	await ready(s.page);
	await s.page.getByTestId('join-open').click();
	await s.page.getByTestId('join-code').fill(code);
	await s.page.getByTestId('join-nick').fill('설정확인');
	await s.page.getByTestId('join-submit').click();
	await expect(s.page.getByTestId('mode-badge')).toHaveAttribute('data-mode', 'rule');
	await expect(s.page.getByTestId('tb-tab-2')).toHaveCount(0);
	await expect(s.page.getByTestId('tb-tab-3')).toBeVisible();
	await expect(s.page.getByTestId('seed')).toBeChecked();
	// 새로고침해도 학급 설정 유지
	await s.page.reload();
	await ready(s.page);
	await expect(s.page.getByTestId('mode-badge')).toHaveAttribute('data-mode', 'rule');

	// 금칙어: 사전 계산 모드 학생 화면의 1위 후보를 교사가 금칙어로 추가
	await page.getByTestId('t-tab-settings').click();
	await page.getByTestId('t-mode-AUTO').check();
	await page.getByTestId('t-save').click();
	const s2 = await studentPage(browser);
	await s2.page.goto('/');
	await ready(s2.page);
	const top = (await s2.page.getByTestId('prob-row').first().locator('span').first().textContent())!.replace(/^␣/, '').replace('⏎', '').trim();
	await page.getByTestId('t-tab-words').click();
	await page.getByTestId('t-word-input').fill(top);
	await page.getByTestId('t-word-add').click();
	await expect(page.getByTestId('t-words')).toContainText(top);
	await s2.page.reload();
	await ready(s2.page);
	expect(await s2.page.evaluate(() => (window as any).__app.blockedSource)).toBe('server');
	await expect(s2.page.getByTestId('prob-row').first()).toHaveAttribute('data-blocked', 'true');
	await expect(s2.page.getByTestId('prob-row').first()).toContainText('■■');
	// 정리: 추가한 금칙어 삭제
	page.once('dialog', (d) => d.accept());
	await page.getByTestId('t-words').locator('li').filter({ hasText: top }).getByRole('button', { name: '삭제' }).click();
	await expect(page.getByTestId('t-words')).not.toContainText(top);
	await s.ctx.close();
	await s2.ctx.close();
});

test('교사 로그인(틀린 PIN 거절) · 수업 준비 탭 · 모델 미리 받기 페이지', async ({ page, request }) => {
	const cls = await (await request.post('/api/classes', { data: { name: '로그인반', teacherPin: '2468' } })).json();
	await page.goto('/teacher');
	await page.getByTestId('t-login-code').fill(cls.code);
	await page.getByTestId('t-login-pin').fill('0000');
	await page.getByTestId('t-login').click();
	await expect(page.getByRole('alert')).toContainText('PIN');
	await page.getByTestId('t-login-pin').fill('2468');
	await page.getByTestId('t-login').click();
	await expect(page.getByTestId('t-class')).toContainText(cls.code);
	await page.getByTestId('t-tab-prepare').click();
	await expect(page.getByRole('main').getByRole('link', { name: '모델 미리 받기' })).toBeVisible();

	// 미리 받기: 실제로 받고 저장 → 완료 표시, 집계 1건
	await page.goto('/prefetch');
	await page.waitForFunction(() => (window as any).__app?.ready);
	await page.getByTestId('pf-start').click();
	await expect(page.getByTestId('pf-state')).toContainText('받기 완료', { timeout: 120_000 });
	await page.goto('/teacher');
	await page.getByTestId('t-tab-prepare').click();
	await expect(page.getByTestId('t-stats')).toContainText('성공');
});
