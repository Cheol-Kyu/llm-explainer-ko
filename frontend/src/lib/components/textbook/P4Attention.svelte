<script lang="ts">
	import { base } from '$lib/paths';
	import type { Engine } from '$lib/app/engine.svelte';
	import ActivityBox from '../ActivityBox.svelte';
	import Summary from './Summary.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
</script>

<div class="space-y-3 text-sm leading-relaxed">
	<p>토큰 벡터 하나만으로는 문맥을 반영하기 어려워요. 교재 예문 「용호는 새 컴퓨터를 샀다. 집에 들어와 그것을 켰다」에서 '그것을'은 '컴퓨터를'과 관련이 깊어요.</p>
	<p>트랜스포머는 <strong>어텐션</strong>으로 토큰 사이의 관련성을 반영해요. <strong>셀프어텐션</strong>은 한 입력 안에서 각 토큰이 다른 토큰과 맺는 관계를 고려해 문맥이 반영된 표현을 만들어요. 같은 토큰도 주변 토큰에 따라 다른 문맥 정보를 가져요.<Help term="selfAttention" /></p>
	<p class="rounded border border-amber-600 bg-amber-50 p-2 text-xs">메인 화면 <strong>3열</strong>에 '추천 헤드'를 어절 단위로 띄워 두었어요. '그것을'에서 나가는 선이 어디로 가장 굵게 가는지 보세요. 다른 층·헤드로 바꾸면 주목하는 관계가 달라져요.</p>
	<p class="text-xs text-slate-700"><strong>자기회귀적 생성</strong>: 앞에서 생성한 토큰을 다시 입력에 넣어 다음 토큰을 예측하는 과정을 반복해요.<Help term="autoregressive" /></p>
	<p><a class="font-semibold text-indigo-800 underline" href="{base}/lab/c">실험실 C: '그것을'은 무엇을 가리킬까? →</a></p>
	<Summary><p>셀프어텐션은 토큰을 따로따로가 아니라 서로의 관계를 고려해 처리해요. 그래서 '그것을'처럼 앞 내용에 따라 뜻이 달라지는 말을 이해할 수 있어요.</p></Summary>
	<ActivityBox code="A4-2" />
</div>
