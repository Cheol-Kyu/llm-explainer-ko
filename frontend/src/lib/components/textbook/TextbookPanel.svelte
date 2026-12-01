<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import { textbookPages } from './pages';
	let { e, visibleSections = [1, 2, 3, 4, 5] }: { e: Engine; visibleSections?: number[] } = $props();
	const pages = $derived(textbookPages.filter((p) => visibleSections.includes(p.section)));
	let open = $state(true);
	let idx = $state(0);
	let prev = -1;
	$effect(() => {
		const p = pages[idx];
		if (!p || idx === prev) return;
		if (prev >= 0 && pages[prev]) pages[prev].out(e);
		prev = idx;
		void p.on(e);
	});
	function go(i: number) {
		idx = Math.max(0, Math.min(pages.length - 1, i));
	}
	const Page = $derived(pages[idx]?.component);
</script>

{#if open}
	<aside class="flex h-full w-[300px] shrink-0 flex-col border-r border-slate-300 bg-white" aria-label="교과서" data-testid="textbook">
		<div class="flex items-center justify-between border-b border-slate-200 px-2 py-1">
			<p class="text-sm font-bold">교과서</p>
			<button class="rounded border border-slate-400 px-1.5 text-xs" onclick={() => { pages[idx]?.out(e); prev = -1; open = false; }} aria-label="교과서 접기">◀ 접기</button>
		</div>
		<nav class="flex flex-wrap gap-1 border-b border-slate-200 px-2 py-1" aria-label="교과서 절">
			{#each pages as p, i}
				<button class="rounded px-1.5 py-0.5 text-xs {i === idx ? 'bg-indigo-700 font-semibold text-white' : 'border border-slate-300 hover:bg-slate-100'}" aria-current={i === idx ? 'page' : undefined} onclick={() => go(i)} data-testid="tb-tab-{p.section}">{p.section}절</button>
			{/each}
		</nav>
		{#if pages[idx]}
			<div class="min-h-0 flex-1 overflow-y-auto p-3" data-testid="tb-page">
				<p class="text-xs text-slate-600">{pages[idx].section}. 교재 {pages[idx].pages}쪽</p>
				<h2 class="mb-2 text-base font-bold">{pages[idx].title}</h2>
				<Page {e} />
			</div>
			<div class="flex justify-between border-t border-slate-200 px-2 py-1">
				<button class="rounded border border-slate-400 px-2 text-sm disabled:opacity-40" disabled={idx === 0} onclick={() => go(idx - 1)}>← 이전</button>
				<span class="text-xs text-slate-600">{idx + 1} / {pages.length}</span>
				<button class="rounded border border-slate-400 px-2 text-sm disabled:opacity-40" disabled={idx === pages.length - 1} onclick={() => go(idx + 1)} data-testid="tb-next">다음 →</button>
			</div>
		{/if}
	</aside>
{:else}
	<aside class="w-9 shrink-0 border-r border-slate-300 bg-white" aria-label="교과서(접힘)">
		<button class="h-full w-full text-xs font-semibold [writing-mode:vertical-rl]" onclick={() => (open = true)} data-testid="tb-open">교과서 펼치기 ▶</button>
	</aside>
{/if}
