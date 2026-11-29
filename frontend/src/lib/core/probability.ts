/**
 * 다음 토큰 확률 계산.
 * - 전체 어휘(51,200개) 점수로 소프트맥스를 계산한다. 상위 N개만 잘라 재정규화하지 않는다.
 * - 온도: 점수 / T 후 소프트맥스.
 * - 금칙 토큰은 확률 표에서 '자리'는 유지하고 가린다(blocked=true). 샘플링에서는 제외한다(sampling.ts).
 */
export const MIN_TEMPERATURE = 0.05;

export interface Candidate {
	id: number;
	prob: number;
	score: number;
	rank: number; // 0부터
	blocked: boolean;
}

/** 점수 → 확률(온도 적용). Float64 로 계산해 작은 확률의 정밀도를 지킨다. */
export function softmaxWithTemperature(scores: ArrayLike<number>, temperature: number): Float64Array {
	const T = Math.max(temperature, MIN_TEMPERATURE);
	const n = scores.length;
	let max = -Infinity;
	for (let i = 0; i < n; i++) if (scores[i] > max) max = scores[i];
	const out = new Float64Array(n);
	let sum = 0;
	for (let i = 0; i < n; i++) {
		const e = Math.exp((scores[i] - max) / T);
		out[i] = e;
		sum += e;
	}
	for (let i = 0; i < n; i++) out[i] /= sum;
	return out;
}

/** 확률 상위 k개(부분 선택). n=51,200 에서도 정렬 없이 O(n·k). */
export function topK(
	probs: ArrayLike<number>,
	k: number,
	scores?: ArrayLike<number>,
	isBlocked?: (id: number) => boolean
): Candidate[] {
	const idx: number[] = [];
	const val: number[] = [];
	for (let i = 0; i < probs.length; i++) {
		const p = probs[i];
		if (idx.length < k) {
			let j = idx.length;
			idx.push(i);
			val.push(p);
			while (j > 0 && val[j - 1] < p) {
				val[j] = val[j - 1];
				idx[j] = idx[j - 1];
				j--;
			}
			val[j] = p;
			idx[j] = i;
		} else if (p > val[k - 1]) {
			let j = k - 1;
			while (j > 0 && val[j - 1] < p) {
				val[j] = val[j - 1];
				idx[j] = idx[j - 1];
				j--;
			}
			val[j] = p;
			idx[j] = i;
		}
	}
	return idx.map((id, rank) => ({
		id,
		prob: val[rank],
		score: scores ? scores[id] : NaN,
		rank,
		blocked: isBlocked ? isBlocked(id) : false
	}));
}

/** 교재 표처럼 확률 목록에 온도를 적용: p_i^(1/T) 재정규화 (실험실 E 모드 1) */
export function applyTemperatureToProbs(probs: number[], temperature: number): number[] {
	const T = Math.max(temperature, MIN_TEMPERATURE);
	const w = probs.map((p) => (p > 0 ? Math.pow(p, 1 / T) : 0));
	const s = w.reduce((a, b) => a + b, 0);
	return w.map((x) => x / s);
}
