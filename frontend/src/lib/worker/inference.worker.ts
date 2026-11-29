/// <reference lib="webworker" />
/**
 * InferenceWorker — onnxruntime-web(WASM)로 KoGPT2 를 실행한다. 화면이 멈추지 않게 Web Worker 에서 돈다.
 * WASM 바이너리는 자체 오리진(/ort/)에서만 받는다(CDN 금지).
 *
 * 이어서 계산(ADR-011): GPT 는 앞쪽 토큰만 보므로 토큰을 덧붙여도 앞 위치의 계산값은 변하지 않는다.
 * 그래서 이미 계산한 앞부분(prefix)의 key/value 를 저장해 두고 새 토큰만 계산한 뒤, 앞부분 결과와 합친다.
 * 결과는 처음부터 계산한 것과 같다(검증: model-tools/verify_onnx.py, e2e).
 */
import * as ort from 'onnxruntime-web';
import { LRU } from '$lib/core/lru';
import { D_MODEL, N_HEAD, N_LAYER, type ModelOutputs, type WorkerRequest, type WorkerResponse } from './protocol';

const HEAD_DIM = 64;
let session: ort.InferenceSession | null = null;
const post = (msg: WorkerResponse) => (self as unknown as Worker).postMessage(msg);

interface Entry {
	ids: number[];
	out: ModelOutputs;
	present: Float32Array[]; // past_key_0, past_value_0, ... 순서, 각 [1, H, T, 64]
}
const kv = new LRU<string, Entry>(8);

const pastNames = Array.from({ length: N_LAYER }, (_, i) => [`past_key_${i}`, `past_value_${i}`]).flat();

function findPrefix(ids: number[]): Entry | null {
	let best: Entry | null = null;
	for (let n = ids.length - 1; n >= 1; n--) {
		const e = kv.get(ids.slice(0, n).join(','));
		if (e) {
			best = e;
			break;
		}
	}
	return best;
}

async function run(ids: number[], full = false): Promise<ModelOutputs> {
	if (!session) throw new Error('모델이 아직 준비되지 않았어요');
	const hit = kv.get(ids.join(','));
	if (hit && (!full || hit.out.l0ScoresComplete)) return hit.out;

	const prefix = full ? null : findPrefix(ids);
	const P = prefix ? prefix.ids.length : 0;
	const newIds = ids.slice(P);
	const k = newIds.length;
	const T = ids.length;

	const feeds: Record<string, ort.Tensor> = {
		input_ids: new ort.Tensor('int64', BigInt64Array.from(newIds.map(BigInt)), [1, k])
	};
	pastNames.forEach((name, i) => {
		feeds[name] = prefix
			? new ort.Tensor('float32', prefix.present[i], [1, N_HEAD, P, HEAD_DIM])
			: new ort.Tensor('float32', new Float32Array(0), [1, N_HEAD, 0, HEAD_DIM]);
	});

	const t0 = performance.now();
	const r = await session.run(feeds);
	const ms = performance.now() - t0;
	const f = (name: string) => (r[name].data as Float32Array).slice();

	// 합치기: 앞부분 행(prefix) + 새 행
	const attn = new Float32Array(N_LAYER * N_HEAD * T * T);
	const l0Scores = new Float32Array(N_HEAD * T * T);
	const l0Masked = new Float32Array(N_HEAD * T * T);
	const tokEmb = new Float32Array(T * D_MODEL);
	const hiddenLast = new Float32Array(T * D_MODEL);
	if (prefix) {
		const po = prefix.out;
		for (let lh = 0; lh < N_LAYER * N_HEAD; lh++)
			for (let q = 0; q < P; q++)
				attn.set(po.attn.subarray((lh * P + q) * P, (lh * P + q + 1) * P), (lh * T + q) * T); // 새 열은 0(가려짐)
		for (let h = 0; h < N_HEAD; h++)
			for (let q = 0; q < P; q++) {
				const dst = (h * T + q) * T;
				l0Scores.set(po.l0Scores.subarray((h * P + q) * P, (h * P + q + 1) * P), dst);
				l0Scores.fill(NaN, dst + P, dst + T); // 앞 토큰 행 × 새 토큰 열: 계산하지 않음(어차피 가려짐)
				l0Masked.set(po.l0Masked.subarray((h * P + q) * P, (h * P + q + 1) * P), dst);
				l0Masked.fill(-Infinity, dst + P, dst + T);
			}
		tokEmb.set(po.tokEmb);
		hiddenLast.set(po.hiddenLast);
	}
	for (let l = 0; l < N_LAYER; l++) {
		const a = r[`attn_${l}`].data as Float32Array; // [1, H, k, T]
		for (let h = 0; h < N_HEAD; h++)
			for (let q = 0; q < k; q++)
				attn.set(a.subarray((h * k + q) * T, (h * k + q + 1) * T), ((l * N_HEAD + h) * T + P + q) * T);
	}
	const s0 = r['l0_scores'].data as Float32Array;
	const m0 = r['l0_masked'].data as Float32Array;
	for (let h = 0; h < N_HEAD; h++)
		for (let q = 0; q < k; q++) {
			l0Scores.set(s0.subarray((h * k + q) * T, (h * k + q + 1) * T), (h * T + P + q) * T);
			l0Masked.set(m0.subarray((h * k + q) * T, (h * k + q + 1) * T), (h * T + P + q) * T);
		}
	tokEmb.set(r['tok_emb'].data as Float32Array, P * D_MODEL);
	hiddenLast.set(r['hidden_last'].data as Float32Array, P * D_MODEL);

	const out: ModelOutputs = {
		T,
		logitsLast: f('logits_last'),
		attn,
		tokEmb,
		hiddenLast,
		l0Scores,
		l0Masked,
		l0ScoresComplete: !prefix,
		ms,
		computedTokens: k
	};
	const present = pastNames.map((n) => f(n.replace('past_', 'present_')));
	for (const v of Object.values(r)) v.dispose?.();
	kv.set(ids.join(','), { ids, out, present });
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
			await run([0, 1, 2, 3], true); // 워밍업 1회
			post({ type: 'ready', createMs, warmupMs: performance.now() - t1 });
		} else if (msg.type === 'run') {
			const o = await run(msg.inputIds, msg.full);
			post({ type: 'result', reqId: msg.reqId, outputs: o }); // 구조적 복제(워커는 이어서 계산용 사본을 유지)
		}
	} catch (e) {
		post({ type: 'error', reqId: (msg as { reqId?: number }).reqId, message: String((e as Error)?.message ?? e) });
	}
};
