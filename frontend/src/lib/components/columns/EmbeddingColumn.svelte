<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import { UNAVAILABLE_IN_RULE } from '$lib/core/modeController';
	import Column from './Column.svelte';
	import Help from '../common/Help.svelte';
	import VectorStrip from '../common/VectorStrip.svelte';
	import { ROW } from './rows';
	let { e }: { e: Engine } = $props();
	const emb = $derived(e.scene?.emb64 ?? null);
	const scale = $derived(emb ? Math.max(...Array.from(emb, Math.abs)) : 1);
	const fmt = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(3);
</script>

<Column {e} id="embedding" n={2} title="임베딩" disabled={!emb}>
	{#snippet help()}<Help term="embedding" />{/snippet}
	{#if emb}
		<p class="mb-1 text-[11px] text-slate-600">실제 벡터 앞 64개 숫자<Help term="vector" /></p>
		<ol aria-label="토큰별 임베딩 벡터">
			{#each e.display as t, i}
				{@const v = emb.subarray(i * 64, i * 64 + 64)}
				<li class="flex items-center" style="height:{ROW}px" data-row={i} title="{t}: {fmt(v[0])}, {fmt(v[1])}, {fmt(v[2])}, … (실제는 768개 숫자)">
					<VectorStrip values={v} {scale} label="{t} 임베딩 앞 64개 숫자" />
				</li>
			{/each}
		</ol>
		<p class="mt-1 text-[11px] text-slate-600">파랑 = 음수 · 흰색 = 0 · 빨강 = 양수. 실제로는 토큰마다 768개 숫자예요.</p>
	{:else}
		<div class="rounded border border-dashed border-amber-600 bg-amber-50 p-2 text-sm text-amber-900" data-testid="unavailable-embedding">
			<p>{UNAVAILABLE_IN_RULE}</p>
			<button class="mt-2 rounded border border-amber-700 px-2 py-0.5 text-sm" onclick={() => e.choosePreset('attn-1')}>교재 예문으로 보기</button>
		</div>
	{/if}
</Column>
