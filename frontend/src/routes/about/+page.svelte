<script lang="ts">
	import { base } from '$lib/paths';
</script>

<svelte:head><title>정보 · LLM 작동 원리 탐험기</title></svelte:head>

<main class="mx-auto max-w-3xl space-y-4 p-6 text-sm leading-relaxed text-slate-800">
	<h1 class="text-2xl font-bold">정보와 라이선스</h1>
	<section>
		<h2 class="text-lg font-semibold">이 앱은</h2>
		<p>고등학교 「정보」 Ⅳ단원 '대규모 언어 모델(LLM) 작동 원리 이해하기'(140~151쪽) 수업용 시뮬레이션이에요. 한국어 언어 모델 KoGPT2를 학생 컴퓨터의 브라우저에서 직접 계산해, 토큰화 → 임베딩 → 셀프어텐션 → 다음 토큰 확률 → 선택 과정을 보여 줘요. 외부 AI 서비스(API)를 쓰지 않아요.</p>
	</section>
	<section>
		<h2 class="text-lg font-semibold">언어 모델: KoGPT2</h2>
		<ul class="list-disc pl-5">
			<li>원저작물: KoGPT2(skt/kogpt2-base-v2), SK텔레콤 — https://github.com/SKT-AI/KoGPT2</li>
			<li>라이선스: <strong>CC BY-NC-SA 4.0</strong>(저작자표시-비영리-동일조건변경허락). 상업적으로 쓸 수 없어요.</li>
			<li>변경 내용: ONNX 변환, 시각화용 출력 추가(어텐션·임베딩 등), <strong>INT8 양자화</strong>(약 480MB → 124MB), 10MB 조각 나누기, 이어서 계산(key/value) 입출력 추가. 같은 라이선스로 배포해요.</li>
			<li>양자화 때문에 원본 모델과 값이 약간 다를 수 있어요(상위 후보 확률 차이 최대 약 0.8%p).</li>
		</ul>
	</section>
	<section>
		<h2 class="text-lg font-semibold">정직하게 알려 드려요</h2>
		<ul class="list-disc pl-5">
			<li>'확률에 따라 뽑기'를 하면 같은 입력에서도 결과가 달라질 수 있어요(수업용 시드 고정으로 모두 같게 할 수 있어요).</li>
			<li>교재 표의 값(예: '뱉는다' 0.50)은 예시예요. 실제 모델 값은 달라요.</li>
			<li>어텐션 헤드마다 주목하는 관계가 달라요. '추천 헤드'는 교재 예문에서 실제로 찾은 헤드예요.</li>
			<li>규칙 기반 모드는 빈도 통계예요. 대규모 언어 모델이 아니에요.</li>
			<li>KoGPT2는 걸러지지 않은 글로 학습해 부적절한 문장을 만들 수 있어요. 금칙어 후보는 가리고(■■) 뽑지 않아요.</li>
		</ul>
	</section>
	<section>
		<h2 class="text-lg font-semibold">함께 쓴 자료</h2>
		<ul class="list-disc pl-5">
			<li>화면 형식: transformer-explainer(Polo Club of Data Science, MIT)를 참고해 새로 만들었어요.</li>
			<li>규칙 기반 모드 빈도표: 한국어 위키백과 일부(CC BY-SA 4.0)</li>
			<li>onnxruntime-web(MIT), transformers.js 토크나이저(Apache-2.0), Svelte(MIT), D3(ISC), GSAP, KaTeX(MIT)</li>
		</ul>
		<p class="mt-1">자세한 고지는 저장소의 LICENSE-MODEL.md, THIRD_PARTY_NOTICES.md 에 있어요.</p>
	</section>
	<p><a class="text-indigo-800 underline" href="{base}/">← 탐험기로 돌아가기</a></p>
</main>
