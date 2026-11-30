<script lang="ts">
	let { toasts }: { toasts: { id: number; text: string }[] } = $props();
</script>

<div class="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2" aria-live="polite" role="status">
	{#each toasts as t (t.id)}
		<div class="pointer-events-auto rounded-md border border-slate-300 bg-slate-900 px-3 py-2 text-sm text-white shadow-lg">{t.text}</div>
	{/each}
</div>
