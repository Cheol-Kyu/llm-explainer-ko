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
	ms: number; // session.run 시간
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
