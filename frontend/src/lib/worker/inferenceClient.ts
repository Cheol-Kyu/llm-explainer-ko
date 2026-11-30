/** 메인 스레드 쪽 InferenceWorker 클라이언트(+ 같은 입력 LRU 캐시) */
import { LRU } from '$lib/core/lru';
import type { ModelOutputs, WorkerResponse } from './protocol';
import { ORT_WASM_PATH } from '$lib/config';

export interface InitOptions {
	wasmPaths?: string;
	fold: boolean;
	threads: number;
}

export class InferenceClient {
	private worker: Worker;
	private seq = 0;
	private pending = new Map<number, { resolve: (o: ModelOutputs) => void; reject: (e: Error) => void }>();
	private readyWaiter: { resolve: (v: { createMs: number; warmupMs: number }) => void; reject: (e: Error) => void } | null = null;
	private cache = new LRU<string, ModelOutputs>(32);
	ready = false;

	constructor() {
		this.worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' });
		this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
			const m = ev.data;
			if (m.type === 'ready') {
				this.ready = true;
				this.readyWaiter?.resolve({ createMs: m.createMs, warmupMs: m.warmupMs });
			} else if (m.type === 'result') {
				this.pending.get(m.reqId)?.resolve(m.outputs);
				this.pending.delete(m.reqId);
			} else if (m.type === 'error') {
				const err = new Error(m.message);
				if (m.reqId != null && this.pending.has(m.reqId)) {
					this.pending.get(m.reqId)!.reject(err);
					this.pending.delete(m.reqId);
				} else this.readyWaiter?.reject(err);
			}
		};
	}

	/** 모델 버퍼를 워커로 넘긴다(Transferable: 메인 스레드에서는 사라짐) */
	init(model: ArrayBuffer, opts: InitOptions): Promise<{ createMs: number; warmupMs: number }> {
		return new Promise((resolve, reject) => {
			this.readyWaiter = { resolve, reject };
			this.worker.postMessage(
				{ type: 'init', model, wasmPaths: opts.wasmPaths ?? ORT_WASM_PATH, fold: opts.fold, threads: opts.threads },
				[model]
			);
		});
	}

	/** @param full true 면 이어서 계산 없이 처음부터(0번 층 점수 행렬 전체가 필요할 때) */
	async run(ids: number[], full = false): Promise<ModelOutputs & { cached: boolean }> {
		const inputIds = Array.from(ids, Number); // 반응형 프록시가 아닌 평범한 배열로(워커로 복제 가능)
		const key = inputIds.join(',');
		const hit = this.cache.get(key);
		if (hit && (!full || hit.l0ScoresComplete)) return { ...hit, cached: true };
		const reqId = ++this.seq;
		const out = await new Promise<ModelOutputs>((resolve, reject) => {
			this.pending.set(reqId, { resolve, reject });
			this.worker.postMessage({ type: 'run', reqId, inputIds, full });
		});
		this.cache.set(key, out);
		return { ...out, cached: false };
	}

	terminate(): void {
		this.worker.terminate();
	}
}
