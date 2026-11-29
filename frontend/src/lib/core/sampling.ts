/**
 * 다음 토큰 선택.
 * - 'greedy': 가장 높은 확률만 선택(금칙 토큰 제외)
 * - 'sample': 확률에 따라 뽑기. 금칙 토큰을 뺀 나머지로 재정규화한 것과 같다(거절 표집).
 * - topK(심화 보기 전용): 상위 k개 안에서만 뽑기
 */
import type { Rng } from './prng';
import { topK as pickTopK } from './probability';

export type SelectionMode = 'greedy' | 'sample';

export interface SampleResult {
	id: number;
	prob: number; // 원래(가리기 전) 확률
	rank: number; // 원래 확률 순위(0부터)
}

export function rankOf(probs: ArrayLike<number>, id: number): number {
	const p = probs[id];
	let r = 0;
	for (let i = 0; i < probs.length; i++) if (probs[i] > p || (probs[i] === p && i < id)) r++;
	return r;
}

export function selectToken(
	probs: ArrayLike<number>,
	mode: SelectionMode,
	rng: Rng,
	isBlocked: (id: number) => boolean = () => false,
	topK = 0
): SampleResult {
	if (mode === 'greedy') {
		let best = -1;
		for (let i = 0; i < probs.length; i++)
			if (!isBlocked(i) && (best < 0 || probs[i] > probs[best])) best = i;
		return { id: best, prob: probs[best], rank: rankOf(probs, best) };
	}

	// 후보 집합: 전체 또는 상위 k
	let ids: number[] | null = null;
	if (topK > 0) ids = pickTopK(probs, topK).map((c) => c.id);
	const n = ids ? ids.length : probs.length;
	const at = (j: number) => (ids ? ids[j] : j);

	let allowedMass = 0;
	for (let j = 0; j < n; j++) if (!isBlocked(at(j))) allowedMass += probs[at(j)];
	if (allowedMass <= 0) throw new Error('선택할 수 있는 후보가 없습니다');

	let u = rng() * allowedMass;
	let last = -1;
	for (let j = 0; j < n; j++) {
		const id = at(j);
		if (isBlocked(id)) continue;
		last = id;
		u -= probs[id];
		if (u < 0) return { id, prob: probs[id], rank: rankOf(probs, id) };
	}
	return { id: last, prob: probs[last], rank: rankOf(probs, last) }; // 부동소수 오차 대비
}
