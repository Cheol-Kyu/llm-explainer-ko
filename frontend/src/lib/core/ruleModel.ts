/**
 * 규칙 기반 모델 — 어절 n-gram 빈도표로 다음 어절을 예측한다. **LLM 이 아니다.**
 * 교재 151쪽 Counter 예시와 같은 원리를 큰 말뭉치(한국어 위키백과 일부)로 한 것이다.
 *
 * 예측 순서(뒤로 물러나기): 앞 두 어절(trigram) → 앞 한 어절(bigram) → 자주 나오는 어절(unigram)
 * 확률 = 그 문맥 다음에 나온 횟수 / 저장된 후보들의 횟수 합 (빈도표에는 상위 후보만 저장)
 */
import { applyTemperatureToProbs } from './probability';
import { textToWordSequence } from './wordTokenize';

export interface NgramData {
	kind: 'word-ngram';
	llm: false;
	source: string;
	vocab: string[];
	uni: [number, number][];
	bi: Record<string, [number, number][]>;
	tri: Record<string, [number, number][]>;
}

export interface RuleCandidate {
	word: string;
	count: number;
	prob: number;
}
export interface RulePrediction {
	level: 'trigram' | 'bigram' | 'unigram';
	context: string[];
	candidates: RuleCandidate[];
}

/** 빈도 → 확률(교재 Counter 방식) */
export function countsToProbs(counts: Map<string, number> | [string, number][]): RuleCandidate[] {
	const arr = Array.isArray(counts) ? counts : [...counts.entries()];
	const total = arr.reduce((a, [, c]) => a + c, 0);
	return arr
		.map(([word, count]) => ({ word, count, prob: total ? count / total : 0 }))
		.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}

/**
 * 교재 151쪽: 문장들에서 '앞 단어 → 다음 단어' 문제·정답 쌍을 만들고(자기지도학습), 다음 단어를 센다.
 * 실험실 D 에서 쓴다. 예) 4문장, '나는' → 학교에 0.75 / 도서관에 0.25
 */
export function makePairs(sentences: string[]): { prev: string; next: string; sentence: number }[] {
	const pairs: { prev: string; next: string; sentence: number }[] = [];
	sentences.forEach((s, si) => {
		const w = s.trim().split(/\s+/).filter(Boolean);
		for (let i = 1; i < w.length; i++) pairs.push({ prev: w[i - 1], next: w[i], sentence: si });
	});
	return pairs;
}

export function nextWordCounts(sentences: string[], prev: string): RuleCandidate[] {
	const c = new Map<string, number>();
	for (const p of makePairs(sentences)) if (p.prev === prev) c.set(p.next, (c.get(p.next) ?? 0) + 1);
	return countsToProbs(c);
}

export class RuleModel {
	private ix: Map<string, number>;
	constructor(readonly data: NgramData) {
		this.ix = new Map(data.vocab.map((w, i) => [w, i]));
	}

	static async load(url = '/data/ngram.json', fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<RuleModel> {
		const r = await fetchImpl(url);
		if (!r.ok) throw new Error('규칙 기반 모델(빈도표)을 불러오지 못했어요');
		return new RuleModel(await r.json());
	}

	/** 어절 나누기: 공백 기준, 끝의 문장부호 제거(빈도표를 만들 때와 같은 규칙) */
	static words(text: string): string[] {
		return text
			.trim()
			.split(/\s+/)
			.map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
			.filter(Boolean);
	}

	predict(text: string, temperature = 1, k = 10): RulePrediction {
		const w = RuleModel.words(text);
		const toCands = (list: [number, number][]) => {
			const c = countsToProbs(list.map(([i, n]) => [this.data.vocab[i], n] as [string, number])).slice(0, k);
			const p = applyTemperatureToProbs(c.map((x) => x.prob), temperature);
			return c.map((x, i) => ({ ...x, prob: p[i] }));
		};
		if (w.length >= 2) {
			const a = this.ix.get(w[w.length - 2]);
			const b = this.ix.get(w[w.length - 1]);
			const hit = a !== undefined && b !== undefined ? this.data.tri[`${a},${b}`] : undefined;
			if (hit?.length) return { level: 'trigram', context: w.slice(-2), candidates: toCands(hit) };
		}
		if (w.length >= 1) {
			const a = this.ix.get(w[w.length - 1]);
			const hit = a !== undefined ? this.data.bi[String(a)] : undefined;
			if (hit?.length) return { level: 'bigram', context: w.slice(-1), candidates: toCands(hit) };
		}
		return { level: 'unigram', context: [], candidates: toCands(this.data.uni) };
	}
}

export { textToWordSequence };
