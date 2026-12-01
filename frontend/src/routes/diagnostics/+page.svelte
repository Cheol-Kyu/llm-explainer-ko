<script lang="ts">
	import { u } from '$lib/paths';
	// 진단 화면: 기기 점검 · 모델 캐시 상태 · 모델 받기(일시정지/재개) · 골든 자가 시험 · 추론 시간 측정
	// Phase 7 의 교사용 '모델 미리 받기' 화면이 이 기능을 재사용한다.
	import { onMount } from 'svelte';
	import { checkDevice, type DeviceReport } from '$lib/model/device';
	import { ModelManager, type Progress } from '$lib/model/modelManager';
	import { KoTokenizer } from '$lib/model/tokenizer';
	import { InferenceClient } from '$lib/worker/inferenceClient';
	import { runSelfTest, type SelfTestRow } from '$lib/model/selftest';
	import { modelBaseUrl, ORT_WASM_PATH } from '$lib/config';
	import { textToWordSequence } from '$lib/core/wordTokenize';
	import { PresetStore } from '$lib/data/presetStore';
	import { RuleModel } from '$lib/core/ruleModel';
	import { ModeController } from '$lib/core/modeController';
	import { softmaxWithTemperature, topK } from '$lib/core/probability';

	let device = $state<DeviceReport | null>(null);
	let progress = $state<Progress | null>(null);
	let cache = $state<{ cachedChunks: number; totalChunks: number; version: string } | null>(null);
	let initInfo = $state<{ createMs: number; warmupMs: number; loadMs: number; fold: boolean; threads: number } | null>(null);
	let rows = $state<SelfTestRow[]>([]);
	let bench = $state<{ T: number; ms: number; nextTokenMs: number } | null>(null);
	let error = $state('');

	const mm = new ModelManager(modelBaseUrl());
	let client: InferenceClient | null = null;
	let tok: KoTokenizer | null = null;

	onMount(async () => {
		mm.onProgress((p) => (progress = { ...p }));
		device = await checkDevice();
		try {
			cache = await mm.cacheStatus();
		} catch (e) {
			error = String(e);
		}
		(window as any).__diag = {
			load, selfTest, benchmark, incrementalCheck, mm, textToWordSequence,
			get device() { return device; },
			async bpe(text: string) { tok ??= await KoTokenizer.load(`${modelBaseUrl()}/tokenizer`); return tok.tokenize(text); },
			modes: { store: new PresetStore(u('/data')), RuleModel, ModeController, softmaxWithTemperature, topK },
			async live(ids: number[], full = false) { return client!.run(ids, full); }
		};
	});

	async function load(opts?: { fold?: boolean; threads?: number }) {
		error = '';
		const t0 = performance.now();
		try {
			tok ??= await KoTokenizer.load(`${modelBaseUrl()}/tokenizer`);
			const buf = await mm.load();
			const fold = opts?.fold ?? device!.runtime.fold;
			const threads = opts?.threads ?? device!.runtime.threads;
			client?.terminate();
			client = new InferenceClient();
			const r = await client.init(buf, { wasmPaths: ORT_WASM_PATH, fold, threads });
			initInfo = { ...r, loadMs: performance.now() - t0, fold, threads };
			cache = await mm.cacheStatus();
			return initInfo;
		} catch (e) {
			if (String(e).includes('paused')) return null;
			error = String((e as Error).message ?? e);
			throw e;
		}
	}

	async function selfTest() {
		const g = await fetch(u(`/data/golden.json`)).then((r) => (r.ok ? r.json() : null));
		if (!g) throw new Error('golden.json 없음');
		rows = await runSelfTest(tok!, client!, g.items);
		return rows;
	}

	/** 이어서 계산 검증: 앞부분을 먼저 계산한 뒤 1토큰씩 덧붙인 결과 == 처음부터 계산한 결과 */
	async function incrementalCheck(prompt: string, steps = 3) {
		const ids = tok!.tokenize(prompt).ids;
		const extra = [1000, 2000, 3000].slice(0, steps);
		let maxLogit = 0, maxAttn = 0;
		const times: number[] = [];
		await client!.run(ids);
		for (let s = 1; s <= steps; s++) {
			const seq = [...ids, ...extra.slice(0, s)];
			const inc = await client!.run(seq);
			times.push(inc.ms);
			const ref = await client!.run(seq, true);
			for (let i = 0; i < inc.logitsLast.length; i++) maxLogit = Math.max(maxLogit, Math.abs(inc.logitsLast[i] - ref.logitsLast[i]));
			for (let i = 0; i < inc.attn.length; i++) maxAttn = Math.max(maxAttn, Math.abs(inc.attn[i] - ref.attn[i]));
			if (inc.computedTokens !== 1) throw new Error('이어서 계산이 쓰이지 않음');
		}
		return { maxLogit, maxAttn, incMs: times };
	}

	async function benchmark(T = 32, n = 3) {
		const ids = Array.from({ length: T }, (_, i) => 100 + i);
		const times: number[] = [];
		for (let i = 0; i < n; i++) times.push((await client!.run([...ids.slice(0, -1), 1000 + i], true)).ms);
		times.sort((a, b) => a - b);
		// 다음 토큰 생성 1회(앞 T-1 개는 이어서 계산)
		const inc: number[] = [];
		await client!.run(ids.slice(0, -1), true);
		for (let i = 0; i < n; i++) inc.push((await client!.run([...ids.slice(0, -1), 2000 + i])).ms);
		inc.sort((a, b) => a - b);
		bench = { T, ms: times[Math.floor(n / 2)], nextTokenMs: inc[Math.floor(n / 2)] };
		return bench;
	}

	const mb = (b: number) => (b / 2 ** 20).toFixed(1);
</script>

<svelte:head><title>진단 · LLM 작동 원리 탐험기</title></svelte:head>

<main class="mx-auto max-w-3xl space-y-6 p-6 text-slate-800">
	<h1 class="text-2xl font-bold">진단: 이 컴퓨터에서 모델을 쓸 수 있을까요?</h1>

	<section class="rounded border p-4" data-testid="device">
		<h2 class="mb-2 font-semibold">기기 점검</h2>
		{#if device}
			<ul class="text-sm">
				<li>WASM SIMD: {device.wasmSimd ? '지원' : '미지원'}</li>
				<li>보안 연결: {device.secureContext ? '예' : '아니요'} · 교차 출처 격리(멀티스레드): {device.crossOriginIsolated ? '예' : '아니요'}</li>
				<li>메모리: {device.deviceMemoryGB ?? '알 수 없음'}GB · CPU 코어: {device.cores} · 등급: {device.tier}</li>
				<li>저장 공간 여유: {device.storageFreeMB ?? '알 수 없음'}MB</li>
				<li>실행 설정: {device.runtime.fold ? '빠르게(가중치 미리 풀기)' : '메모리 절약'} · 스레드 {device.runtime.threads}</li>
			</ul>
			<p class="mt-2 font-medium" data-testid="can-run">
				{device.canRunModel ? '실시간 모드를 쓸 수 있어요.' : '사전 계산 모드로 시작해요: ' + device.reasons.join(', ')}
			</p>
		{/if}
	</section>

	<section class="rounded border p-4">
		<h2 class="mb-2 font-semibold">모델 (KoGPT2, CC BY-NC-SA 4.0)</h2>
		{#if cache}<p class="text-sm" data-testid="cache">버전 {cache.version} · 저장된 조각 {cache.cachedChunks}/{cache.totalChunks}</p>{/if}
		{#if progress}
			<p class="text-sm" data-testid="progress">
				상태: {progress.state} · {mb(progress.loadedBytes)} / {mb(progress.totalBytes)} MB
				{progress.fromCache ? '(저장된 모델 사용)' : ''}
			</p>
			<progress class="w-full" max={progress.totalBytes || 1} value={progress.loadedBytes}></progress>
		{/if}
		<div class="mt-2 flex gap-2">
			<button class="rounded bg-indigo-600 px-3 py-1 text-white" onclick={() => load()}>모델 받기/불러오기</button>
			<button class="rounded border px-3 py-1" onclick={() => mm.pause()}>일시정지</button>
			<button class="rounded border px-3 py-1" onclick={async () => { await mm.clearCache(); cache = await mm.cacheStatus(); }}>저장된 모델 지우기</button>
		</div>
		{#if initInfo}
			<p class="mt-2 text-sm" data-testid="init">
				준비 완료 · 전체 {initInfo.loadMs.toFixed(0)}ms (세션 {initInfo.createMs.toFixed(0)}ms, 워밍업 {initInfo.warmupMs.toFixed(0)}ms)
			</p>
		{/if}
		{#if error}<p class="mt-2 text-sm text-red-700" role="alert">{error}</p>{/if}
	</section>

	{#if initInfo}
		<section class="rounded border p-4">
			<h2 class="mb-2 font-semibold">자가 시험</h2>
			<div class="flex gap-2">
				<button class="rounded border px-3 py-1" onclick={selfTest}>골든 비교</button>
				<button class="rounded border px-3 py-1" onclick={() => benchmark()}>32토큰 추론 시간</button>
			</div>
			{#if bench}<p class="mt-2 text-sm">32토큰 1회 추론: {bench.ms.toFixed(0)}ms · 다음 토큰 1개(이어서 계산): {bench.nextTokenMs.toFixed(0)}ms</p>{/if}
			{#if rows.length}
				<table class="mt-2 w-full text-left text-xs">
					<thead><tr><th>예문</th><th>토큰</th><th>상위10 순서</th><th>확률 최대오차</th><th>ms</th></tr></thead>
					<tbody>
						{#each rows as r}
							<tr><td>{r.prompt}</td><td>{r.tokensMatch ? '일치' : '불일치'}</td><td>{r.top10Order ? '일치' : '다름'}</td><td>{r.maxProbErr.toExponential(1)}</td><td>{r.ms.toFixed(0)}</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	{/if}
</main>
