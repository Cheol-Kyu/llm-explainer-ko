<script lang="ts">
	import { base } from '$lib/paths';
	import type { Engine } from '$lib/app/engine.svelte';
	import ActivityBox from '../ActivityBox.svelte';
	import Summary from './Summary.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
</script>

<div class="space-y-3 text-sm leading-relaxed">
	<p>LLM은 다음에 올 여러 후보 토큰의 <strong>확률</strong>을 계산하고, 하나를 골라 문맥에 붙이는 과정을 반복해요.<Help term="probability" /></p>
	<ul class="list-disc space-y-1 pl-5">
		<li><strong>사전학습</strong>: 방대한 텍스트로 언어의 일반 패턴을 먼저 학습해요. 예측과 실제의 차이를 줄이는 방향으로 내부 값을 조정해요.</li>
		<li><strong>자기지도학습</strong>: 사람이 정답을 붙이지 않고, 데이터 자체에서 문제와 정답을 만들어요(다음 토큰 맞히기).</li>
		<li><strong>샘플링</strong>: 확률을 바탕으로 하나를 골라요. 그래서 같은 입력에서도 다른 문장이 나올 수 있어요.<Help term="sampling" /></li>
		<li><strong>온도</strong>: 낮으면 확률이 높은 토큰에 선택이 몰리고, 높으면 여러 후보가 뽑힐 가능성이 커져요.<Help term="temperature" /></li>
	</ul>
	<p class="rounded border border-amber-600 bg-amber-50 p-2 text-xs">메인 화면 <strong>4열</strong>에서 「달면 삼키고 쓰면」 다음 토큰의 실제 확률을 보고, 위쪽 온도 슬라이더를 움직여 보세요. 교재 표(뱉는다 0.50)는 예시라서 실제 모델 값과 달라요.</p>
	<p class="flex flex-col gap-1">
		<a class="font-semibold text-indigo-800 underline" href="{base}/lab/d">실험실 D: 빈도로 다음 단어 맞히기(자기지도학습) →</a>
		<a class="font-semibold text-indigo-800 underline" href="{base}/lab/e">실험실 E: 온도와 샘플링 →</a>
	</p>
	<Summary><p>LLM은 다음 토큰의 확률을 계산하는 확률적 생성 모델이에요. 확률에 따라 뽑기 때문에 결과가 달라질 수 있고, 온도로 다양성을 조절해요.</p></Summary>
	<ActivityBox code="A5-2" />
</div>
