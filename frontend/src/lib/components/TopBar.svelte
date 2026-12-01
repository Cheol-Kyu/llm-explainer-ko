<script lang="ts">
	import { base } from '$lib/paths';
	import type { Engine } from '$lib/app/engine.svelte';
	import { MODE_LABEL } from '$lib/core/modeController';
	import Help from './common/Help.svelte';
	import JoinBox from './JoinBox.svelte';
	let { e }: { e: Engine } = $props();
	let draft = $state('');
	$effect(() => {
		draft = e.text;
	});
	const badge = { live: 'border-emerald-700 bg-emerald-50 text-emerald-900', preset: 'border-sky-700 bg-sky-50 text-sky-900', rule: 'border-amber-700 bg-amber-50 text-amber-900' };
	const icon = { live: '●', preset: '◆', rule: '▲' };
	const mb = (b: number) => (b / 2 ** 20).toFixed(0);
	const selectedPreset = $derived(e.presets.find((p) => p.prompt === e.presetPrompt)?.id ?? '');
</script>

<header class="border-b border-slate-300 bg-white px-3 py-2">
	<div class="flex flex-wrap items-center gap-2">
		<h1 class="mr-2 text-base font-bold text-slate-900">LLM 작동 원리 탐험기</h1>

		<form class="flex min-w-[18rem] flex-1 items-center gap-1" onsubmit={(ev) => { ev.preventDefault(); e.setText(draft); }}>
			<label for="input-text" class="sr-only">입력 문장</label>
			<input id="input-text" class="min-w-0 flex-1 rounded border border-slate-400 px-2 py-1 text-sm" bind:value={draft} maxlength="200" placeholder="문장을 입력하세요" data-testid="input" />
			<span class="whitespace-nowrap text-xs text-slate-600" data-testid="remaining">남은 토큰 {e.remaining}</span>
			<button class="rounded border border-slate-500 px-2 py-1 text-sm hover:bg-slate-100" type="submit">입력</button>
		</form>

		<label class="flex items-center gap-1 text-sm">
			<span class="text-slate-700">교재 예문</span>
			<select class="max-w-[12rem] rounded border border-slate-400 px-1 py-1 text-sm" value={selectedPreset} onchange={(ev) => e.choosePreset((ev.target as HTMLSelectElement).value)} data-testid="preset-select">
				<option value="" disabled>예문 고르기</option>
				{#each e.presets as p}<option value={p.id}>{p.page ? `${p.page}쪽 · ` : ''}{p.prompt}</option>{/each}
			</select>
		</label>

		<button class="rounded bg-indigo-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50" onclick={() => e.generate()} disabled={e.busy || !e.scene || e.remaining <= 0} data-testid="generate">다음 토큰 생성</button>
	</div>

	<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
		<label class="flex items-center gap-2">
			<span>온도<Help term="temperature" /></span>
			<input type="range" min="0.1" max="2" step="0.1" bind:value={e.temperature} aria-valuetext={`온도 ${e.temperature.toFixed(1)}`} data-testid="temperature" />
			<output class="w-8 tabular-nums">{Number(e.temperature).toFixed(1)}</output>
		</label>

		<fieldset class="flex items-center gap-1">
			<legend class="sr-only">선택 방식</legend>
			<span>선택 방식<Help term="sampling" /></span>
			<label class="cursor-pointer rounded border px-2 py-0.5 {e.selection === 'greedy' ? 'border-indigo-700 bg-indigo-50 font-semibold' : 'border-slate-400'}">
				<input class="sr-only" type="radio" name="sel" value="greedy" bind:group={e.selection} />가장 높은 확률만 선택</label>
			<label class="cursor-pointer rounded border px-2 py-0.5 {e.selection === 'sample' ? 'border-indigo-700 bg-indigo-50 font-semibold' : 'border-slate-400'}">
				<input class="sr-only" type="radio" name="sel" value="sample" bind:group={e.selection} />확률에 따라 뽑기</label>
		</fieldset>

		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={e.advanced} data-testid="advanced" />심화 보기</label>
		<label class="flex items-center gap-1"><input type="checkbox" bind:checked={e.seedFixed} data-testid="seed" />수업용 시드 고정</label>
		{#if e.seedFixed}<label class="flex items-center gap-1 text-xs">시드<input type="number" class="w-20 rounded border border-slate-400 px-1" bind:value={e.seed} /></label>{/if}
		{#if e.advanced}
			<label class="flex items-center gap-1 text-xs">top-k(0 = 끔)<input type="number" min="0" max="200" class="w-16 rounded border border-slate-400 px-1" bind:value={e.topK} /></label>
		{/if}
		<label class="flex items-center gap-1 text-xs"><input type="checkbox" bind:checked={e.animate} />흐름 애니메이션</label>
		<label class="flex items-center gap-1 text-xs"><input type="checkbox" checked={e.present} onchange={(ev) => e.setPresent((ev.target as HTMLInputElement).checked)} data-testid="present" />수업 진행 모드</label>

		<nav class="flex items-center gap-1 text-xs" aria-label="실험실">
			<span class="text-slate-600">실험실</span>
			{#each ['a', 'b', 'c', 'd', 'e'] as l}<a class="rounded border border-slate-400 px-1.5 hover:bg-slate-100" href="{base}/lab/{l}">{l.toUpperCase()}</a>{/each}
		</nav>
		<JoinBox />
		<div class="ml-auto flex items-center gap-2">
			<span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm font-semibold {badge[e.mode]}" data-testid="mode-badge" data-mode={e.mode}>
				<span aria-hidden="true">{icon[e.mode]}</span>{MODE_LABEL[e.mode]}
			</span>
			<Help term={e.mode === 'live' ? 'modeLive' : e.mode === 'preset' ? 'modePreset' : 'modeRule'} />
			{#if e.progress && !e.modelReady && e.progress.state !== 'idle'}
				<span class="flex items-center gap-1 text-xs text-slate-700" data-testid="model-progress">
					모델 {mb(e.progress.loadedBytes)}/{mb(e.progress.totalBytes)}MB
					<progress class="w-20" max={e.progress.totalBytes || 1} value={e.progress.loadedBytes}></progress>
					{#if e.progress.state === 'paused'}
						<button class="rounded border border-slate-400 px-1" onclick={() => e.loadModel()}>재개</button>
					{:else if e.progress.state === 'downloading'}
						<button class="rounded border border-slate-400 px-1" onclick={() => e.pauseModel()}>일시정지</button>
					{/if}
				</span>
			{:else if e.modelError}
				<span class="text-xs text-red-800" role="alert">모델을 받지 못했어요: {e.modelError}
					<button class="rounded border border-slate-400 px-1" onclick={() => e.loadModel()}>다시</button></span>
			{:else if !e.modelReady && e.device && !e.device.canRunModel}
				<span class="max-w-[16rem] truncate text-xs text-slate-600" title={e.device.reasons.join(', ')}>실시간 모드 불가: {e.device.reasons[0]}</span>
			{/if}
		</div>
	</div>
</header>
