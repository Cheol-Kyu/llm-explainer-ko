<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ColumnId, Engine } from '$lib/app/engine.svelte';
	let { e, id, n, title, help, children, disabled = false }: {
		e: Engine; id: ColumnId; n: number; title: string; help?: Snippet; children: Snippet; disabled?: boolean;
	} = $props();
	const open = $derived(e.expanded === id);
	const lit = $derived(e.highlight === id);
</script>

<section class="column relative flex min-w-0 flex-col rounded-lg border bg-white {open ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-300'} {lit ? 'ring-4 ring-amber-400' : ''} {disabled ? 'bg-slate-50' : ''}" data-col={id} data-highlight={lit} aria-labelledby="col-{id}">
	<h2 id="col-{id}" class="flex items-center justify-between border-b border-slate-200 px-2 py-1 text-sm font-bold text-slate-900">
		<button class="flex-1 text-left hover:underline" aria-expanded={open} aria-controls="expanded-panel" onclick={() => (e.expanded = open ? null : id)}>
			<span class="mr-1 text-slate-500">{n}</span>{title}<span class="ml-1 text-xs font-normal text-slate-500">{open ? '▲ 접기' : '▼ 자세히'}</span>
		</button>
		{@render help?.()}
	</h2>
	<div class="min-h-0 flex-1 p-2">{@render children()}</div>
</section>
