/// <reference lib="webworker" />
/**
 * InferenceWorker — onnxruntime-web(WASM)로 KoGPT2 를 실행한다. 화면이 멈추지 않게 Web Worker 에서 돈다.
 * WASM 바이너리는 자체 오리진(/ort/)에서만 받는다(CDN 금지).
 */
import * as ort from 'onnxruntime-web';
import { N_HEAD, N_LAYER, type ModelOutputs, type WorkerRequest, type WorkerResponse } from './protocol';

let session: ort.InferenceSession | null = null;
const post = (msg: WorkerResponse, transfer: Transferable[] = []) =>
	(self as unknown as Worker).postMessage(msg, transfer);

async function run(ids: number[]): Promise<ModelOutputs> {
	if (!session) throw new Error('모델이 아직 준비되지 않았어요');
	const T = ids.length;
	const input = new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, T]);
	const t0 = performance.now();
	const r = await session.run({ input_ids: input });
	const ms = performance.now() - t0;
	const f = (name: string) => r[name].data as Float32Array;
	const attn = new Float32Array(N_LAYER * N_HEAD * T * T);
	for (let l = 0; l < N_LAYER; l++) attn.set(f(`attn_${l}`), l * N_HEAD * T * T);
	const out: ModelOutputs = {
		T,
		logitsLast: f('logits_last').slice(),
		attn,
		tokEmb: f('tok_emb').slice(),
		hiddenLast: f('hidden_last').slice(),
		l0Scores: f('l0_scores').slice(),
		l0Masked: f('l0_masked').slice(),
		ms
	};
	for (const v of Object.values(r)) v.dispose?.();
	return out;
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
	const msg = ev.data;
	try {
		if (msg.type === 'init') {
			ort.env.wasm.wasmPaths = msg.wasmPaths;
			ort.env.wasm.numThreads = msg.threads;
			ort.env.wasm.proxy = false;
			ort.env.logLevel = 'error';
			const opts: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'] };
			if (msg.fold) (opts as Record<string, unknown>).extra = { session: { disable_quant_qdq: '1' } };
			const t0 = performance.now();
			session = await ort.InferenceSession.create(new Uint8Array(msg.model), opts);
			const createMs = performance.now() - t0;
			const t1 = performance.now();
			await run([0, 1, 2, 3]); // 워밍업 1회
			post({ type: 'ready', createMs, warmupMs: performance.now() - t1 });
		} else if (msg.type === 'run') {
			const o = await run(msg.inputIds);
			post({ type: 'result', reqId: msg.reqId, outputs: o }, [
				o.logitsLast.buffer, o.attn.buffer, o.tokEmb.buffer, o.hiddenLast.buffer, o.l0Scores.buffer, o.l0Masked.buffer
			]);
		}
	} catch (e) {
		post({ type: 'error', reqId: (msg as { reqId?: number }).reqId, message: String((e as Error)?.message ?? e) });
	}
};
