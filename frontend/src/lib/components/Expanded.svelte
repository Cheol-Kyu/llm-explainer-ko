<script lang="ts">
	// 열 제목을 누르면 열리는 확장 보기
	import katex from 'katex';
	import 'katex/dist/katex.min.css';
	import type { Engine } from '$lib/app/engine.svelte';
	import { toWordMatrix } from '$lib/app/scene';
	import { textToWordSequence } from '$lib/core/wordTokenize';
	import Heatmap from './common/Heatmap.svelte';
	import Help from './common/Help.svelte';
	let { e }: { e: Engine } = $props();

	const s = $derived(e.scene);
	const tex = (src: string) => katex.renderToString(src, { throwOnError: false, output: 'html' });

	// 1) 토큰화 비교
	const sentence = $derived(e.tok ? e.tok.decode(e.shownIds).trim() : e.text);
	const wordLevel = $derived(textToWordSequence(sentence));

	// 3) 어텐션 행렬
	const M = $derived(s?.attention ? e.attentionMatrix() : null);
	const mat = $derived.by(() => {
		if (!M || !s) return null;
		if (e.attnUnit === 'word') {
			const w = toWordMatrix(M, s.T, e.wordIndex);
			return { n: w.W, m: w.m, labels: e.words };
		}
		return { n: s.T, m: M, labels: e.display };
	});
	const l0Head = $derived(typeof e.head === 'number' ? e.head : 0);
	$effect(() => {
		if (e.expanded === 'attention' && e.advanced && s?.mode === 'live' && s.l0 && !s.l0.complete) void e.ensureFullL0();
	});
	const l0 = $derived.by(() => {
		if (!s?.l0) return null;
		const T = s.T;
		const sl = (a: Float32Array) => a.slice(l0Head * T * T, (l0Head + 1) * T * T);
		return { scores: sl(s.l0.scores), masked: sl(s.l0.masked), soft: s.attention!(0, l0Head) };
	});

	// 4) 확률
	const cands = $derived(e.expanded === 'probability' ? e.candidates(20) : []);
	const top = $derived(cands[0]);
</script>

{#if e.expanded}
	<section id="expanded-panel" class="rounded-lg border border-indigo-300 bg-white p-3" aria-label="자세히 보기" data-testid="expanded">
		<div class="mb-2 flex items-center justify-between">
			<h2 class="font-bold">
				{{ tokenize: '1 토큰화 자세히', embedding: '2 임베딩 자세히', attention: '3 셀프어텐션 자세히', probability: '4 다음 토큰 확률 자세히', select: '5 선택과 반복 자세히' }[e.expanded]}
			</h2>
			<button class="rounded border border-slate-400 px-2 text-sm" onclick={() => (e.expanded = null)}>닫기</button>
		</div>

		{#if e.expanded === 'tokenize'}
			<div class="grid gap-3 md:grid-cols-2" data-testid="tokenize-compare">
				<div>
					<h3 class="text-sm font-semibold">단어 수준 토큰화 · {wordLevel.length}개</h3>
					<p class="text-xs text-slate-600">공백과 구두점 기준(교재 Keras <code>text_to_word_sequence</code>와 같은 규칙)</p>
					<p class="mt-1 flex flex-wrap gap-1">{#each wordLevel as w}<span class="rounded border border-slate-400 bg-slate-50 px-1 text-sm">{w}</span>{/each}</p>
				</div>
				<div>
					<h3 class="text-sm font-semibold">BPE(KoGPT2 토크나이저) · {e.shownIds.length}개<Help term="bpe" /></h3>
					<p class="text-xs text-slate-600">서브워드 단위. 토큰 경계가 단어·조사 경계와 다를 수 있어요.</p>
					<p class="mt-1 flex flex-wrap gap-1">{#each e.display as t, i}<span class="rounded border border-indigo-400 bg-indigo-50 px-1 text-sm" title="ID {e.shownIds[i]}">{t}</span>{/each}</p>
				</div>
			</div>
			<p class="mt-2 text-xs text-slate-700">토크나이저가 다르면 결과도 달라요. 생성형 AI가 말로 설명한 토큰화는 실제 결과와 다를 수 있어요.</p>
		{:else if e.expanded === 'embedding'}
			{#if s?.emb64}
				{@const i = e.focusToken ?? s.T - 1}
				<p class="text-sm">'{e.display[i]}'의 임베딩 벡터 앞 64개 숫자(실제 값). 실제로는 768개예요.<Help term="embedding" /></p>
				<div class="mt-1 grid grid-cols-8 gap-x-2 text-xs tabular-nums sm:grid-cols-16" data-testid="emb-values">
					{#each Array.from(s.emb64.subarray(i * 64, i * 64 + 64)) as v}<span class={v < 0 ? 'text-blue-800' : 'text-red-800'}>{v.toFixed(3)}</span>{/each}
				</div>
				<p class="mt-2 text-xs text-slate-600">토큰을 누르면 그 토큰의 벡터를 볼 수 있어요. 비슷한 낱말이 얼마나 가까운지는 실험실 B(임베딩 지도와 코사인 유사도)에서 확인해요.</p>
			{:else}
				<p class="text-sm">규칙 기반 모드에서는 임베딩 값을 볼 수 없어요.</p>
			{/if}
		{:else if e.expanded === 'attention'}
			{#if mat}
				<Heatmap m={mat.m} rows={mat.n} cols={mat.n} labelsR={mat.labels} labelsC={mat.labels}
					caption="{e.layer + 1}층 · {e.head === 'avg' ? '헤드 평균' : `${e.head + 1}번 헤드`} · 행 = 지금 {e.attnUnit === 'word' ? '어절' : '토큰'}, 열 = 참고하는 앞쪽 (진할수록 많이)" />
			{:else}
				<p class="text-sm">이 장면에서는 이 헤드를 볼 수 없어요.</p>
			{/if}
			{#if e.advanced}
				<h3 class="mt-3 text-sm font-semibold">심화: 1층 {l0Head + 1}번 헤드의 계산 3단계<Help term="qkv" /><Help term="masking" /></h3>
				{#if l0 && s}
					<p class="text-xs text-slate-700">{@html tex(String.raw`\text{점수} = \frac{QK^\top}{\sqrt{64}} \;\rightarrow\; \text{가리기(뒤쪽}=-\infty) \;\rightarrow\; \text{소프트맥스}`)}</p>
					<div class="mt-1 flex flex-wrap gap-4" data-testid="l0-steps">
						<Heatmap m={l0.scores} rows={s.T} cols={s.T} labelsR={e.display} labelsC={e.display} kind="score" cell={16} caption="① 점수" />
						<Heatmap m={l0.masked} rows={s.T} cols={s.T} labelsR={e.display} labelsC={e.display} kind="score" cell={16} caption="② 가리기(마스킹)" />
						{#if l0.soft}<Heatmap m={l0.soft} rows={s.T} cols={s.T} labelsR={e.display} labelsC={e.display} cell={16} caption="③ 소프트맥스(어텐션)" />{/if}
					</div>
					{#if !s.l0?.complete}<p class="text-xs text-slate-600">점선 칸은 이어서 계산해 아직 구하지 않은 값이에요(어차피 가려지는 칸). 잠시 뒤 다시 계산해 채워요.</p>{/if}
				{:else}
					<p class="text-sm text-slate-700">이 장면(미리 계산한 생성 단계)에는 단계값이 없어요. 교재 예문 그대로이거나 실시간 모드에서 볼 수 있어요.</p>
				{/if}
			{/if}
		{:else if e.expanded === 'probability'}
			<table class="w-full max-w-xl text-left text-sm" data-testid="prob-table">
				<thead class="text-xs text-slate-600"><tr><th>순위</th><th>후보</th>{#if e.advanced}<th>점수(logit)</th>{/if}<th>확률</th></tr></thead>
				<tbody>
					{#each cands as c}
						<tr class="border-t border-slate-100"><td>{c.rank + 1}</td><td>{c.blocked ? '■■' : c.text}</td>{#if e.advanced}<td class="tabular-nums">{c.score?.toFixed(2) ?? '—'}</td>{/if}<td class="tabular-nums">{(c.prob * 100).toFixed(2)}%</td></tr>
					{/each}
				</tbody>
			</table>
			{#if e.advanced && top && s?.scores}
				<div class="mt-3 text-sm">
					<p class="font-semibold">심화: 점수 → 온도로 나누기 → 소프트맥스</p>
					<p>{@html tex(String.raw`p_i = \frac{e^{z_i / T}}{\sum_j e^{z_j / T}}`)}</p>
					<p class="text-xs text-slate-700">1위 '{top.text}': 점수 z = {top.score?.toFixed(3)}, 온도 T = {Number(e.temperature).toFixed(1)}, z/T = {((top.score ?? 0) / e.temperature).toFixed(3)} → 확률 {(top.prob * 100).toFixed(2)}%
						{#if !s.scores.exact}(분모는 상위 200개 후보로 근사){:else}(분모는 51,200개 후보 전체){/if}</p>
				</div>
			{/if}
			<p class="mt-2 text-xs text-slate-600">교재 표의 확률은 예시예요. 실제 모델 값은 다를 수 있어요.</p>
		{:else if e.expanded === 'select'}
			<p class="text-sm">지금 문장: <strong data-testid="sentence">{sentence}</strong></p>
			<p class="mt-1 text-sm text-slate-700">대규모 언어 모델은 ① 다음 토큰 후보의 확률을 계산하고 ② 하나를 골라 ③ 입력 끝에 붙인 뒤 다시 ①로 돌아가요(자기회귀적 생성).<Help term="autoregressive" /></p>
		{/if}
	</section>
{/if}
