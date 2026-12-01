<script lang="ts">
	// 실험실 C: '그것을'은 무엇을 가리킬까? (교재 149쪽, 실시간·사전 계산 모드)
	// 값은 교재 예문의 사전 계산(= 같은 모델로 계산한 실제 값)에서 가져온다. 실시간 값과 같음(E2E 검증).
	import { app } from '$lib/app/shared';
	import { toWordMatrix } from '$lib/app/scene';
	import { wordIndexOf } from '$lib/core/tokenDisplay';
	import type { Preset } from '$lib/data/presetStore';
	import LabShell from '$lib/components/labs/LabShell.svelte';
	import ActivityBox from '$lib/components/ActivityBox.svelte';
	import Help from '$lib/components/common/Help.svelte';

	const EXAMPLES = [
		{ id: 'attn-1', full: '용호는 새 컴퓨터를 샀다. 집에 들어와 그것을 켰다', target: '컴퓨터를' },
		{ id: 'attn-2', full: '용호는 도서관에서 소설책을 빌린 후, 열람실로 들어와 그것을 완독했다', target: '소설책을' }
	];
	let exIdx = $state(0);
	let preset = $state<Preset | null>(null);
	let guess = $state<number | null>(null);
	let revealed = $state(false);
	let layer = $state(0);
	let head = $state<number | 'avg'>(0);

	$effect(() => {
		const ex = EXAMPLES[exIdx];
		guess = null;
		revealed = false;
		app.store.get(ex.id).then((p) => {
			preset = p;
			const r = p.raw.recommendedHeads[0];
			layer = r.layer;
			head = r.head;
		});
	});

	const view = $derived(preset?.view(0) ?? null);
	const words = $derived(preset?.raw.tokens.words ?? []);
	const wi = $derived(preset ? wordIndexOf(preset.raw.tokens.tokens) : []);
	const q = $derived(words.length - 1); // '그것을'
	function wordRow(l: number, h: number | 'avg') {
		if (!view) return [];
		const M = h === 'avg' ? view.attnHeadAvg.slice(l * view.T * view.T, (l + 1) * view.T * view.T) : view.attnFull!.slice((l * 12 + h) * view.T * view.T, (l * 12 + h + 1) * view.T * view.T);
		const { W, m } = toWordMatrix(M, view.T, wi);
		return Array.from({ length: W }, (_, k) => m[q * W + k]);
	}
	const row = $derived(wordRow(layer, head));
	const best = $derived(row.slice(0, q).reduce((b, v, k) => (v > row[b] ? k : b), 0));
	const targetIdx = $derived(words.indexOf(EXAMPLES[exIdx].target));
	// 144개 헤드 가운데, 자기 어절을 빼고 대상 어절을 가장 많이 보는 헤드 수
	const headStats = $derived.by(() => {
		if (!view?.attnFull) return null;
		let hit = 0;
		let firstWord = 0;
		for (let l = 0; l < 12; l++)
			for (let h = 0; h < 12; h++) {
				const r = wordRow(l, h).slice(0, q);
				const top = r.indexOf(Math.max(...r));
				if (top === targetIdx) hit++;
				if (top === 0) firstWord++;
			}
		return { hit, firstWord };
	});
	const isRec = $derived(typeof head === 'number' && (preset?.raw.recommendedHeads ?? []).some((r) => r.layer === layer && r.head === head));
	function nextRec() {
		const r = preset!.raw.recommendedHeads;
		const i = r.findIndex((x) => x.layer === layer && x.head === head);
		const n = r[(i + 1) % r.length];
		layer = n.layer;
		head = n.head;
	}
	const X0 = 20, GAP = 10;
	const chipW = (w: string) => 18 + w.length * 15;
	const xs = $derived.by(() => {
		let x = X0;
		return words.map((w) => { const c = x + chipW(w) / 2; x += chipW(w) + GAP; return c; });
	});
	const svgW = $derived(xs.length ? xs[xs.length - 1] + chipW(words[words.length - 1]) / 2 + 20 : 600);
</script>

<LabShell id="C" title="'그것을'은 무엇을 가리킬까?" pages="149" modes="실시간·사전 계산 모드">
	{#if app.teacherMode === 'RULE'}
		<p class="rounded border border-amber-700 bg-amber-50 p-3" data-testid="unavailable">선생님이 규칙 기반 모드로 정해 두었어요. 어텐션은 실시간·사전 계산 모드에서만 볼 수 있어요.</p>
	{:else}
		<div class="flex gap-2" role="tablist" aria-label="예문">
			{#each EXAMPLES as ex, i}
				<button role="tab" aria-selected={i === exIdx} class="rounded border px-2 py-1 text-sm {i === exIdx ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-400 bg-white'}" onclick={() => (exIdx = i)} data-testid="ex-{i + 1}">예문 {i + 1}</button>
			{/each}
		</div>
		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<p class="text-sm text-slate-700">교재 문장: 「{EXAMPLES[exIdx].full}」</p>
			<p class="text-xs text-slate-600">GPT 계열은 앞쪽 토큰만 보므로, 모델은 '그것을'까지만 보고 판단해요.</p>
			<h2 class="mt-2 font-semibold">① 먼저 예측해 보세요: '그것을'은 어느 어절을 가리킬까요?</h2>
			<div class="mt-1 flex flex-wrap gap-1" role="radiogroup" aria-label="예측">
				{#each words.slice(0, q) as w, k}
					<button role="radio" aria-checked={guess === k} class="rounded border px-2 py-0.5 {guess === k ? 'border-emerald-800 bg-emerald-100 font-semibold' : 'border-slate-400'}" onclick={() => (guess = k)} data-testid="guess-word">{w}</button>
				{/each}
				<span class="rounded border border-indigo-700 bg-indigo-700 px-2 py-0.5 font-semibold text-white">{words[q]}</span>
			</div>
			<button class="mt-2 rounded bg-indigo-700 px-3 py-1 text-white disabled:opacity-50" disabled={guess === null} onclick={() => (revealed = true)} data-testid="reveal">② 모델의 주목 보기</button>
		</section>

		{#if revealed && view}
			<section class="rounded-lg border border-slate-300 bg-white p-3" data-testid="reveal-box">
				<div class="flex flex-wrap items-center gap-2 text-sm">
					<h2 class="font-semibold">'그것을'이 앞 어절들을 참고하는 정도<Help term="attention" /></h2>
					<label>층 <select class="rounded border border-slate-400" bind:value={layer}>{#each Array(12) as _, l}<option value={l}>{l + 1}</option>{/each}</select></label>
					<label>헤드<Help term="head" /> <select class="rounded border border-slate-400" bind:value={head} data-testid="c-head"><option value="avg">평균</option>{#each Array(12) as _, h}<option value={h}>{h + 1}</option>{/each}</select></label>
					<button class="rounded border border-indigo-700 px-2 text-indigo-800" onclick={nextRec} data-testid="c-rec">추천 헤드</button>
					<span class="text-xs text-slate-600">{isRec ? '추천 헤드(교재 예문에서 실제로 찾은 헤드)' : head === 'avg' ? '12개 헤드 평균' : ''}</span>
				</div>
				<div class="mt-2 overflow-x-auto">
					<svg width={svgW} height="150" role="img" aria-label="'그것을'에서 앞 어절로 가는 화살표(굵을수록 많이 참고)">
						{#each words.slice(0, q) as _, k}
							{@const w = row[k]}
							{@const x1 = xs[q]}
							{@const x2 = xs[k]}
							{@const h = 30 + Math.min(80, (x1 - x2) * 0.25)}
							<path d="M{x1},112 C{x1},{112 - h} {x2},{112 - h} {x2},112" fill="none" stroke={k === best ? '#4338ca' : '#94a3b8'} stroke-width={0.75 + 14 * w} stroke-opacity={0.3 + 0.7 * w} data-testid="c-arrow" data-word={words[k]} data-weight={w.toFixed(4)} />
							<text x={(x1 + x2) / 2} y={112 - h * 0.78} text-anchor="middle" font-size="11" fill="#111827">{(w * 100).toFixed(0)}%</text>
						{/each}
						{#each words as w, k}
							<rect x={xs[k] - chipW(w) / 2} y="114" width={chipW(w)} height="26" rx="4" fill={k === q ? '#4338ca' : k === best ? '#e0e7ff' : '#f8fafc'} stroke={k === guess ? '#065f46' : '#94a3b8'} stroke-width={k === guess ? 3 : 1} />
							<text x={xs[k]} y="132" text-anchor="middle" font-size="14" fill={k === q ? '#fff' : '#111827'}>{w}</text>
						{/each}
					</svg>
				</div>
				<p class="mt-1 text-sm" data-testid="c-result">
					이 헤드는 <strong>{words[best]}</strong>에 가장 많이 주목해요({(row[best] * 100).toFixed(0)}%).
					내 예측 <strong>{words[guess ?? 0]}</strong>{best === guess ? '과(와) 같아요!' : '과(와) 달라요.'}
					{#if best === 0 && targetIdx !== 0}첫 어절에 값이 몰리는 것은 많은 헤드가 첫 자리를 '쉬어 가는 곳'처럼 쓰기 때문이에요.{/if}
				</p>
				{#if headStats}
					<p class="mt-1 text-sm text-slate-700" data-testid="c-heads">
						<strong>헤드마다 주목하는 관계가 달라요.</strong> 144개 헤드 가운데 '{words[targetIdx]}'를 가장 많이 보는 헤드는 <strong>{headStats.hit}개</strong>, 첫 어절('{words[0]}')을 가장 많이 보는 헤드는 {headStats.firstWord}개예요. 층·헤드를 바꿔 보세요.
					</p>
				{/if}
			</section>
		{/if}

		<div class="grid gap-3 md:grid-cols-3">
			<ActivityBox code="A4-1" choices={['용호는', '도서관에서', '소설책을', '열람실로']} payload={{ example: EXAMPLES[exIdx].id, guess: guess === null ? null : words[guess] }} />
			<ActivityBox code="A4-2" />
			<ActivityBox code="A4-3" />
		</div>
	{/if}
</LabShell>
