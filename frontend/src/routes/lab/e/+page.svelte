<script lang="ts">
	// 실험실 E: 온도와 샘플링 (교재 150~151쪽)
	// 모드 1 교재 표(모든 모드) · 모드 2 실제 KoGPT2(실시간·사전 계산 — 「달면 삼키고 쓰면」 교재 예문은 같은 모델로 미리 계산해 둠)
	import { onMount } from 'svelte';
	import { app } from '$lib/app/shared';
	import { applyTemperatureToProbs, softmaxWithTemperature, topK } from '$lib/core/probability';
	import { selectToken } from '$lib/core/sampling';
	import { mulberry32, randomSeed } from '$lib/core/prng';
	import { displayToken } from '$lib/core/tokenDisplay';
	import type { Preset } from '$lib/data/presetStore';
	import LabShell from '$lib/components/labs/LabShell.svelte';
	import ActivityBox from '$lib/components/ActivityBox.svelte';
	import ExampleLabel from '$lib/components/textbook/ExampleLabel.svelte';
	import Help from '$lib/components/common/Help.svelte';

	const BOOK = [{ w: '토한다', p: 0.29 }, { w: '뱉는다', p: 0.5 }, { w: '웃는다', p: 0.01 }, { w: '재밌다', p: 0.2 }];
	let source = $state<'book' | 'model'>('book');
	let T = $state(1);
	let preset = $state<Preset | null>(null);
	onMount(async () => {
		await app.ensureInit();
		preset = await app.store.get('gen-1');
	});

	const bookP = $derived(applyTemperatureToProbs(BOOK.map((b) => b.p), T));
	// 실제 KoGPT2: 전체 51,200개 점수(교재 예문 루트 = 정확한 값)
	const model = $derived.by(() => {
		if (!preset || !app.tok) return null;
		const v = preset.view(0);
		const p = softmaxWithTemperature(v.scores.values, T);
		const blocked = app.blockedFor(v.ids);
		const top = topK(p, 8).map((c) => ({ id: c.id, w: displayToken(app.tok!.idsToTokens([c.id])[0]), p: c.prob, blocked: blocked(c.id) }));
		return { ids: v.ids, p, top, blocked };
	});
	// '뱉는다'는 한 토큰이 아니다: '␣' 다음 '뱉' (트리에 미리 계산된 실제 값, 온도 1 기준)
	const two = $derived.by(() => {
		if (!preset || !app.tok) return null;
		const space = app.tok.encodeIds(' 뱉')[0];
		const spit = app.tok.encodeIds(' 뱉')[1];
		const root = preset.view(0);
		const p0 = softmaxWithTemperature(root.scores.values, 1);
		const rank0 = topK(p0, 50).findIndex((c) => c.id === space) + 1;
		const kid = root.children.find((c) => c.tokenId === space);
		if (!kid) return { space: p0[space], rank0, spit: null };
		const v = preset.view(kid.nodeIndex);
		const pk = softmaxWithTemperature(v.scores.values, 1);
		const j = Array.from(v.scores.ids!).indexOf(spit);
		return { space: p0[space], rank0, spit: j >= 0 ? pk[j] : null };
	});

	// 100번 뽑아 보기
	interface Run { T: number; source: string; counts: { w: string; n: number }[] }
	let runs = $state<Run[]>([]);
	function draw100() {
		const rng = app.seedFixed ? mulberry32(app.seed) : mulberry32(randomSeed());
		const counts = new Map<string, number>();
		if (source === 'book') {
			for (let i = 0; i < 100; i++) {
				const w = BOOK[selectToken(Float64Array.from(bookP), 'sample', rng).id].w;
				counts.set(w, (counts.get(w) ?? 0) + 1);
			}
			const order = BOOK.map((b) => b.w);
			runs = [...runs.slice(-2), { T, source: '교재 표', counts: order.map((w) => ({ w, n: counts.get(w) ?? 0 })) }];
		} else if (model) {
			const shown = new Set(model.top.map((t) => t.id));
			for (let i = 0; i < 100; i++) {
				const id = selectToken(model.p, 'sample', rng, model.blocked).id;
				const k = shown.has(id) ? displayToken(app.tok!.idsToTokens([id])[0]) : '그 밖의 후보';
				counts.set(k, (counts.get(k) ?? 0) + 1);
			}
			const order = [...model.top.filter((t) => !t.blocked).map((t) => t.w), '그 밖의 후보'];
			runs = [...runs.slice(-2), { T, source: '실제 KoGPT2', counts: order.map((w) => ({ w, n: counts.get(w) ?? 0 })) }];
		}
	}
	const pct = (p: number) => (p * 100).toFixed(p < 0.1 ? 1 : 0) + '%';
</script>

<LabShell id="E" title="온도와 샘플링 실험실" pages="150~151" modes="교재 표는 모든 모드, 실제 KoGPT2는 실시간·사전 계산 모드">
	<section class="rounded-lg border border-slate-300 bg-white p-3">
		<p class="text-lg">달면 삼키고 쓰면 <span class="rounded border-2 border-dashed border-slate-500 px-3">□</span></p>
		<div class="mt-2 flex flex-wrap items-center gap-3 text-sm">
			<span class="inline-flex overflow-hidden rounded border border-slate-500" role="group" aria-label="확률 출처">
				<button class="px-2 {source === 'book' ? 'bg-slate-800 text-white' : ''}" aria-pressed={source === 'book'} onclick={() => (source = 'book')} data-testid="e-book">모드 1: 교재 표</button>
				<button class="px-2 {source === 'model' ? 'bg-slate-800 text-white' : ''}" aria-pressed={source === 'model'} onclick={() => (source = 'model')} data-testid="e-model">모드 2: 실제 KoGPT2</button>
			</span>
			<label class="flex items-center gap-2">온도<Help term="temperature" />
				<input type="range" min="0.1" max="2" step="0.1" bind:value={T} data-testid="e-temp" /><output class="w-8 tabular-nums">{Number(T).toFixed(1)}</output></label>
			<label class="flex items-center gap-1 text-xs"><input type="checkbox" bind:checked={app.seedFixed} />수업용 시드 고정</label>
		</div>
	</section>

	<div class="grid gap-3 lg:grid-cols-2">
		<section class="rounded-lg border border-slate-300 bg-white p-3" data-testid="e-book-box">
			<h2 class="font-semibold">교재 표 <ExampleLabel kind="textbook" /></h2>
			<p class="text-xs text-slate-600">교재 예시 확률에 온도를 적용(p<sup>1/T</sup> 후 합이 1이 되게)</p>
			{#each BOOK as b, i}
				<div class="mt-1 grid grid-cols-[4rem_1fr_3.5rem] items-center gap-2 text-sm" data-testid="e-book-row">
					<span>{b.w}</span><span class="h-4 rounded bg-slate-100"><span class="bar block h-full rounded bg-amber-500" style="width:{bookP[i] * 100}%"></span></span>
					<span class="tabular-nums text-right" data-testid="e-book-p">{bookP[i].toFixed(2)}</span>
				</div>
			{/each}
			<p class="mt-1 text-xs text-slate-600">온도 1에서는 교재 값(0.29 · 0.50 · 0.01 · 0.20) 그대로예요.</p>
		</section>
		<section class="rounded-lg border border-slate-300 bg-white p-3" data-testid="e-model-box">
			<h2 class="font-semibold">실제 KoGPT2 (51,200개 후보 중 상위 8개)</h2>
			<p class="text-xs text-slate-600">같은 모델로 미리 계산한 실제 값이에요(실시간 계산과 같음). <strong>교재 표와 다를 수 있어요.</strong></p>
			{#if model}
				{#each model.top as t}
					<div class="mt-1 grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-2 text-sm">
						<span class="truncate">{t.blocked ? '■■' : t.w}</span><span class="h-4 rounded bg-slate-100"><span class="bar block h-full rounded bg-indigo-600" style="width:{(t.p / model.top[0].p) * 100}%"></span></span>
						<span class="tabular-nums text-right">{pct(t.p)}</span>
					</div>
				{/each}
				{#if two}
					<p class="mt-2 rounded bg-slate-50 p-2 text-xs text-slate-800" data-testid="e-two-step">
						'뱉는다'는 이 모델에서 한 토큰이 아니라 <strong>'␣' + '뱉' + '는' + '다'</strong>로 나뉘어요. 온도 1에서 먼저 '␣'(띄어쓰기)가 {two.rank0}위({pct(two.space)}),
						그다음 '뱉'이 {two.spit !== null ? pct(two.spit) : '—'}예요. 모델은 '뱉는다'를 알지만 <strong>두 단계에 나누어</strong> 골라요.
					</p>
				{/if}
			{:else}<p role="status">불러오는 중…</p>{/if}
		</section>
	</div>

	<section class="rounded-lg border border-slate-300 bg-white p-3">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="font-semibold">100번 뽑아 보기<Help term="sampling" /></h2>
			<button class="rounded bg-indigo-700 px-3 py-1 text-sm text-white" onclick={draw100} data-testid="e-draw">{source === 'book' ? '교재 표' : '실제 KoGPT2'}로 100번 뽑기 (온도 {Number(T).toFixed(1)})</button>
			<button class="rounded border border-slate-400 px-2 text-sm" onclick={() => (runs = [])}>지우기</button>
		</div>
		<p class="text-xs text-slate-600">온도를 바꿔 가며 뽑아 보고 히스토그램을 비교하세요(최근 3번). 확률에 따라 뽑기 때문에 할 때마다 조금씩 달라요{app.seedFixed ? '(지금은 시드 고정)' : ''}.</p>
		<div class="mt-2 grid gap-3 md:grid-cols-3" data-testid="e-runs">
			{#each runs as r}
				<figure class="rounded border border-slate-200 p-2" data-testid="e-run">
					<figcaption class="text-xs font-semibold">{r.source} · 온도 {Number(r.T).toFixed(1)}</figcaption>
					{#each r.counts as c}
						<div class="mt-0.5 grid grid-cols-[5rem_1fr_2rem] items-center gap-1 text-xs">
							<span class="truncate">{c.w}</span><span class="h-3 rounded bg-slate-100"><span class="block h-full rounded bg-emerald-600" style="width:{c.n}%"></span></span><span class="tabular-nums text-right" data-testid="e-count">{c.n}</span>
						</div>
					{/each}
				</figure>
			{/each}
		</div>
	</section>

	<div class="grid gap-3 md:grid-cols-2">
		<ActivityBox code="A5-2" />
		<ActivityBox code="A5-3" />
	</div>
</LabShell>

<style>
	.bar { transition: width 0.3s ease; }
	@media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
</style>
