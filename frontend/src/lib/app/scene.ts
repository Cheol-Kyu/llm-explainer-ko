/**
 * 장면(Scene): 파이프라인 화면 한 번에 필요한 값. 실시간·사전 계산·규칙 기반 세 모드를 같은 모양으로 맞춘다.
 * 모든 수치는 실제 계산값이다. 없는 값은 null 로 두고 화면이 '볼 수 없음'을 안내한다(흉내 내지 않음).
 */
import type { RunMode } from '$lib/core/modeController';
import type { PresetView } from '$lib/data/presetStore';
import type { RulePrediction } from '$lib/core/ruleModel';
import type { ModelOutputs } from '$lib/worker/protocol';

export const L = 12;
export const H = 12;

export type HeadSel = number | 'avg';

export interface Scene {
	mode: RunMode;
	ids: number[];
	T: number;
	/** [T, 64] 토큰 임베딩 앞 64차원. 규칙 기반이면 null */
	emb64: Float32Array | null;
	/** 어텐션 행렬 [T,T] (행 = 지금 토큰, 열 = 앞쪽 토큰). 없으면 null */
	attention: ((layer: number, head: HeadSel) => Float32Array | null) | null;
	/** 개별 헤드를 모두 볼 수 있는가(사전 계산 트리 노드는 헤드 평균·추천 헤드만) */
	allHeads: boolean;
	recommendedHeads: { layer: number; head: number }[];
	/** 다음 토큰 점수: exact=false 면 상위 200개만(근사) */
	scores: { exact: boolean; ids: Uint16Array | null; values: Float32Array } | null;
	/** 0번 층 점수·가리기 단계값(심화) */
	l0: { scores: Float32Array; masked: Float32Array; complete: boolean } | null;
	/** 규칙 기반 예측(빈도) */
	rule: RulePrediction | null;
	/** 사전 계산: 이어 갈 수 있는 다음 토큰(트리 자식) */
	presetChildren: { tokenId: number; nodeIndex: number }[] | null;
	presetId: string | null;
	/** 실시간 계산 시간(ms) */
	ms: number | null;
}

function headAvg(attn: Float32Array, T: number, layer: number): Float32Array {
	const out = new Float32Array(T * T);
	for (let h = 0; h < H; h++) {
		const base = (layer * H + h) * T * T;
		for (let i = 0; i < T * T; i++) out[i] += attn[base + i] / H;
	}
	return out;
}

export function fromLive(o: ModelOutputs, ids: number[], rec: { layer: number; head: number }[]): Scene {
	const T = o.T;
	const emb = new Float32Array(T * 64);
	for (let t = 0; t < T; t++) emb.set(o.tokEmb.subarray(t * 768, t * 768 + 64), t * 64);
	return {
		mode: 'live',
		ids,
		T,
		emb64: emb,
		attention: (layer, head) =>
			head === 'avg' ? headAvg(o.attn, T, layer) : o.attn.slice((layer * H + head) * T * T, (layer * H + head + 1) * T * T),
		allHeads: true,
		recommendedHeads: rec,
		scores: { exact: true, ids: null, values: o.logitsLast },
		l0: { scores: o.l0Scores, masked: o.l0Masked, complete: o.l0ScoresComplete },
		rule: null,
		presetChildren: null,
		presetId: null,
		ms: o.ms
	};
}

export function fromPreset(v: PresetView): Scene {
	const T = v.T;
	return {
		mode: 'preset',
		ids: v.ids,
		T,
		emb64: v.tokEmb64,
		attention: (layer, head) => {
			if (head === 'avg') return v.attnHeadAvg.slice(layer * T * T, (layer + 1) * T * T);
			if (v.attnFull) return v.attnFull.slice((layer * H + head) * T * T, (layer * H + head + 1) * T * T);
			const r = v.recommendedHeads.findIndex((x) => x.layer === layer && x.head === head);
			return r < 0 ? null : v.attnRecommended.slice(r * T * T, (r + 1) * T * T);
		},
		allHeads: !!v.attnFull,
		recommendedHeads: v.recommendedHeads,
		scores: v.scores,
		l0: v.l0 ? { ...v.l0, complete: true } : null,
		rule: null,
		presetChildren: v.children,
		presetId: v.presetId,
		ms: null
	};
}

export function fromRule(ids: number[], rule: RulePrediction): Scene {
	return {
		mode: 'rule',
		ids,
		T: ids.length,
		emb64: null,
		attention: null,
		allHeads: false,
		recommendedHeads: [],
		scores: null,
		l0: null,
		rule,
		presetChildren: null,
		presetId: null,
		ms: null
	};
}

/** 토큰 행렬 → 어절 행렬: 행 = 어절 안 토큰들의 평균, 열 = 어절 안 토큰들의 합 */
export function toWordMatrix(M: Float32Array, T: number, wordIndex: number[]): { W: number; m: Float32Array } {
	const W = Math.max(...wordIndex) + 1;
	const m = new Float32Array(W * W);
	const cnt = new Array(W).fill(0);
	wordIndex.forEach((w) => cnt[w]++);
	for (let q = 0; q < T; q++)
		for (let k = 0; k < T; k++) m[wordIndex[q] * W + wordIndex[k]] += M[q * T + k] / cnt[wordIndex[q]];
	return { W, m };
}
