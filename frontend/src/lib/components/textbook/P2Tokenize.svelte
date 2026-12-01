<script lang="ts">
	import { base } from '$lib/paths';
	import type { Engine } from '$lib/app/engine.svelte';
	import ActivityBox from '../ActivityBox.svelte';
	import Summary from './Summary.svelte';
	import Help from '../common/Help.svelte';
	let { e }: { e: Engine } = $props();
</script>

<div class="space-y-3 text-sm leading-relaxed">
	<p><strong>토큰화</strong>는 입력 텍스트를 '토큰' 단위로 나누는 과정이에요.<Help term="tokenize" /></p>
	<ul class="list-disc space-y-1 pl-5">
		<li><strong>단어 수준 토큰화</strong>: 공백과 구두점을 기준으로 나눠요. 하지만 단어 수가 크게 늘고, '벌레가·벌레는·벌레를'을 서로 다른 단어로 보며, 학습하지 못한 신조어·한자어는 알 수 없는 단어가 돼요.</li>
		<li><strong>BPE</strong>: 자주 함께 나오는 글자 조합을 반복해서 묶는 서브워드 토큰화예요. 토큰 경계가 단어·조사 경계와 다를 수 있어요.<Help term="bpe" /></li>
		<li><strong>토큰 ID</strong>는 토큰마다 붙인 번호예요. 숫자 크기에는 의미가 없어요.</li>
	</ul>
	<p class="rounded border border-amber-600 bg-amber-50 p-2 text-xs">메인 화면 <strong>1열(토큰화)</strong>이 펼쳐져 있어요. '여름 벌레에게…' 예문이 KoGPT2에서 어떻게 나뉘는지 보세요. ␣는 띄어쓰기 표시예요.</p>
	<p class="text-xs text-slate-700">생성형 AI가 말로 설명해 준 토큰화 결과는 실제와 다를 수 있어요. 정확한 결과는 그 모델의 공식 토크나이저로 확인해야 해요.</p>
	<p><a class="font-semibold text-indigo-800 underline" href="{base}/lab/a">실험실 A: 토큰화 비교하러 가기 →</a></p>
	<Summary><p>단어 수준 토큰화는 단순하지만 어휘가 너무 많아져요. BPE 같은 서브워드 토큰화는 자주 나오는 조각을 재사용해 처음 보는 단어도 나눠서 다룰 수 있어요.</p></Summary>
	<ActivityBox code="A2-2" />
</div>
