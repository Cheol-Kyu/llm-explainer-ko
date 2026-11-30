<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import Column from './Column.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
	const cands = $derived(e.candidates(10));
	const max = $derived(Math.max(1e-9, ...cands.map((c) => c.prob)));
	const s = $derived(e.scene);
	const pct = (p: number) => (p * 100 >= 10 ? (p * 100).toFixed(1) : (p * 100).toFixed(2)) + '%';
</script>

<Column {e} id="probability" n={4} title="다음 토큰 확률">
	{#snippet help()}<Help term="probability" />{/snippet}
	{#if s?.mode === 'rule'}
		<p class="mb-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900" data-testid="rule-label">
			▲ 빈도 기반 예측(LLM 아님) · {s.rule?.level === 'trigram' ? '앞 두 어절' : s.rule?.level === 'bigram' ? '앞 한 어절' : '자주 나오는 어절'} 기준
		</p>
	{:else if s?.scores && !s.scores.exact}
		<p class="mb-1 text-[11px] text-sky-900" data-testid="approx-label">미리 계산한 상위 200개 후보 기준 근사예요.</p>
	{:else}
		<p class="mb-1 text-[11px] text-slate-600">후보 51,200개 중 상위 10개 · 온도 {Number(e.temperature).toFixed(1)}</p>
	{/if}
	<ol class="space-y-0.5" aria-label="다음 토큰 후보와 확률" data-testid="prob-list">
		{#each cands as c (c.id + ':' + c.text)}
			<li class="grid grid-cols-[5.5rem_1fr_3.2rem] items-center gap-1 text-sm" data-testid="prob-row" data-blocked={c.blocked}>
				<span class="truncate" title={c.blocked ? '가린 후보(금칙어)' : c.text}>{c.blocked ? '■■' : c.text}</span>
				<span class="h-3.5 rounded-sm bg-slate-100">
					<span class="bar block h-full rounded-sm {c.blocked ? 'blocked' : 'bg-indigo-600'}" style="width:{(c.prob / max) * 100}%"></span>
				</span>
				<span class="text-right tabular-nums text-xs" data-testid="prob-value">{pct(c.prob)}</span>
			</li>
		{/each}
	</ol>
	{#if cands.some((c) => c.blocked)}<p class="mt-1 text-[11px] text-slate-600">■■ 는 금칙어라 가린 후보예요. 뽑히지 않아요.</p>{/if}
	{#if e.advanced && s?.scores}
		<p class="mt-1 text-[11px] text-slate-700">심화: 점수(logit)<Help term="logit" /> → 온도로 나누기 → 소프트맥스<Help term="softmax" /> (자세히 보기에서 수식)</p>
	{/if}
</Column>

<style>
	.bar { transition: width 0.3s ease; }
	.blocked { background: repeating-linear-gradient(45deg, #64748b 0 4px, #cbd5e1 4px 8px); }
	@media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
</style>
