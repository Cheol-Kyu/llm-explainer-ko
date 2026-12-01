import { expect, test, type Page } from '@playwright/test';
import { blockExternal } from './helpers';

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, path: string) {
	const external = await blockExternal(page);
	await page.route('**/*.onnx.part*', (r) => r.abort()); // 사전 계산·규칙 기반으로 검사(모델 없이 동작해야 함)
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await page.goto(path);
	await page.waitForFunction(() => (window as any).__app?.ready, null, { timeout: 60_000 });
	return { external, errors };
}
const noHScroll = async (page: Page) => {
	const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
	expect(sw).toBeLessThanOrEqual(iw);
};

test('교과서 패널: 절을 넘기면 해당 열이 펼쳐지고 강조된다', async ({ page }) => {
	const { external, errors } = await open(page, '/');
	await expect(page.getByTestId('textbook')).toBeVisible();
	await expect(page.getByTestId('tb-page')).toContainText('대규모 언어 모델 이해하기');
	await expect(page.getByTestId('preprocess')).toHaveText('The cat sat on the mat');
	await page.getByRole('button', { name: '다음 단계' }).click();
	await expect(page.getByTestId('preprocess')).toHaveText('the cat sat on the mat');

	await page.getByTestId('tb-next').click(); // 2절
	await expect(page.locator('[data-col=tokenize]')).toHaveAttribute('data-highlight', 'true');
	await expect(page.getByTestId('tokenize-compare')).toBeVisible();
	await expect(page.getByTestId('token-chip').first()).toHaveText('␣여름');

	await page.getByTestId('tb-tab-4').click(); // 4절: 셀프어텐션 예문 + 추천 헤드 + 어절 단위
	await expect(page.locator('[data-col=attention]')).toHaveAttribute('data-highlight', 'true');
	await expect(page.getByTestId('token-chip').last()).toHaveText('␣그것을');
	await expect(page.getByTestId('head')).toHaveValue('0');
	await expect(page.getByTestId('layer')).toHaveValue('4');
	await expect(page.locator('[data-col=tokenize]')).toHaveAttribute('data-highlight', 'false');

	await page.getByTestId('tb-tab-5').click();
	await expect(page.getByTestId('token-chip').last()).toHaveText('␣쓰면');
	await expect(page.locator('[data-col=probability]')).toHaveAttribute('data-highlight', 'true');
	await noHScroll(page);

	await page.getByRole('button', { name: '교과서 접기' }).click();
	await expect(page.getByTestId('tb-open')).toBeVisible();
	await expect(page.locator('[data-col=probability]')).toHaveAttribute('data-highlight', 'false');
	expect(external).toEqual([]);
	expect(errors).toEqual([]);
});

test('실험실 A: 단어 수준 = 교재 Keras 결과, BPE 비교, 벌레가/는/를', async ({ page }) => {
	const { external } = await open(page, '/lab/a');
	await expect(page.getByTestId('lab-a-word-count')).toHaveText('8');
	await expect(page.getByTestId('lab-a-same')).toContainText('교재 코드와 같은 결과');
	await expect(page.getByTestId('lab-a-bpe-count')).toHaveText('13');
	await page.getByTestId('lab-a-bug').click();
	await expect(page.getByTestId('lab-a-bug-table').locator('tbody tr')).toHaveCount(3);
	await page.getByTestId('lab-a-input').fill('여름 벌레에게는 얼음을 말해줄 수 없다는 하충어빙');
	await expect(page.getByTestId('lab-a-word-count')).toHaveText('7'); // 여름·벌레에게는·얼음을·말해줄·수·없다는·하충어빙
	await noHScroll(page);
	expect(external).toEqual([]);
});

test('실험실 B: 두 방법 지도, 코사인 = 실제 계산값, 교재 값은 다른 모델로 표시', async ({ page }) => {
	await open(page, '/lab/b');
	const data = await (await page.request.get('/data/embedding-map.json')).json();
	const i = data.words.indexOf('강아지'), j = data.words.indexOf('고양이');
	await expect(page.getByTestId('cos-value')).toHaveText(data.methods.A.cosine[i][j].toFixed(3));
	await page.getByTestId('map-b').click();
	await expect(page.getByTestId('map-desc')).toContainText('마지막 출력');
	await expect(page.getByTestId('cos-value')).toHaveText(data.methods.B.cosine[i][j].toFixed(3));
	await expect(page.getByTestId('map-point')).toHaveCount(data.words.length);
	await expect(page.getByTestId('textbook-note')).toContainText('다른 모델');
	// 모델 없이 자유 입력 문장 비교 → 실시간 모드에서만 가능하다고 안내
	await page.getByTestId('free-compare').click();
	await expect(page.getByTestId('free-msg')).toContainText('실시간 모드에서만');
	await noHScroll(page);
});

test("실험실 C: 예측 → 모델의 주목(추천 헤드는 '컴퓨터를'/'소설책을'), 헤드마다 다름", async ({ page }) => {
	await open(page, '/lab/c');
	await page.getByTestId('guess-word').nth(2).click(); // 컴퓨터를
	await page.getByTestId('reveal').click();
	await expect(page.getByTestId('c-result')).toContainText('컴퓨터를에 가장 많이 주목');
	await expect(page.getByTestId('c-result')).toContainText('같아요');
	await expect(page.getByTestId('c-heads')).toContainText('헤드마다 주목하는 관계가 달라요');
	// 다른 헤드로 바꾸면 결과가 달라질 수 있다
	await page.getByTestId('c-head').selectOption('avg');
	await expect(page.getByTestId('c-result')).toContainText('가장 많이 주목');
	await page.getByTestId('ex-2').click();
	await page.getByTestId('guess-word').nth(2).click();
	await page.getByTestId('reveal').click();
	await expect(page.getByTestId('c-result')).toContainText('소설책을에 가장 많이 주목');
	await noHScroll(page);
});

test('수용 기준 8 · 실험실 D: 교재 결과 학교에 0.75 / 도서관에 0.25 재현', async ({ page }) => {
	await open(page, '/lab/d');
	await expect(page.getByTestId('d-py')).toHaveText("{'학교에': 0.75, '도서관에': 0.25}");
	await expect(page.getByTestId('d-prob')).toHaveText(['0.75', '0.25']);
	await page.getByTestId('d-make').click();
	await expect(page.getByTestId('d-pairs').locator('li')).toHaveCount(10, { timeout: 5000 });
	await page.getByTestId('d-add-input').fill('나는 학교에 뛰어간다');
	await page.getByTestId('d-add').click();
	await expect(page.getByTestId('d-prob')).toHaveText(['0.80', '0.20']);
	await noHScroll(page);
});

test('실험실 E: 교재 표 온도 적용, 실제 KoGPT2(두 단계 뱉는다), 100번 뽑기', async ({ page }) => {
	await open(page, '/lab/e');
	await expect(page.getByTestId('e-book-p')).toHaveText(['0.29', '0.50', '0.01', '0.20']);
	await page.getByTestId('e-temp').fill('0.3');
	const low = (await page.getByTestId('e-book-p').allTextContents()).map(Number);
	expect(low[1]).toBeGreaterThan(0.8); // 낮은 온도 → 가장 높은 후보에 몰림
	await expect(page.getByTestId('e-two-step')).toContainText("'뱉'이 8");
	// 같은 시드 → 같은 히스토그램
	await page.getByLabel('수업용 시드 고정').check();
	await page.getByTestId('e-draw').click();
	await page.getByTestId('e-draw').click();
	const runs = page.getByTestId('e-run');
	await expect(runs).toHaveCount(2);
	const a = await runs.nth(0).getByTestId('e-count').allTextContents();
	const b = await runs.nth(1).getByTestId('e-count').allTextContents();
	expect(a).toEqual(b);
	expect(a.map(Number).reduce((x, y) => x + y, 0)).toBe(100);
	await page.getByTestId('e-model').click();
	await page.getByTestId('e-temp').fill('1');
	await page.getByTestId('e-draw').click();
	const c = (await runs.nth(2).getByTestId('e-count').allTextContents()).map(Number);
	expect(c.reduce((x, y) => x + y, 0)).toBe(100);
	await noHScroll(page);
});

test('활동 응답: 학급 세션이 없으면 이 브라우저에만 임시 저장', async ({ page }) => {
	test.skip(!!process.env.E2E_BASE_URL, '서버가 있을 때는 아래 시험에서 확인');
	await open(page, '/lab/c');
	const box = page.getByTestId('activity-A4-3');
	await box.locator('textarea').fill('관계를 봐야 그것이 무엇인지 알 수 있다');
	await box.getByRole('button', { name: '제출' }).click();
	await expect(box.getByRole('status')).toContainText('이 브라우저에만');
});

test('학생 입장 → 예문 → 생성 3회 → 실험실 C 응답 제출 → 교사 API 로 확인(서버 필요)', async ({ page, request }) => {
	test.skip(!process.env.E2E_BASE_URL, 'Spring 서버(E2E_BASE_URL) 필요');
	const cls = await (await request.post('/api/classes', { data: { name: 'E2E반', teacherPin: '7777' } })).json();
	const { external } = await open(page, '/');
	await page.getByTestId('join-open').click();
	await page.getByTestId('join-code').fill(cls.code);
	await page.getByTestId('join-nick').fill('하늘');
	await page.getByTestId('join-submit').click();
	await expect(page.getByTestId('joined')).toContainText('하늘');
	await page.getByTestId('preset-select').selectOption('gen-2');
	for (let i = 1; i <= 3; i++) {
		await page.getByTestId('generate').click();
		await expect(page.getByTestId('history').locator('tbody tr')).toHaveCount(i);
	}
	await page.goto('/lab/c');
	await page.waitForFunction(() => (window as any).__app?.ready);
	await expect(page.getByTestId('joined')).toContainText('하늘'); // 탭 안에서 세션 유지
	const box = page.getByTestId('activity-A4-1');
	await box.locator('label').filter({ hasText: /^소설책을$/ }).click();
	await box.getByRole('button', { name: '제출' }).click();
	await expect(box.getByRole('status')).toHaveText('제출했어요.');
	const rows = await (await request.get(`/api/teacher/classes/${cls.code}/responses`, { headers: { 'X-Teacher-Token': cls.teacherToken } })).json();
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({ nickname: '하늘', activityCode: 'A4-1', answerText: '소설책을', runMode: 'PRESET' });
	expect(external).toEqual([]);
});
