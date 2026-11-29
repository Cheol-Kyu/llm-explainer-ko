/**
 * 골든 자가 시험: 브라우저 토크나이저·WASM 추론 결과를 golden.json(양자화 모델, Python ORT)과 비교한다.
 * Playwright 수용 기준 2·3 과 진단 화면에서 함께 쓴다.
 */
import { softmaxWithTemperature, topK } from '$lib/core/probability';
import type { InferenceClient } from '$lib/worker/inferenceClient';
import type { KoTokenizer } from './tokenizer';

export interface GoldenItem {
	prompt: string;
	tokenIds: number[];
	top10: { id: number; prob: number }[];
}
export interface SelfTestRow {
	prompt: string;
	tokensMatch: boolean;
	top10Order: boolean;
	top10Set: boolean;
	maxProbErr: number;
	ms: number;
	got: number[];
	want: number[];
}

export async function runSelfTest(tok: KoTokenizer, client: InferenceClient, items: GoldenItem[]): Promise<SelfTestRow[]> {
	const rows: SelfTestRow[] = [];
	for (const it of items) {
		const ids = tok.tokenize(it.prompt).ids;
		const o = await client.run(ids);
		const p = softmaxWithTemperature(o.logitsLast, 1);
		const got = topK(p, 10).map((c) => c.id);
		const want = it.top10.map((c) => c.id);
		rows.push({
			prompt: it.prompt,
			tokensMatch: JSON.stringify(ids) === JSON.stringify(it.tokenIds),
			top10Order: JSON.stringify(got) === JSON.stringify(want),
			top10Set: got.every((id) => want.includes(id)),
			maxProbErr: Math.max(...it.top10.map((c) => Math.abs(p[c.id] - c.prob))),
			ms: o.ms,
			got,
			want
		});
	}
	return rows;
}
