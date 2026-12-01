<script lang="ts">
	import { base } from '$lib/paths';
	import { onMount, type Snippet } from 'svelte';
	import { app } from '$lib/app/shared';
	import { classroom } from '$lib/app/classroom.svelte';
	import { MODE_LABEL } from '$lib/core/modeController';
	import JoinBox from '../JoinBox.svelte';
	import Toasts from '../common/Toasts.svelte';
	import Footer from '../Footer.svelte';
	let { id, title, pages, modes, children }: { id: string; title: string; pages: string; modes: string; children: Snippet } = $props();
	let error = $state('');
	onMount(() => {
		(window as any).__app = app;
		classroom.init();
		app.ensureInit({ classCode: classroom.session?.classInfo.code ?? null }).catch((e) => (error = String(e?.message ?? e)));
	});
	const badge = { live: 'border-emerald-700 bg-emerald-50 text-emerald-900', preset: 'border-sky-700 bg-sky-50 text-sky-900', rule: 'border-amber-700 bg-amber-50 text-amber-900' };
</script>

<svelte:head><title>실험실 {id} · {title}</title></svelte:head>
<div class="flex min-h-screen flex-col bg-slate-100 text-slate-900">
	<header class="flex flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-3 py-2">
		<a class="text-sm text-indigo-800 underline" href="{base}/">← 탐험기</a>
		<h1 class="text-base font-bold">실험실 {id}. {title}</h1>
		<span class="text-xs text-slate-600">교재 {pages}쪽 · 동작: {modes}</span>
		<nav class="flex gap-1 text-xs" aria-label="실험실">
			{#each ['a', 'b', 'c', 'd', 'e'] as l}<a class="rounded border px-1.5 {l.toUpperCase() === id ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-400 hover:bg-slate-100'}" href="{base}/lab/{l}" aria-current={l.toUpperCase() === id ? 'page' : undefined}>{l.toUpperCase()}</a>{/each}
		</nav>
		<div class="ml-auto flex items-center gap-2">
			<JoinBox />
			{#if app.ready}
				<span class="rounded-full border px-2 py-0.5 text-xs font-semibold {badge[app.mode]}" data-testid="mode-badge" data-mode={app.mode}>{MODE_LABEL[app.mode]}</span>
				{#if !app.modelReady && app.progress && app.progress.state === 'downloading'}<span class="text-xs text-slate-600">모델 받는 중 {Math.round((app.progress.loadedBytes / (app.progress.totalBytes || 1)) * 100)}%</span>{/if}
			{/if}
		</div>
	</header>
	<main class="mx-auto w-full max-w-6xl flex-1 space-y-4 p-4">
		{#if error}<p class="rounded border border-red-700 bg-red-50 p-2 text-sm" role="alert">{error}</p>{/if}
		{#if app.ready}{@render children()}{:else}<p role="status">준비 중이에요…</p>{/if}
	</main>
	<Footer />
	<Toasts toasts={app.toasts} />
</div>
