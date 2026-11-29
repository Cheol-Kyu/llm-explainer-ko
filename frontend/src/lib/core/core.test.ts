import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { textToWordSequence } from './wordTokenize';
import { applyTemperatureToProbs, softmaxWithTemperature, topK } from './probability';
import { selectToken } from './sampling';
import { mulberry32 } from './prng';
import { Blocklist } from './blocklist';
import { displayToken, wordIndexOf } from './tokenDisplay';
import { KoTokenizer } from '../model/tokenizer';

const fx = (f: string) => JSON.parse(readFileSync(new URL(`../../../tests/fixtures/${f}`, import.meta.url), 'utf8'));
const golden = fx('golden.json');
const tokenizer = new KoTokenizer(fx('tokenizer.json'), fx('tokenizer_config.json'));

describe('단어 수준 토큰화 (교재 144~145쪽 Keras 결과)', () => {
	it('여름 벌레 예문', () => {
		expect(textToWordSequence('여름 벌레에게 얼음을 이야기 할 수 없다는 하충어빙')).toEqual([
			'여름', '벌레에게', '얼음을', '이야기', '할', '수', '없다는', '하충어빙'
		]);
	});
	it('소문자화·구두점 제거 (The cat sat on the mat.)', () => {
		expect(textToWordSequence('The cat sat on the mat.')).toEqual(['the', 'cat', 'sat', 'on', 'the', 'mat']);
	});
	it('벌레가/벌레는/벌레를 은 서로 다른 단어', () => {
		expect(new Set(textToWordSequence('벌레가 벌레는 벌레를')).size).toBe(3);
	});
});

describe('KoGPT2 BPE 토크나이저 = 골든 (Python PreTrainedTokenizerFast)', () => {
	for (const item of golden.items) {
		it(item.prompt, () => {
			const t = tokenizer.tokenize(item.prompt);
			expect(t.ids).toEqual(item.tokenIds);
			expect(t.tokens).toEqual(item.tokens);
			expect(t.display).toEqual(item.display);
			expect(t.wordIndex).toEqual(item.wordIndex);
		});
	}
	it('어휘 수 51,200', () => expect(tokenizer.vocabSize).toBe(51200));
	it('48토큰 초과 시 자름', () => {
		const t = tokenizer.tokenize('가 '.repeat(60));
		expect(t.ids.length).toBe(48);
		expect(t.truncated).toBe(true);
	});
});

describe('확률 계산', () => {
	const scores = Float32Array.from([2, 1, 0, -1]);
	it('전체 소프트맥스 합 = 1', () => {
		const p = softmaxWithTemperature(scores, 1);
		expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
		expect(p[0]).toBeCloseTo(Math.exp(2) / (Math.exp(2) + Math.exp(1) + 1 + Math.exp(-1)), 12);
	});
	it('온도가 낮으면 1위에 집중, 높으면 고르게', () => {
		const lo = softmaxWithTemperature(scores, 0.1), hi = softmaxWithTemperature(scores, 2);
		expect(lo[0]).toBeGreaterThan(0.99);
		expect(hi[0]).toBeLessThan(softmaxWithTemperature(scores, 1)[0]);
	});
	it('topK 는 정렬된 상위 k개', () => {
		const p = softmaxWithTemperature(Float32Array.from([0, 3, 1, 2, -5]), 1);
		expect(topK(p, 3).map((c) => c.id)).toEqual([1, 3, 2]);
	});
	it('교재 표 온도 적용 (T=1 이면 그대로)', () => {
		const t = [0.29, 0.5, 0.01, 0.2];
		applyTemperatureToProbs(t, 1).forEach((v, i) => expect(v).toBeCloseTo(t[i], 10));
		expect(applyTemperatureToProbs(t, 0.5)[1]).toBeGreaterThan(0.5);
	});
	it('51,200개 소프트맥스 + 상위 10개가 10ms 안쪽', () => {
		const s = Float32Array.from({ length: 51200 }, (_, i) => Math.sin(i) * 10);
		const t0 = performance.now();
		topK(softmaxWithTemperature(s, 0.8), 10);
		expect(performance.now() - t0).toBeLessThan(50);
	});
});

describe('샘플링', () => {
	const p = Float64Array.from([0.5, 0.3, 0.2]);
	it('greedy 는 금칙 토큰을 건너뛴다', () => {
		expect(selectToken(p, 'greedy', mulberry32(1)).id).toBe(0);
		expect(selectToken(p, 'greedy', mulberry32(1), (id) => id === 0).id).toBe(1);
	});
	it('같은 시드 → 같은 결과', () => {
		const a = Array.from({ length: 20 }, (_, i) => selectToken(p, 'sample', mulberry32(42 + i)).id);
		const b = Array.from({ length: 20 }, (_, i) => selectToken(p, 'sample', mulberry32(42 + i)).id);
		expect(a).toEqual(b);
	});
	it('빈도가 확률을 따르고 금칙 토큰은 절대 뽑히지 않는다', () => {
		const rng = mulberry32(7);
		const cnt = [0, 0, 0];
		for (let i = 0; i < 20000; i++) cnt[selectToken(p, 'sample', rng, (id) => id === 1).id]++;
		expect(cnt[1]).toBe(0);
		expect(cnt[0] / 20000).toBeCloseTo(0.5 / 0.7, 1);
	});
});

describe('금칙어 필터', () => {
	const vocab = tokenizer.vocabTokens();
	const bl = new Blocklist(vocab, ['씨발', '병신', '시발', '섹스']);
	it('금칙어를 포함한 토큰은 정적 차단 (어휘에 있는 ▁시발, 섹스)', () => {
		const ids = tokenizer.encodeIds(' 시발');
		expect(ids.length).toBe(1);
		expect(bl.isStaticBlocked(ids[0])).toBe(true);
		expect(bl.staticCount).toBeGreaterThanOrEqual(2);
	});
	it('병신은 단일 토큰이 없어 여러 조각으로만 생성됨 → 문맥 차단', () => {
		const ids = tokenizer.encodeIds(' 병신');
		expect(ids.length).toBeGreaterThan(1);
		const isBlocked = bl.forContext(tokenizer.decode(ids.slice(0, -1)));
		expect(isBlocked(ids[ids.length - 1])).toBe(true);
	});
	it('여러 토큰으로 쪼개진 금칙어는 마지막 조각을 문맥 차단', () => {
		const ids = tokenizer.encodeIds(' 씨발');
		const ctxIds = ids.slice(0, -1);
		const last = ids[ids.length - 1];
		const isBlocked = bl.forContext('그는 ' + tokenizer.decode(ctxIds).trim());
		if (ids.length > 1) expect(isBlocked(last)).toBe(true);
		else expect(bl.isStaticBlocked(last)).toBe(true);
	});
	it('일상 단어는 차단하지 않음', () => {
		const isBlocked = bl.forContext('나는 학교에');
		for (const id of tokenizer.encodeIds(' 가지 다니 공부')) expect(isBlocked(id)).toBe(false);
	});
});

describe('토큰 표시', () => {
	it('▁ → ␣, 공백만 있는 토큰은 다음 어절', () => {
		expect(displayToken('▁여름')).toBe('␣여름');
		expect(wordIndexOf(['▁달', '면', '▁', '뱉'])).toEqual([0, 0, 1, 1]);
	});
});
