<script lang="ts">
	import { u } from '$lib/paths';
	// 실험실 B: 임베딩 지도와 코사인 유사도 (교재 147~148쪽)
	// 지도·단어 쌍: 모든 모드(사전 계산 좌표) / 자유 입력 문장 유사도: 실시간 모드
	import { onMount } from 'svelte';
	import { app } from '$lib/app/shared';
	import LabShell from '$lib/components/labs/LabShell.svelte';
	import ActivityBox from '$lib/components/ActivityBox.svelte';
	import ExampleLabel from '$lib/components/textbook/ExampleLabel.svelte';
	import Help from '$lib/components/common/Help.svelte';

	interface Method { title: string; xy: number[][]; explainedVariance: number[]; separation: { score: number }; cosine: number[][] }
	interface MapData { words: string[]; groups: string[]; tokens: string[][]; methods: Record<'A' | 'B', Method>; pairs: { a: string; b: string; tokEmbCos: number; hiddenCos: number }[] }
	let data = $state<MapData | null>(null);
	let method = $state<'A' | 'B'>('A');
	let sel = $state<number[]>([]);
	onMount(async () => {
		data = await fetch(u('/data/embedding-map.json')).then((r) => r.json());
		sel = [data!.words.indexOf('강아지'), data!.words.indexOf('고양이')];
	});

	const GROUP_STYLE: Record<string, { color: string; shape: string }> = {
		동물: { color: '#1d4ed8', shape: 'circle' }, 긍정: { color: '#15803d', shape: 'square' },
		부정: { color: '#b91c1c', shape: 'triangle' }, '교재 연계': { color: '#7e22ce', shape: 'diamond' }
	};
	const W = 520, Hh = 380, PAD = 36;
	const pts = $derived.by(() => {
		if (!data) return [];
		const xy = data.methods[method].xy;
		const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
		const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		return xy.map(([x, y], i) => ({
			i, w: data!.words[i], g: data!.groups[i],
			x: PAD + ((x - x0) / (x1 - x0 || 1)) * (W - 2 * PAD), y: Hh - PAD - ((y - y0) / (y1 - y0 || 1)) * (Hh - 2 * PAD)
		}));
	});
	// 글자 겹침 피하기: 가까운 점의 이름표를 아래로 조금씩 민다
	const labelY = $derived.by(() => {
		const placed: { x: number; y: number }[] = [];
		const out: number[] = [];
		for (const p of [...pts].sort((a, b) => a.y - b.y)) {
			let dy = 4;
			while (placed.some((q) => Math.abs(q.x - p.x) < 70 && Math.abs(q.y - (p.y + dy)) < 13)) dy += 13;
			placed.push({ x: p.x, y: p.y + dy });
			out[p.i] = dy;
		}
		return out;
	});
	function pick(i: number) {
		sel = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel.slice(-1), i];
	}
	const cos = $derived(data && sel.length === 2 ? data.methods[method].cosine[sel[0]][sel[1]] : null);

	// 자유 입력 문장 유사도(실시간 모드: 마지막 층 출력 평균 / 토큰 임베딩 평균)
	let s1 = $state('고3 수험생');
	let s2 = $state('대학 입시 준비');
	let free = $state<{ hidden: number; tok: number } | null>(null);
	let freeMsg = $state('');
	function meanRows(a: Float32Array, T: number) {
		const m = new Float64Array(768);
		for (let t = 0; t < T; t++) for (let d = 0; d < 768; d++) m[d] += a[t * 768 + d] / T;
		return m;
	}
	const cosv = (a: Float64Array, b: Float64Array) => {
		let ab = 0, aa = 0, bb = 0;
		for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
		return ab / Math.sqrt(aa * bb);
	};
	async function compare() {
		freeMsg = '';
		if (!app.modelReady) {
			freeMsg = '자유 입력 문장 유사도는 실시간 모드에서만 계산할 수 있어요. 아래 표의 미리 계산한 값은 볼 수 있어요.';
			free = null;
			return;
		}
		const [o1, o2] = [await app.runLive(app.tok!.encodeIds(s1)), await app.runLive(app.tok!.encodeIds(s2))];
		if (!o1 || !o2) return;
		free = { hidden: cosv(meanRows(o1.hiddenLast, o1.T), meanRows(o2.hiddenLast, o2.T)), tok: cosv(meanRows(o1.tokEmb, o1.T), meanRows(o2.tokEmb, o2.T)) };
	}

	// 각도와 코사인 위젯(예시 그림)
	let angle = $state(45);
	const rad = $derived((angle * Math.PI) / 180);
</script>

<LabShell id="B" title="임베딩 지도와 코사인 유사도" pages="147~148" modes="지도·단어 쌍은 모든 모드, 자유 입력 문장은 실시간 모드">
	{#if data}
		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="font-semibold">임베딩 지도 (KoGPT2 실제 값 → PCA로 768차원 → 2차원 축소)<Help term="embedding" /></h2>
				<span class="inline-flex overflow-hidden rounded border border-slate-500 text-sm" role="group" aria-label="지도 방법">
					<button class="px-2 {method === 'A' ? 'bg-slate-800 text-white' : ''}" aria-pressed={method === 'A'} onclick={() => (method = 'A')} data-testid="map-a">A. 토큰 임베딩</button>
					<button class="px-2 {method === 'B' ? 'bg-slate-800 text-white' : ''}" aria-pressed={method === 'B'} onclick={() => (method = 'B')} data-testid="map-b">B. 마지막 층 출력</button>
				</span>
			</div>
			<p class="mt-1 text-xs text-slate-700" data-testid="map-desc">
				{#if method === 'A'}<strong>A</strong>: 단어를 이루는 토큰의 임베딩(1열에서 본 값)을 평균했어요. 교육·학교·데이터·정보처럼 함께 쓰이는 말이 모이고, 좋다·나쁘다처럼 <strong>품사가 같은 말끼리</strong> 가까워요(반의어도 가까울 수 있어요).
				{:else}<strong>B</strong>: 트랜스포머 12개 층을 지난 마지막 출력을 평균했어요. 이 모델에서는 모든 단어가 서로 비슷하게 나와(코사인 0.5~0.96) 차이가 잘 드러나지 않아요.{/if}
				2차원으로 줄이면 정보가 많이 사라져요(두 축이 설명하는 비율 {(data.methods[method].explainedVariance[0] * 100 + data.methods[method].explainedVariance[1] * 100).toFixed(0)}%).
			</p>
			<div class="mt-2 grid gap-3 lg:grid-cols-[auto_1fr]">
				<svg width={W} height={Hh} viewBox="0 0 {W} {Hh}" class="max-w-full rounded border border-slate-200 bg-slate-50" role="group" aria-label="임베딩 지도: 점을 눌러 두 단어를 고르세요" data-testid="map">
					{#each pts as p (p.i)}
						{@const st = GROUP_STYLE[p.g]}
						{@const on = sel.includes(p.i)}
						<g transform="translate({p.x},{p.y})" role="button" tabindex="0" aria-pressed={on} aria-label="{p.w}({p.g})"
							onclick={() => pick(p.i)} onkeydown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && pick(p.i)} class="cursor-pointer" data-testid="map-point">
							{#if st.shape === 'circle'}<circle r={on ? 8 : 6} fill={st.color} />
							{:else if st.shape === 'square'}<rect x={on ? -8 : -6} y={on ? -8 : -6} width={on ? 16 : 12} height={on ? 16 : 12} fill={st.color} />
							{:else if st.shape === 'triangle'}<path d="M0,{on ? -9 : -7} L{on ? 8 : 6},{on ? 6 : 5} L{on ? -8 : -6},{on ? 6 : 5}Z" fill={st.color} />
							{:else}<path d="M0,-8 L8,0 L0,8 L-8,0Z" fill={st.color} />{/if}
							{#if on}<circle r="12" fill="none" stroke="#111827" stroke-width="2" />{/if}
							<text x="10" y={labelY[p.i] ?? 4} font-size="12" fill="#111827" stroke="#f8fafc" stroke-width="3" paint-order="stroke">{p.w}</text>
						</g>
					{/each}
				</svg>
				<div class="space-y-2 text-sm">
					<ul class="text-xs">{#each Object.entries(GROUP_STYLE) as [g, st]}<li><span style="color:{st.color}">{st.shape === 'circle' ? '●' : st.shape === 'square' ? '■' : st.shape === 'triangle' ? '▲' : '◆'}</span> {g}</li>{/each}</ul>
					{#if sel.length === 2 && cos !== null}
						<div class="rounded border border-indigo-300 bg-indigo-50 p-2" data-testid="cos-box">
							<p><strong>{data.words[sel[0]]}</strong> ↔ <strong>{data.words[sel[1]]}</strong> (방법 {method}, 768차원 그대로 계산)</p>
							<p class="mt-1">코사인 유사도 <strong class="text-lg tabular-nums" data-testid="cos-value">{cos.toFixed(3)}</strong></p>
							<div class="relative mt-1 h-3 rounded bg-gradient-to-r from-red-200 via-white to-emerald-200" aria-hidden="true">
								<span class="absolute -top-1 h-5 w-1 bg-slate-900" style="left:calc({((cos + 1) / 2) * 100}% - 2px)"></span>
							</div>
							<p class="flex justify-between text-[10px] text-slate-600"><span>−1 반대</span><span>0 직각</span><span>1 같은 방향</span></p>
							<p class="mt-1 text-xs">코사인 거리 = 1 − 유사도 = <strong class="tabular-nums">{(1 - cos).toFixed(3)}</strong> (Embedding Projector 의 COSINE 값처럼 작을수록 가까워요)</p>
						</div>
					{:else}
						<p class="text-xs text-slate-600">지도에서 단어 두 개를 누르세요.</p>
					{/if}
				</div>
			</div>
		</section>

		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">미리 계산한 쌍 (KoGPT2 실제 값)</h2>
			<table class="mt-1 w-full max-w-2xl text-sm" data-testid="pairs">
				<thead class="text-xs text-slate-600"><tr><th class="text-left">쌍</th><th>A. 토큰 임베딩</th><th>B. 마지막 층 출력</th><th>교재 값</th></tr></thead>
				<tbody>
					{#each data.pairs as p}
						<tr class="border-t border-slate-100"><td>{p.a} ↔ {p.b}</td><td class="text-center tabular-nums">{p.tokEmbCos.toFixed(3)}</td><td class="text-center tabular-nums">{p.hiddenCos.toFixed(3)}</td>
							<td class="text-center">{#if p.a === '고3 수험생'}<span class="tabular-nums">0.5597</span> <ExampleLabel kind="textbook" />{:else}—{/if}</td></tr>
					{/each}
				</tbody>
			</table>
			<p class="mt-1 text-xs text-slate-700" data-testid="textbook-note">교재 값 0.5597은 <strong>다른 모델</strong>(문장 비교 전용 모델 ko-sroberta-multitask)의 결과예요. KoGPT2는 다음 토큰 예측용이라 값이 달라요. 어떤 모델·방법으로 벡터를 만드는지에 따라 유사도가 달라져요.</p>
		</section>

		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">내 문장 비교 (실시간 모드)</h2>
			<div class="mt-1 flex flex-wrap items-center gap-2 text-sm">
				<input class="rounded border border-slate-400 px-2" bind:value={s1} maxlength="80" aria-label="문장 1" />
				<span>↔</span>
				<input class="rounded border border-slate-400 px-2" bind:value={s2} maxlength="80" aria-label="문장 2" />
				<button class="rounded bg-indigo-700 px-2 py-0.5 text-white" onclick={compare} data-testid="free-compare">유사도 계산</button>
			</div>
			{#if freeMsg}<p class="mt-1 text-sm text-amber-900" role="status" data-testid="free-msg">{freeMsg}</p>{/if}
			{#if free}<p class="mt-1 text-sm" data-testid="free-result">마지막 층 출력 평균: <strong class="tabular-nums">{free.hidden.toFixed(3)}</strong> · 토큰 임베딩 평균: <strong class="tabular-nums">{free.tok.toFixed(3)}</strong></p>{/if}
		</section>

		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">각도와 코사인 유사도 <ExampleLabel /></h2>
			<div class="mt-1 flex flex-wrap items-center gap-4">
				<svg width="160" height="160" viewBox="-80 -80 160 160" role="img" aria-label="두 화살표 사이 각도 {angle}도">
					<line x1="0" y1="0" x2="70" y2="0" stroke="#1d4ed8" stroke-width="4" marker-end="url(#ah)" />
					<line x1="0" y1="0" x2={70 * Math.cos(rad)} y2={-70 * Math.sin(rad)} stroke="#b91c1c" stroke-width="4" marker-end="url(#ah)" />
					<defs><marker id="ah" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6Z" fill="#111827" /></marker></defs>
				</svg>
				<label class="text-sm">각도 <input type="range" min="0" max="180" bind:value={angle} /> {angle}°</label>
				<p class="text-sm">코사인 유사도 = cos({angle}°) = <strong class="tabular-nums">{Math.cos(rad).toFixed(3)}</strong></p>
			</div>
		</section>

		<div class="grid gap-3 md:grid-cols-2">
			<ActivityBox code="A3-1" />
			<ActivityBox code="A3-2" />
		</div>
	{:else}
		<p role="status">임베딩 지도를 불러오는 중…</p>
	{/if}
</LabShell>
