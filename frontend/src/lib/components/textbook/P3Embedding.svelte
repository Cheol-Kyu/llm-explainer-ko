<script lang="ts">
	import { base } from '$lib/paths';
	import type { Engine } from '$lib/app/engine.svelte';
	import ActivityBox from '../ActivityBox.svelte';
	import Summary from './Summary.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
</script>

<div class="space-y-3 text-sm leading-relaxed">
	<p><strong>임베딩</strong>은 토큰이나 문장을 컴퓨터가 계산할 수 있는 <strong>다차원 벡터</strong>로 나타내는 방법이에요. 이렇게 하면 서로 얼마나 비슷한지 계산할 수 있어요.<Help term="embedding" /></p>
	<p><strong>코사인 유사도</strong>는 두 벡터 사이 각도로 방향이 얼마나 비슷한지 나타내요. −1~1 사이이고, 1에 가까우면 비슷하고, 0이면 직각, −1이면 반대 방향이에요.</p>
	<p class="rounded border border-amber-600 bg-amber-50 p-2 text-xs">메인 화면 <strong>2열(임베딩)</strong>이 펼쳐져 있어요. 색 띠 한 칸이 숫자 하나예요. 실제로는 토큰마다 768개 숫자가 있어요.</p>
	<p class="text-xs text-slate-700">교재의 Embedding Projector 에서 COSINE 을 고르면 나오는 값은 <strong>코사인 거리</strong>(= 1 − 코사인 유사도)라서 작을수록 가까워요.</p>
	<p><a class="font-semibold text-indigo-800 underline" href="{base}/lab/b">실험실 B: 임베딩 지도와 코사인 유사도 →</a></p>
	<Summary><p>임베딩은 토큰을 벡터로 바꾸어 의미의 가까움을 계산할 수 있게 해요. 가까움은 코사인 유사도로 잴 수 있어요.</p></Summary>
	<ActivityBox code="A3-1" />
</div>
