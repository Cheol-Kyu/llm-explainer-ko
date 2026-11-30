<script lang="ts">
	// 행렬을 칸 색으로(실제 값). 가려진 칸(-∞)은 빗금, 계산하지 않은 칸(NaN)은 회색 점선.
	let {
		m, rows, cols, labelsR, labelsC, kind = 'prob', cell = 22, caption
	}: {
		m: Float32Array; rows: number; cols: number; labelsR: string[]; labelsC: string[];
		kind?: 'prob' | 'score'; cell?: number; caption: string;
	} = $props();
	const finite = $derived(Array.from(m).filter((x) => Number.isFinite(x)));
	const lo = $derived(kind === 'prob' ? 0 : Math.min(...finite));
	const hi = $derived(kind === 'prob' ? Math.max(1e-6, ...finite) : Math.max(...finite));
	function color(v: number) {
		if (!Number.isFinite(v)) return 'transparent';
		const t = (v - lo) / (hi - lo || 1);
		return `rgba(67, 56, 202, ${0.06 + 0.94 * t})`;
	}
	function fmt(v: number) {
		if (Number.isNaN(v)) return '계산 안 함';
		if (v === -Infinity) return '−∞ (가림)';
		return kind === 'prob' ? v.toFixed(3) : v.toFixed(2);
	}
</script>

<figure class="overflow-auto">
	<figcaption class="mb-1 text-xs text-slate-600">{caption}</figcaption>
	<table class="border-collapse text-[10px]">
		<thead>
			<tr><th></th>{#each labelsC as c}<th class="max-w-[3rem] truncate px-0.5 font-normal text-slate-600" style="writing-mode: vertical-rl">{c}</th>{/each}</tr>
		</thead>
		<tbody>
			{#each Array(rows) as _, r}
				<tr>
					<th class="pr-1 text-right font-normal text-slate-700">{labelsR[r]}</th>
					{#each Array(cols) as __, c}
						{@const v = m[r * cols + c]}
						<td
							class="border border-white {v === -Infinity ? 'masked' : ''} {Number.isNaN(v) ? 'nan' : ''}"
							style="width:{cell}px;height:{cell}px;background:{color(v)}"
							title="{labelsR[r]} → {labelsC[c]}: {fmt(v)}"
						></td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</figure>

<style>
	.masked { background: repeating-linear-gradient(45deg, #e2e8f0 0 3px, #fff 3px 6px) !important; }
	.nan { background: #f1f5f9 !important; outline: 1px dashed #94a3b8; outline-offset: -2px; }
</style>
