<script lang="ts">
	import type { Engine } from '$lib/app/engine.svelte';
	import ActivityBox from '../ActivityBox.svelte';
	import Summary from './Summary.svelte';
	import ExampleLabel from './ExampleLabel.svelte';
	let { e }: { e: Engine } = $props();

	// 교재 141쪽 텍스트 전처리 예시(교재 값 그대로)
	const steps = [
		{ name: '텍스트', show: 'The cat sat on the mat' },
		{ name: '표준화', show: 'the cat sat on the mat' },
		{ name: '토큰화', show: '"the", "cat", "sat", "on", "the", "mat"' },
		{ name: '인덱싱', show: '3, 26, 65, 9, 3, 133' },
		{ name: '원-핫 인코딩', show: '' }
	];
	const idx = [3, 26, 65, 9, 3, 133];
	const words = ['the', 'cat', 'sat', 'on', 'the', 'mat'];
	const cols = [3, 9, 26, 65, 133];
	let step = $state(0);

	const tasks = ['번역', '긍정/부정 분류', '요약', '질의응답', '개체명 찾기'];
	const outputs = ['다른 언어의 문장', '긍정 또는 부정', '짧게 줄인 글', '질문에 대한 답', '사람·장소·기관 이름'];
	let match = $state<Record<string, string>>({});
</script>

<div class="space-y-3 text-sm leading-relaxed">
	<p><strong>자연어처리(NLP)</strong>는 컴퓨터가 사람의 언어를 이해하고 활용하도록 돕는 인공지능 분야예요. 번역, 감정 분석 등이 있어요.</p>
	<p><strong>대규모 언어 모델(LLM)</strong>은 방대한 텍스트를 학습해 여러 언어 과제를 하나의 모델로 수행해요. ChatGPT, Gemini 등이 LLM을 활용해요.</p>

	<figure>
		<ExampleLabel />
		<svg viewBox="0 0 280 170" class="mt-1 w-full" role="img" aria-label="포함 관계: 인공지능 안에 머신러닝, 그 안에 딥러닝. 자연어처리는 이와 겹치고 LLM과 ChatGPT는 겹치는 부분에 있다">
			<ellipse cx="120" cy="88" rx="112" ry="78" fill="#eef2ff" stroke="#4338ca" />
			<ellipse cx="128" cy="100" rx="82" ry="58" fill="#e0e7ff" stroke="#4338ca" />
			<ellipse cx="140" cy="112" rx="52" ry="38" fill="#c7d2fe" stroke="#4338ca" />
			<ellipse cx="205" cy="105" rx="68" ry="50" fill="#fef3c7" fill-opacity="0.65" stroke="#b45309" stroke-dasharray="4 3" />
			<text x="22" y="30" font-size="11" fill="#312e81">인공지능</text>
			<text x="62" y="62" font-size="11" fill="#312e81">머신러닝(ML)</text>
			<text x="98" y="105" font-size="11" fill="#312e81">딥러닝(DL)</text>
			<text x="232" y="80" font-size="11" fill="#78350f">자연어처리</text>
			<text x="236" y="93" font-size="11" fill="#78350f">(NLP)</text>
			<text x="158" y="122" font-size="11" font-weight="bold" fill="#111827">LLM</text>
			<text x="150" y="137" font-size="10" fill="#111827">ChatGPT</text>
		</svg>
	</figure>

	<section aria-labelledby="pre-h">
		<h3 id="pre-h" class="font-semibold">텍스트 전처리 과정 <ExampleLabel kind="textbook" /></h3>
		<ol class="mt-1 flex flex-wrap items-center gap-1 text-xs">
			{#each steps as s, i}
				<li><button class="rounded border px-1.5 py-0.5 {i === step ? 'border-indigo-700 bg-indigo-700 text-white' : i < step ? 'border-indigo-400 bg-indigo-50' : 'border-slate-300'}" onclick={() => (step = i)} aria-current={i === step}>{i + 1}. {s.name}</button></li>
				{#if i < steps.length - 1}<li aria-hidden="true">→</li>{/if}
			{/each}
		</ol>
		<div class="mt-1 rounded border border-slate-300 bg-white p-2 font-mono text-xs" aria-live="polite" data-testid="preprocess">
			{#if step < 4}
				{steps[step].show}
			{:else}
				<table class="border-collapse">
					<thead><tr><th></th>{#each cols as c}<th class="px-1 font-normal text-slate-600">{c}</th>{/each}</tr></thead>
					<tbody>
						{#each words as w, r}
							<tr><th class="pr-1 text-right font-normal">{w}</th>{#each cols as c}<td class="border border-slate-200 px-1.5 text-center {idx[r] === c ? 'bg-indigo-600 text-white' : ''}">{idx[r] === c ? 1 : 0}</td>{/each}</tr>
						{/each}
					</tbody>
				</table>
				<p class="mt-1 font-sans text-[11px] text-slate-600">실제 원-핫 벡터는 단어 수만큼 길어요(여기서는 0이 아닌 열만 보여요).</p>
			{/if}
		</div>
		<button class="mt-1 rounded border border-slate-400 px-2 text-xs" onclick={() => (step = (step + 1) % steps.length)}>{step < 4 ? '다음 단계' : '처음으로'}</button>
		<p class="mt-1 text-xs text-slate-600">이 앱의 KoGPT2는 원-핫 대신 <strong>임베딩</strong>을 써요. 메인 화면 1·2열에서 실제 토큰 ID와 임베딩을 볼 수 있어요.</p>
	</section>

	<section aria-labelledby="task-h" class="space-y-1">
		<h3 id="task-h" class="font-semibold">과제 분류 카드</h3>
		<p class="text-xs text-slate-700">과제마다 어떤 결과가 나오는지 짝지어 보세요.</p>
		{#each tasks as t}
			<label class="flex items-center justify-between gap-2 text-xs">{t}
				<select class="rounded border border-slate-400" bind:value={match[t]}>
					<option value={undefined}>고르기</option>
					{#each outputs as o}<option value={o}>{o}</option>{/each}
				</select></label>
		{/each}
		<ActivityBox code="A1-2" payload={match} />
	</section>

	<details class="rounded border border-slate-300 bg-white p-2 text-xs">
		<summary class="cursor-pointer font-semibold">개념 카드: 텍스트 분석 도구(Words · Entities · Classifiers)</summary>
		<p class="mt-1">교재 활동의 텍스트 분석 사이트는 문장을 <strong>단어(Words)</strong>로 나누고, 사람·장소 같은 <strong>개체명(Entities)</strong>을 찾고, 글의 <strong>주제·분류(Classifiers)</strong>를 알려 줘요. 이 앱은 외부 사이트에 접속하지 않아요.</p>
	</details>

	<ActivityBox code="A1-1" />
	<Summary><p>NLP는 <strong>분야</strong>이고, LLM은 NLP의 여러 과제를 수행하는 데 활용되는 <strong>모델</strong>이에요.</p></Summary>
	<ActivityBox code="S1" />
</div>
