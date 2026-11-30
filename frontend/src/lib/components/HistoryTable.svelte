<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import { MODE_LABEL } from '$lib/core/modeController';
	let { e }: { e: Engine } = $props();
</script>

<section class="rounded-lg border border-slate-300 bg-white p-2" aria-labelledby="hist-h">
	<h2 id="hist-h" class="text-sm font-bold">생성 기록</h2>
	{#if e.history.length}
		<table class="mt-1 w-full text-left text-xs" data-testid="history">
			<thead class="text-slate-600"><tr><th>번째</th><th>토큰</th><th>확률</th><th>몇 위 후보</th><th>모드</th><th>비고</th></tr></thead>
			<tbody>
				{#each e.history as h}
					<tr class="border-t border-slate-100"><td>{h.step}</td><td class="font-semibold">{h.text}</td><td>{(h.prob * 100).toFixed(1)}%</td><td>{h.rank}위</td><td>{MODE_LABEL[h.mode]}</td><td class="text-slate-600">{h.note ?? ''}</td></tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="text-xs text-slate-600">아직 만든 토큰이 없어요.</p>
	{/if}
</section>
