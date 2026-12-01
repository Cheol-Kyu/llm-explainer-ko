<script lang="ts">
	// 왼쪽 → 오른쪽 5개 열 + 연결선(Sankey 방식: 요소 위치로 SVG 경로 계산) + 흐름 애니메이션(GSAP)
	import { tick } from 'svelte';
	import { gsap } from 'gsap';
	import type { Engine } from '$lib/app/engine.svelte';
	import TokenizeColumn from './columns/TokenizeColumn.svelte';
	import EmbeddingColumn from './columns/EmbeddingColumn.svelte';
	import AttentionColumn from './columns/AttentionColumn.svelte';
	import ProbabilityColumn from './columns/ProbabilityColumn.svelte';
	import SelectColumn from './columns/SelectColumn.svelte';
	let { e }: { e: Engine } = $props();

	let root: HTMLDivElement;
	let paths = $state<{ d: string; strong: boolean }[]>([]);
	let size = $state({ w: 0, h: 0 });

	function rel(el: Element) {
		const r = el.getBoundingClientRect();
		const o = root.getBoundingClientRect();
		return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, cy: (r.top + r.bottom) / 2 - o.top };
	}
	function band(x1: number, y1: number, x2: number, y2: number) {
		const mx = (x1 + x2) / 2;
		return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
	}

	async function layout() {
		await tick();
		if (!root) return;
		size = { w: root.scrollWidth, h: root.scrollHeight };
		const cols = ['tokenize', 'embedding', 'attention', 'probability', 'select'].map((c) => root.querySelector(`[data-col="${c}"]`));
		const out: { d: string; strong: boolean }[] = [];
		for (let c = 0; c < 2; c++) {
			const a = cols[c], b = cols[c + 1];
			if (!a || !b) continue;
			const ar = rel(a), br = rel(b);
			a.querySelectorAll('[data-row]').forEach((row) => {
				const i = row.getAttribute('data-row');
				const target = b.querySelector(`[data-row="${i}"]`);
				if (!target) return;
				const y1 = rel(row).cy, y2 = rel(target).cy;
				out.push({ d: band(ar.r, y1, br.l, y2), strong: Number(i) === e.shownIds.length - 1 });
			});
		}
		// 마지막 토큰 → 다음 토큰 확률 → 선택
		const lastRow = cols[2]?.querySelector(`[data-row="${e.shownIds.length - 1}"]`) ?? cols[2];
		if (lastRow && cols[3]) out.push({ d: band(rel(cols[2]!).r, rel(lastRow).cy, rel(cols[3]).l, rel(cols[3]).t + 60), strong: true });
		if (cols[3] && cols[4]) out.push({ d: band(rel(cols[3]).r, rel(cols[3]).t + 60, rel(cols[4]).l, rel(cols[4]).t + 60), strong: true });
		paths = out;
	}

	$effect(() => {
		void e.scene; void e.attnUnit; void e.expanded; void e.shownIds.length;
		layout();
	});
	$effect(() => {
		const ro = new ResizeObserver(() => layout());
		ro.observe(root);
		return () => ro.disconnect();
	});

	// 흐름 애니메이션: 1 → 5열 순서로 데이터가 흐르는 느낌
	let lastTick = 0;
	$effect(() => {
		const t = e.flowTick;
		if (t === lastTick || !root) return;
		lastTick = t;
		if (!e.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const cols = root.querySelectorAll('[data-col]');
		gsap.timeline()
			.fromTo(cols, { boxShadow: '0 0 0 0 rgba(67,56,202,0)' }, { boxShadow: '0 0 0 4px rgba(67,56,202,0.35)', duration: 0.18, stagger: 0.15 })
			.to(cols, { boxShadow: '0 0 0 0 rgba(67,56,202,0)', duration: 0.3, stagger: 0.15 }, 0.2)
			.fromTo(root.querySelectorAll('.flow'), { strokeDashoffset: 40 }, { strokeDashoffset: 0, duration: 0.8, ease: 'none' }, 0)
			.timeScale(1 / e.animScale); // 수업 진행 모드는 느리게
	});

	// 뽑힌 토큰이 입력 끝(토큰화 열 마지막 행)으로 날아가 붙는 애니메이션
	let lastHist = 0;
	$effect(() => {
		const n = e.history.length;
		if (n <= lastHist) {
			lastHist = n;
			return;
		}
		lastHist = n;
		if (!e.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		tick().then(() => {
			const from = root.querySelector('[data-testid="picked"]');
			const rows = root.querySelectorAll('[data-col="tokenize"] [data-row]');
			const to = rows[rows.length - 1];
			if (!from || !to) return;
			const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
			const ghost = from.cloneNode(true) as HTMLElement;
			Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, margin: '0', zIndex: '40', pointerEvents: 'none' });
			ghost.removeAttribute('data-testid');
			document.body.appendChild(ghost);
			gsap.to(ghost, { x: b.left - a.left, y: b.top - a.top, scale: 0.7, opacity: 0.2, duration: 0.7 * e.animScale, ease: 'power2.inOut', onComplete: () => ghost.remove() });
		});
	});
</script>

<div class="relative" bind:this={root}>
	<svg class="pointer-events-none absolute inset-0 z-0" width={size.w} height={size.h} aria-hidden="true">
		{#each paths as p}
			<path d={p.d} fill="none" stroke={p.strong ? '#6366f1' : '#cbd5e1'} stroke-width={p.strong ? 3 : 2} stroke-opacity={p.strong ? 0.7 : 0.8} class="flow" stroke-dasharray={p.strong ? '6 4' : undefined} />
		{/each}
	</svg>
	<div class="pipeline relative z-10 grid gap-5" data-testid="pipeline">
		<TokenizeColumn {e} />
		<EmbeddingColumn {e} />
		<AttentionColumn {e} />
		<ProbabilityColumn {e} />
		<SelectColumn {e} />
	</div>
	{#if e.busy}<p class="absolute right-2 top-1 z-20 rounded bg-white/90 px-2 text-xs text-slate-700" role="status">계산 중…</p>{/if}
</div>

<style>
	.pipeline { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.55fr) minmax(0, 1.25fr) minmax(0, 0.95fr); }
	@media (max-width: 900px) {
		.pipeline { grid-template-columns: minmax(0, 1fr); }
	}
</style>
