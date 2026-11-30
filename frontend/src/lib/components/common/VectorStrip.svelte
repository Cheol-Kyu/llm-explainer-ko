<script lang="ts">
	// 실제 임베딩 값 앞 64차원을 색 띠로(파랑-흰-빨강). 값 범위는 [-s, s] (s = 전체 최대 절댓값)
	let { values, scale, height = 14, label }: { values: Float32Array; scale: number; height?: number; label: string } = $props();
	let canvas: HTMLCanvasElement;
	$effect(() => {
		const ctx = canvas.getContext('2d')!;
		const n = values.length;
		canvas.width = n;
		canvas.height = 1;
		const img = ctx.createImageData(n, 1);
		for (let i = 0; i < n; i++) {
			const t = Math.max(-1, Math.min(1, values[i] / (scale || 1)));
			const [r, g, b] = t < 0 ? [255 + t * 222, 255 + t * 150, 255 + t * 20] : [255 - t * 35, 255 - t * 215, 255 - t * 200];
			img.data.set([r, g, b, 255], i * 4);
		}
		ctx.putImageData(img, 0, 0);
	});
</script>

<span class="block w-full" role="img" aria-label={label}>
	<canvas bind:this={canvas} class="block w-full rounded-sm border border-slate-200" style="height:{height}px;image-rendering:pixelated" aria-hidden="true"></canvas>
</span>
