/** 메인 스레드 ↔ InferenceWorker 메시지 형식 */
export const N_LAYER = 12;
export const N_HEAD = 12;
export const D_MODEL = 768;
export const VOCAB = 51200;

export interface InitRequest {
	type: 'init';
	model: ArrayBuffer; // Transferable
	wasmPaths: string;
	fold: boolean; // session.disable_quant_qdq=1 (ADR-006)
	threads: number;
}
export interface RunRequest {
	type: 'run';
	reqId: number;
	inputIds: number[];
	/** true: 이어서 계산(KV 캐시)을 쓰지 않고 처음부터 계산(심화 보기의 0번 층 점수 전체가 필요할 때) */
	full?: boolean;
}
export type WorkerRequest = InitRequest | RunRequest;

/** 추론 결과. 모든 배열은 Transferable 로 넘어온다. */
export interface ModelOutputs {
	T: number;
	logitsLast: Float32Array; // [VOCAB]
	attn: Float32Array; // [N_LAYER, N_HEAD, T, T]
	tokEmb: Float32Array; // [T, D_MODEL]
	hiddenLast: Float32Array; // [T, D_MODEL]
	l0Scores: Float32Array; // [N_HEAD, T, T]
	l0Masked: Float32Array; // [N_HEAD, T, T] (가려진 칸 = -Infinity)
	/** false 면 l0Scores 의 일부(앞 토큰 행 × 새 토큰 열, 어차피 가려지는 칸)가 NaN — 이어서 계산했기 때문 */
	l0ScoresComplete: boolean;
	ms: number; // session.run 시간
	/** 이번에 새로 계산한 토큰 수(이어서 계산이면 T 보다 작다) */
	computedTokens: number;
}

export type WorkerResponse =
	| { type: 'ready'; createMs: number; warmupMs: number }
	| { type: 'result'; reqId: number; outputs: ModelOutputs }
	| { type: 'error'; reqId?: number; message: string };

/** 어텐션 값 꺼내기: attn[layer][head][q][k] */
export function attnAt(o: ModelOutputs, layer: number, head: number, q: number, k: number): number {
	const T = o.T;
	return o.attn[((layer * N_HEAD + head) * T + q) * T + k];
}
