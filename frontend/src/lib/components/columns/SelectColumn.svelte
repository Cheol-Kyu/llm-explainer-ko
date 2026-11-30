<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import Column from './Column.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
</script>

<Column {e} id="select" n={5} title="선택과 반복">
	{#snippet help()}<Help term="autoregressive" />{/snippet}
	<div class="space-y-2 text-sm">
		{#if e.history.length}
			{@const last = e.history[e.history.length - 1]}
			<p>뽑힌 토큰</p>
			<p><span class="pick-chip inline-block rounded border-2 border-indigo-700 bg-indigo-50 px-2 py-1 text-lg font-bold" data-testid="picked">{last.text}</span></p>
			<p class="text-xs text-slate-700">{last.rank}위 후보 · 확률 {(last.prob * 100).toFixed(1)}%</p>
			{#if last.note}<p class="text-xs text-sky-900">{last.note}</p>{/if}
		{:else}
			<p class="text-slate-600">[다음 토큰 생성]을 누르면 후보 하나를 골라 입력 끝에 붙이고, 다시 다음 토큰을 예측해요.</p>
		{/if}
		<button class="w-full rounded bg-indigo-700 px-2 py-1 font-semibold text-white hover:bg-indigo-800 disabled:opacity-50" onclick={() => e.generate()} disabled={e.busy || !e.scene || e.remaining <= 0}>다음 토큰 생성</button>
		<p class="text-[11px] text-slate-600">
			{e.selection === 'greedy' ? '가장 높은 확률만 선택하면 늘 같은 결과가 나와요.' : '확률에 따라 뽑으므로 같은 입력에서도 결과가 달라질 수 있어요.'}
			{#if e.seedFixed}지금은 시드가 고정되어 모두 같은 결과가 나와요.{/if}
			<Help term="sampling" />
		</p>
		{#if e.notice}<p class="rounded border border-sky-700 bg-sky-50 p-1.5 text-xs text-sky-900" role="status" data-testid="notice">{e.notice}</p>{/if}
	</div>
</Column>
