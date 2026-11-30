<script lang="ts">
	import { GLOSSARY } from '$lib/app/glossary';
	let { term }: { term: keyof typeof GLOSSARY } = $props();
	let open = $state(false);
	const g = $derived(GLOSSARY[term]);
	const id = $props.id();
</script>

<span class="relative inline-block align-middle">
	<button
		type="button"
		class="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-400 text-[11px] font-bold text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
		aria-expanded={open}
		aria-controls={id}
		aria-label={`${g.title} 설명`}
		onclick={() => (open = !open)}
		onblur={() => setTimeout(() => (open = false), 150)}>?</button
	>
	{#if open}
		<span id={id} role="tooltip" class="absolute left-0 top-6 z-30 w-60 rounded-md border border-slate-300 bg-white p-2 text-left text-xs font-normal leading-relaxed text-slate-800 shadow-lg">
			<strong class="block text-slate-900">{g.title}</strong>{g.body}
		</span>
	{/if}
</span>
