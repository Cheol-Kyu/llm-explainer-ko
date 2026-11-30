<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import Column from './Column.svelte';
	import Help from '../common/Help.svelte';
	import { ROW, WORD_BG } from './rows';
	let { e }: { e: Engine } = $props();
</script>

<Column {e} id="tokenize" n={1} title="토큰화">
	{#snippet help()}<Help term="tokenize" />{/snippet}
	<p class="mb-1 text-[11px] text-slate-600">토큰 · 토큰 ID<Help term="tokenId" /><Help term="space" /></p>
	<ol class="tok-rows" aria-label="토큰 목록">
		{#each e.display as t, i}
			{@const w = e.wordIndex[i]}
			<li class="flex items-center justify-between gap-1" style="height:{ROW}px" data-row={i}>
				<button
					class="tok-chip max-w-[70%] truncate rounded border px-1.5 text-sm {e.focusToken === i ? 'border-indigo-700 ring-2 ring-indigo-300' : 'border-slate-300'}"
					style="background:{WORD_BG[w % WORD_BG.length]}"
					title="{w + 1}번째 어절"
					onclick={() => (e.focusToken = e.focusToken === i ? null : i)}
					data-testid="token-chip">{t}</button>
				<span class="text-[10px] text-slate-500" aria-hidden="true">어절{w + 1}</span>
				<code class="text-xs tabular-nums text-slate-700" data-testid="token-id">{e.shownIds[i]}</code>
			</li>
		{/each}
	</ol>
	<p class="mt-1 text-[11px] text-slate-600">토큰 {e.shownIds.length}개 · 어절 {e.words.length}개</p>
</Column>
