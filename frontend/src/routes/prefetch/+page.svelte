<script lang="ts">
	import { base } from '$lib/paths';
	// 교사용 '모델 미리 받기': 수업 전에 각 PC에서 한 번 열어 두면 모델이 브라우저에 저장된다
	import { onMount } from 'svelte';
	import { app } from '$lib/app/shared';
	import { ModelManager } from '$lib/model/modelManager';
	import Footer from '$lib/components/Footer.svelte';

	let status = $state<{ version: string; cachedChunks: number; totalChunks: number; complete: boolean } | null>(null);
	let started = $state(false);
	let err = $state('');
	let mm: ModelManager | null = null;
	onMount(async () => {
		(window as any).__app = app;
		await app.ensureInit({ autoLoadModel: false });
		mm = new ModelManager((app.config?.manifestPath ?? '').replace(/\/manifest\.json$/, ''));
		try {
			status = await mm.cacheStatus();
		} catch (e) {
			err = String((e as Error).message ?? e);
		}
	});
	async function start() {
		started = true;
		await app.loadModel();
		if (mm) status = await mm.cacheStatus();
	}
	async function clear() {
		if (!mm || !confirm('이 컴퓨터에 저장된 모델을 지울까요? 다음에 다시 받아야 해요.')) return;
		await mm.clearCache();
		status = await mm.cacheStatus();
	}
	const mb = (b: number) => (b / 2 ** 20).toFixed(0);
	const pct = $derived(app.progress ? Math.round((app.progress.loadedBytes / (app.progress.totalBytes || 1)) * 100) : 0);
</script>

<svelte:head><title>모델 미리 받기 · LLM 작동 원리 탐험기</title></svelte:head>
<div class="flex min-h-screen flex-col bg-slate-100 text-slate-900">
	<main class="mx-auto w-full max-w-2xl flex-1 space-y-4 p-6">
		<h1 class="text-2xl font-bold">모델 미리 받기</h1>
		<p>수업 전에 이 화면을 각 컴퓨터에서 한 번 열고 <strong>[모델 받기]</strong>를 누르세요. 모델(KoGPT2, 약 124MB)을 브라우저에 저장해 두면 수업 시간에는 다시 받지 않아요.</p>

		{#if app.device}
			<section class="rounded-lg border border-slate-300 bg-white p-4 text-sm" data-testid="pf-device">
				<h2 class="font-semibold">이 컴퓨터</h2>
				{#if app.device.canRunModel}
					<p class="text-emerald-800">✔ 실시간 모드를 쓸 수 있어요. (메모리 {app.device.deviceMemoryGB ?? '알 수 없음'}GB · 코어 {app.device.cores}개)</p>
				{:else}
					<p class="text-amber-900">▲ 이 컴퓨터는 사전 계산 모드로 수업해요: {app.device.reasons.join(', ')}</p>
				{/if}
			</section>
		{/if}

		<section class="rounded-lg border border-slate-300 bg-white p-4" data-testid="pf-status">
			<h2 class="font-semibold">저장 상태</h2>
			{#if status}
				<p class="mt-1 text-lg" data-testid="pf-state">
					{#if app.modelReady}<span class="text-emerald-800">✔ 받기 완료 · 모델 버전 {status.version} · 바로 쓸 수 있어요</span>
					{:else if status.complete}<span class="text-emerald-800">✔ 받아 둔 모델이 있어요(버전 {status.version})</span>
					{:else}<span>저장된 조각 {status.cachedChunks} / {status.totalChunks}</span>{/if}
				</p>
			{/if}
			{#if app.progress && started && !app.modelReady}
				<p class="mt-2 text-sm">받는 중 {mb(app.progress.loadedBytes)} / {mb(app.progress.totalBytes)}MB ({pct}%)</p>
				<progress class="h-4 w-full" max="100" value={pct} aria-label="모델 받기 진행률"></progress>
			{/if}
			{#if app.modelError}<p class="mt-2 text-sm text-red-800" role="alert">모델을 받지 못했어요: {app.modelError}</p>{/if}
			{#if err}<p class="mt-2 text-sm text-red-800" role="alert">{err}</p>{/if}
			<div class="mt-3 flex flex-wrap gap-2">
				<button class="rounded bg-indigo-700 px-4 py-2 text-lg font-semibold text-white disabled:opacity-50" onclick={start} disabled={app.modelReady || (started && app.progress?.state === 'downloading')} data-testid="pf-start">{status?.complete ? '저장된 모델 확인하기' : '모델 받기'}</button>
				{#if app.progress?.state === 'downloading'}<button class="rounded border border-slate-500 px-3" onclick={() => app.pauseModel()}>일시정지</button>{/if}
				{#if app.progress?.state === 'paused'}<button class="rounded border border-slate-500 px-3" onclick={start}>이어 받기</button>{/if}
				<button class="rounded border border-slate-400 px-3 text-sm" onclick={clear}>저장된 모델 지우기</button>
			</div>
		</section>
		<p class="text-sm text-slate-700">학교망이 느리면 한꺼번에 받지 말고 모둠별로 나누어 받으세요. 받는 동안에도 <a class="text-indigo-800 underline" href="{base}/">탐험기</a>는 사전 계산 모드로 바로 쓸 수 있어요. 보안 연결(HTTPS)이 아니면 모델을 저장할 수 없어요.</p>
	</main>
	<Footer />
</div>
