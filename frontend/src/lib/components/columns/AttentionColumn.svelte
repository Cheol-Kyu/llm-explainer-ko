<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import { toWordMatrix } from '$lib/app/scene';
	import { UNAVAILABLE_IN_RULE } from '$lib/core/modeController';
	import Column from './Column.svelte';
	import Help from '../common/Help.svelte';
	import { ROW } from './rows';
	let { e }: { e: Engine } = $props();

	const s = $derived(e.scene);
	const M = $derived(s?.attention ? e.attentionMatrix(e.layer, e.head) : null);
	const view = $derived.by(() => {
		if (!M || !s) return null;
		if (e.attnUnit === 'word') {
			const { W, m } = toWordMatrix(M, s.T, e.wordIndex);
			return { n: W, m, labels: e.words };
		}
		return { n: s.T, m: M, labels: e.display };
	});
	const focus = $derived.by(() => {
		if (!view) return 0;
		if (e.focusToken === null) return view.n - 1;
		return e.attnUnit === 'word' ? e.wordIndex[e.focusToken] : e.focusToken;
	});
	const W = 92; // 호(arc) 영역 폭
	function arc(q: number, k: number) {
		const y1 = q * ROW + ROW / 2, y2 = k * ROW + ROW / 2;
		const bend = Math.min(W - 6, 10 + (q - k) * 9);
		return `M0,${y1} C${bend},${y1} ${bend},${y2} 0,${y2}`;
	}
	let recIdx = $state(0);
	function nextRec() {
		const r = s?.recommendedHeads ?? [];
		if (!r.length) return;
		const h = r[recIdx % r.length];
		recIdx++;
		e.layer = h.layer;
		e.head = h.head;
	}
	const isRec = $derived(typeof e.head === 'number' && (s?.recommendedHeads ?? []).some((h) => h.layer === e.layer && h.head === e.head));
</script>

<Column {e} id="attention" n={3} title="트랜스포머 블록 ×12 · 셀프어텐션" disabled={!s?.attention}>
	{#snippet help()}<Help term="selfAttention" />{/snippet}
	{#if s?.attention}
		<div class="mb-1 flex flex-wrap items-center gap-1 text-xs">
			<label>층<Help term="layer" />
				<select class="rounded border border-slate-400" bind:value={e.layer} data-testid="layer">
					{#each Array(12) as _, l}<option value={l}>{l + 1}</option>{/each}
				</select></label>
			<label>헤드<Help term="head" />
				<select class="rounded border border-slate-400" bind:value={e.head} data-testid="head">
					<option value="avg">평균</option>
					{#each Array(12) as _, h}
						<option value={h} disabled={!s.allHeads && !s.recommendedHeads.some((r) => r.layer === e.layer && r.head === h)}>{h + 1}</option>
					{/each}
				</select></label>
			{#if s.recommendedHeads.length}
				<button class="rounded border border-indigo-700 px-1.5 text-indigo-800 hover:bg-indigo-50" onclick={nextRec} data-testid="rec-head">추천 헤드</button>
			{/if}
			<span class="inline-flex overflow-hidden rounded border border-slate-400" role="group" aria-label="보기 단위">
				<button class="px-1.5 {e.attnUnit === 'token' ? 'bg-slate-800 text-white' : ''}" aria-pressed={e.attnUnit === 'token'} onclick={() => (e.attnUnit = 'token')}>토큰</button>
				<button class="px-1.5 {e.attnUnit === 'word' ? 'bg-slate-800 text-white' : ''}" aria-pressed={e.attnUnit === 'word'} onclick={() => (e.attnUnit = 'word')} data-testid="unit-word">어절</button>
			</span>
		</div>
		{#if view}
			<div class="flex" data-testid="attention-view">
				<ol class="min-w-0 flex-1" aria-label="어텐션: 행을 고르면 그 {e.attnUnit === 'word' ? '어절' : '토큰'}이 참고하는 앞쪽을 보여 줘요">
					{#each view.labels as lab, i}
						<li style="height:{ROW}px" class="flex items-center" data-row={e.attnUnit === 'token' ? i : undefined}>
							<button
								class="max-w-full truncate rounded px-1 text-left text-sm {i === focus ? 'bg-indigo-700 font-semibold text-white' : i > focus ? 'text-slate-400 line-through decoration-dotted' : 'text-slate-900 hover:bg-slate-100'}"
								onclick={() => (e.focusToken = e.attnUnit === 'word' ? e.wordIndex.indexOf(i) : i)}
								title={i > focus ? '뒤쪽이라 볼 수 없어요' : `${(view.m[focus * view.n + i] * 100).toFixed(1)}%`}>{lab}</button>
						</li>
					{/each}
				</ol>
				<svg width={W} height={view.n * ROW} class="shrink-0" role="img" aria-label="'{view.labels[focus]}'이(가) 앞쪽을 참고하는 정도(굵을수록 많이)">
					{#each Array(view.n) as _, q}
						{#if q !== focus}
							{#each Array(q + 1) as __, k}
								{@const w = view.m[q * view.n + k]}
								{#if w > 0.15}<path d={arc(q, k)} fill="none" stroke="#94a3b8" stroke-opacity={0.15 + 0.25 * w} stroke-width={0.5 + 3 * w} />{/if}
							{/each}
						{/if}
					{/each}
					{#each Array(focus + 1) as _, k}
						{@const w = view.m[focus * view.n + k]}
						<path d={arc(focus, k)} fill="none" stroke="#4338ca" stroke-opacity={0.25 + 0.75 * w} stroke-width={0.75 + 11 * w} data-testid="focus-arc" data-weight={w.toFixed(4)} />
						<text x={W - 2} y={k * ROW + ROW / 2 + 4} text-anchor="end" font-size="10" fill="#1e293b">{(w * 100).toFixed(0)}%</text>
					{/each}
				</svg>
			</div>
			<p class="mt-1 text-[11px] leading-snug text-slate-600">
				GPT 계열은 <strong>앞쪽 토큰만</strong> 볼 수 있어요(뒤쪽은 회색). 헤드마다 주목하는 관계가 달라요.
				{#if e.head === 'avg'}지금은 12개 헤드의 평균이에요.{:else if isRec}지금은 추천 헤드예요.{/if}
				많은 헤드가 첫 토큰에 큰 값을 두는데, 이는 '쉬어 가는 자리'처럼 쓰이는 현상이에요.
			</p>
		{:else}
			<p class="rounded border border-dashed border-slate-400 p-2 text-sm text-slate-700" data-testid="head-unavailable">
				이 장면은 헤드 평균과 추천 헤드만 미리 계산했어요. 헤드를 '평균'이나 추천 헤드로 바꿔 보세요.
			</p>
		{/if}
	{:else}
		<div class="rounded border border-dashed border-amber-600 bg-amber-50 p-2 text-sm text-amber-900" data-testid="unavailable-attention">
			<p>{UNAVAILABLE_IN_RULE}</p>
			<button class="mt-2 rounded border border-amber-700 px-2 py-0.5 text-sm" onclick={() => e.choosePreset('attn-1')}>교재 예문으로 보기</button>
		</div>
	{/if}
</Column>
