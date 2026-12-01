<script lang="ts">
	let { children }: { children: import('svelte').Snippet } = $props();
</script>

<aside class="rounded-md border-l-4 border-indigo-700 bg-indigo-50 p-2 text-sm text-indigo-950" aria-label="핵심정리">
	<p class="font-bold">핵심정리</p>
	{@render children()}
</aside>
