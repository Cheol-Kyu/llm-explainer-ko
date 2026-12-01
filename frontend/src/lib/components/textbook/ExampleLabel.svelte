<script lang="ts">
	let { kind = 'figure' }: { kind?: 'figure' | 'textbook' } = $props();
</script>

<span class="inline-block rounded border border-slate-500 bg-white px-1 text-[10px] font-semibold text-slate-700">
	{kind === 'figure' ? '예시 그림(실제 계산 아님)' : '교재 예시'}
</span>
