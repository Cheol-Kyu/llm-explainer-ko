<script lang="ts">
	import { onMount } from 'svelte';
	import { app as e } from '$lib/app/shared';
	import { classroom } from '$lib/app/classroom.svelte';
	import TextbookPanel from '$lib/components/textbook/TextbookPanel.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import Pipeline from '$lib/components/Pipeline.svelte';
	import Expanded from '$lib/components/Expanded.svelte';
	import HistoryTable from '$lib/components/HistoryTable.svelte';
	import Toasts from '$lib/components/common/Toasts.svelte';
	import Footer from '$lib/components/Footer.svelte';

	let error = $state('');
	onMount(() => {
		(window as any).__app = e; // E2E 시험용
		classroom.init();
		const q = new URLSearchParams(location.search);
		const classCode = q.get('class') ?? classroom.session?.classInfo.code ?? null;
		e.ensureInit({ classCode, autoLoadModel: q.get('model') !== 'off' }).catch((err) => (error = String(err?.message ?? err)));
		if (q.get('present') === '1') e.setPresent(true);
	});
</script>

<svelte:head><title>LLM 작동 원리 탐험기</title></svelte:head>

<div class="flex min-h-screen flex-col bg-slate-100 text-slate-900">
	<TopBar {e} />
	<div class="flex flex-1 items-start">
	{#if e.ready}
		<div class="sticky top-0 h-screen self-start"><TextbookPanel {e} visibleSections={e.config?.visibleSections} /></div>
	{/if}
	<main class="min-w-0 flex-1 space-y-3 p-3" id="main">
		{#if error}<p class="rounded border border-red-700 bg-red-50 p-2 text-sm text-red-900" role="alert">앱을 시작하지 못했어요: {error}</p>{/if}
		{#if !e.ready}
			<p class="p-4 text-slate-700" role="status">준비 중이에요… (토크나이저와 미리 계산한 예문을 불러오는 중)</p>
		{:else}
			<Pipeline {e} />
			<Expanded {e} />
			<HistoryTable {e} />
		{/if}
	</main>
	</div>
	<Footer />
	<Toasts toasts={e.toasts} />
</div>
