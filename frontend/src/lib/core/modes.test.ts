import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { capabilities, decideMode, ModeController } from './modeController';
import { countsToProbs, makePairs, nextWordCounts, RuleModel, type NgramData } from './ruleModel';
import { PresetStore } from '../data/presetStore';
import { softmaxWithTemperature, topK } from './probability';

describe('실행 모드 결정 (PROMPT 5-2 표)', () => {
	const cases: [Parameters<typeof decideMode>[0], string][] = [
		[{ teacher: 'AUTO', modelReady: true, inPreset: false }, 'live'],
		[{ teacher: 'AUTO', modelReady: true, inPreset: true }, 'live'],
		[{ teacher: 'AUTO', modelReady: false, inPreset: true }, 'preset'],
		[{ teacher: 'AUTO', modelReady: false, inPreset: false }, 'rule'],
		[{ teacher: 'PRESET', modelReady: true, inPreset: true }, 'preset'],
		[{ teacher: 'PRESET', modelReady: true, inPreset: false }, 'rule'],
		[{ teacher: 'RULE', modelReady: true, inPreset: true }, 'rule']
	];
	for (const [inp, want] of cases) it(`${JSON.stringify(inp)} → ${want}`, () => expect(decideMode(inp)).toBe(want));

	it('규칙 기반 모드는 어텐션·임베딩 값·모델 확률을 흉내 내지 않는다', () => {
		const c = capabilities('rule');
		expect(c.attention).toBe(false);
		expect(c.embeddingValues).toBe(false);
		expect(c.modelProbabilities).toBe(false);
		expect(c.tokenize).toBe(true);
	});

	it('모드가 바뀔 때만 알림', () => {
		const mc = new ModeController();
		const seen: string[] = [];
		mc.onChange((c) => seen.push(c.to));
		mc.update({ modelReady: false, inPreset: true });
		mc.update({ inPreset: true });
		mc.update({ inPreset: false });
		mc.update({ modelReady: true });
		expect(seen).toEqual(['preset', 'rule', 'live']);
	});
});

describe('실험실 D: 교재 151쪽 Counter 재현', () => {
	const S = ['나는 학교에 간다', '나는 학교에 공부하러 간다', '나는 학교에 친구를 만난다', '나는 도서관에 간다'];
	it("'나는' 다음: 학교에 0.75 / 도서관에 0.25", () => {
		const r = nextWordCounts(S, '나는');
		expect(r.map((x) => [x.word, x.prob])).toEqual([['학교에', 0.75], ['도서관에', 0.25]]);
	});
	it('문제·정답 쌍이 데이터에서 자동으로 만들어진다(자기지도학습)', () => {
		const p = makePairs(S);
		expect(p.length).toBe(2 + 3 + 3 + 2);
		expect(p[0]).toEqual({ prev: '나는', next: '학교에', sentence: 0 });
	});
	it('countsToProbs 합 = 1', () => {
		expect(countsToProbs([['a', 3], ['b', 1]]).reduce((s, x) => s + x.prob, 0)).toBeCloseTo(1);
	});
});

describe('규칙 기반 모델(n-gram) 뒤로 물러나기', () => {
	const data: NgramData = {
		kind: 'word-ngram', llm: false, source: 't',
		vocab: ['나는', '학교에', '간다', '도서관에', '공부하러'],
		uni: [[0, 10], [1, 5]],
		bi: { '0': [[1, 3], [3, 1]], '1': [[2, 2], [4, 1]] },
		tri: { '0,1': [[4, 1]] }
	};
	const m = new RuleModel(data);
	it('trigram 우선', () => expect(m.predict('나는 학교에').level).toBe('trigram'));
	it('없으면 bigram', () => {
		const r = m.predict('그래서 나는');
		expect(r.level).toBe('bigram');
		expect(r.candidates[0]).toMatchObject({ word: '학교에', prob: 0.75 });
	});
	it('문장부호 무시', () => expect(m.predict('그래서 나는.').level).toBe('bigram'));
	it('모르는 어절이면 unigram', () => expect(m.predict('외계인').level).toBe('unigram'));
});

// 사전 계산 파일이 있을 때만(artifacts 는 model-tools 로 만든다)
const DATA = new URL('../../../../artifacts/data/', import.meta.url);
const hasPresets = existsSync(new URL('presets/index.json', DATA));
describe.skipIf(!hasPresets)('사전 계산 결과 (artifacts/data/presets)', () => {
	const fileFetch = (async (u: string) => {
		const p = new URL(u.replace(/^\/data\//, ''), DATA);
		return new Response(readFileSync(p));
	}) as unknown as typeof fetch;
	const store = new PresetStore('/data', fileFetch);
	const golden = JSON.parse(readFileSync(new URL('../../../tests/fixtures/golden.json', import.meta.url), 'utf8'));

	it('루트 점수의 상위 10개 = 골든(같은 양자화 모델)', async () => {
		for (const g of golden.items) {
			const item = await store.findByPrompt(g.prompt);
			expect(item, g.prompt).not.toBeNull();
			const v = (await store.get(item!.id)).view(0);
			expect(v.ids).toEqual(g.tokenIds);
			expect(v.scores.exact).toBe(true);
			const top = topK(softmaxWithTemperature(v.scores.values, 1), 10);
			expect(top.map((c) => c.id)).toEqual(g.top10.map((c: { id: number }) => c.id));
		}
	});

	it('생성 트리: 깊이 4까지 따라가며 장면을 만들 수 있고, 앞 행은 바뀌지 않는다', async () => {
		const p = await store.get('gen-1');
		let v = p.view(0);
		const T0 = v.T;
		const rootAvgRow0 = v.attnHeadAvg.slice(0, T0); // 0층 첫 행
		for (let d = 1; d <= 4; d++) {
			expect(v.children.length).toBeGreaterThan(0);
			v = p.view(v.children[0].nodeIndex);
			expect(v.depth).toBe(d);
			expect(v.T).toBe(T0 + d);
			expect(v.scores.exact).toBe(false);
			expect(v.scores.ids!.length).toBe(200);
			expect(Array.from(v.attnHeadAvg.slice(0, T0))).toEqual(Array.from(rootAvgRow0));
			// 각 행의 헤드 평균 어텐션 합 ≈ 1 (소수 3자리 반올림 오차)
			const l = 11, q = v.T - 1;
			let s = 0;
			for (let k = 0; k < v.T; k++) s += v.attnHeadAvg[(l * v.T + q) * v.T + k];
			expect(Math.abs(s - 1)).toBeLessThan(0.02);
		}
		expect(v.children.length).toBe(0); // 미리 계산한 범위 끝
		expect(await store.resolveIds(v.ids)).not.toBeNull();
		expect(await store.resolveIds([...v.ids, 5])).toBeNull();
	});

	it('셀프어텐션 예문에는 추천 헤드 3개', async () => {
		for (const id of ['attn-1', 'attn-2']) expect((await store.get(id)).view(0).recommendedHeads.length).toBe(3);
	});
});
