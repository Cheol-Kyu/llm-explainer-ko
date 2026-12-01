<script lang="ts">
	// 실험실 D: 자기지도학습 체험 — 빈도로 다음 단어 맞히기 (교재 150~151쪽, 모든 모드, 모델 불필요)
	import { makePairs, nextWordCounts } from '$lib/core/ruleModel';
	import LabShell from '$lib/components/labs/LabShell.svelte';
	import ActivityBox from '$lib/components/ActivityBox.svelte';

	const DEFAULT = ['나는 학교에 간다', '나는 학교에 공부하러 간다', '나는 학교에 친구를 만난다', '나는 도서관에 간다'];
	let sentences = $state([...DEFAULT]);
	let draft = $state('');
	let prev = $state('나는');
	let shown = $state(0); // 애니메이션으로 보여 준 쌍 수
	let timer: ReturnType<typeof setInterval> | null = null;

	const clean = $derived(sentences.map((s) => s.trim()).filter(Boolean));
	const pairs = $derived(makePairs(clean));
	const prevWords = $derived([...new Set(pairs.map((p) => p.prev))]);
	const result = $derived(nextWordCounts(clean, prev));
	const total = $derived(result.reduce((a, r) => a + r.count, 0));
	const pyOut = $derived(`{${result.map((r) => `'${r.word}': ${Number(r.prob.toFixed(4))}`).join(', ')}}`);

	function makeQuestions() {
		if (timer) clearInterval(timer);
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduce) {
			shown = pairs.length;
			return;
		}
		shown = 0;
		timer = setInterval(() => {
			shown++;
			if (shown >= pairs.length && timer) clearInterval(timer);
		}, 180);
	}
	function add(ev: Event) {
		ev.preventDefault();
		if (draft.trim()) sentences = [...sentences, draft.trim()];
		draft = '';
		shown = pairs.length + 1;
	}
	const PY = `from collections import Counter
sentences = ["나는 학교에 간다", "나는 학교에 공부하러 간다",
             "나는 학교에 친구를 만난다", "나는 도서관에 간다"]
next_words = [s.split()[1] for s in sentences if s.split()[0] == "나는"]
counts = Counter(next_words)
total = sum(counts.values())
print({w: c / total for w, c in counts.items()})`;
</script>

<LabShell id="D" title="자기지도학습 체험: 빈도로 다음 단어 맞히기" pages="150~151" modes="모든 모드(모델 불필요)">
	<section class="rounded-lg border border-slate-300 bg-white p-3">
		<h2 class="font-semibold">① 학습 데이터(문장)</h2>
		<ul class="mt-1 space-y-1">
			{#each sentences as s, i}
				<li class="flex items-center gap-2 text-sm">
					<input class="min-w-0 flex-1 rounded border border-slate-300 px-2" bind:value={sentences[i]} aria-label="문장 {i + 1}" data-testid="d-sentence" />
					<button class="rounded border border-slate-400 px-2 text-xs" onclick={() => (sentences = sentences.filter((_, j) => j !== i))} aria-label="문장 {i + 1} 지우기">지우기</button>
				</li>
			{/each}
		</ul>
		<form class="mt-2 flex gap-2" onsubmit={add}>
			<input class="min-w-0 flex-1 rounded border border-slate-400 px-2 text-sm" bind:value={draft} placeholder="문장 추가 (예: 나는 학교에 뛰어간다)" maxlength="80" data-testid="d-add-input" />
			<button class="rounded border border-slate-500 px-2 text-sm" type="submit" data-testid="d-add">추가</button>
			<button class="rounded border border-slate-400 px-2 text-sm" type="button" onclick={() => (sentences = [...DEFAULT])}>교재 문장으로</button>
		</form>
	</section>

	<section class="rounded-lg border border-slate-300 bg-white p-3">
		<h2 class="font-semibold">② 데이터에서 문제와 정답 만들기 (자기지도학습)</h2>
		<p class="text-xs text-slate-700">사람이 정답을 붙이지 않아도, 문장 자체에서 '앞 단어 → 다음 단어' 문제와 정답이 저절로 만들어져요.</p>
		<button class="mt-1 rounded bg-indigo-700 px-2 py-0.5 text-sm text-white" onclick={makeQuestions} data-testid="d-make">문제·정답 만들기</button>
		{#if shown > 0}
			<ol class="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3" data-testid="d-pairs">
				{#each pairs.slice(0, shown) as p}
					<li class="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-sm">문제: <strong>{p.prev}</strong> → □ &nbsp; 정답: <strong class="text-indigo-800">{p.next}</strong></li>
				{/each}
			</ol>
			<p class="mt-1 text-xs text-slate-600">문제·정답 쌍 {Math.min(shown, pairs.length)} / {pairs.length}개</p>
		{/if}
	</section>

	<section class="grid gap-3 lg:grid-cols-2">
		<div class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">③ 빈도를 세어 확률 만들기</h2>
			<label class="text-sm">앞 단어
				<select class="rounded border border-slate-400" bind:value={prev} data-testid="d-prev">{#each prevWords as w}<option>{w}</option>{/each}</select></label>
			<table class="mt-2 w-full text-sm" data-testid="d-table">
				<thead class="text-xs text-slate-600"><tr><th class="text-left">다음 단어</th><th>횟수</th><th>확률</th><th></th></tr></thead>
				<tbody>
					{#each result as r}
						<tr class="border-t border-slate-100" data-testid="d-row"><td>{r.word}</td><td class="text-center tabular-nums">{r.count}</td><td class="text-center tabular-nums" data-testid="d-prob">{r.prob.toFixed(2)}</td>
							<td class="w-1/3"><span class="block h-3 rounded bg-indigo-600" style="width:{r.prob * 100}%"></span></td></tr>
					{/each}
				</tbody>
			</table>
			<p class="mt-1 text-xs text-slate-600">'{prev}' 다음에 나온 단어 {total}개를 셌어요. 확률 = 횟수 ÷ {total}</p>
		</div>
		<div class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">교재 Python 코드와 비교</h2>
			<pre class="mt-1 overflow-x-auto rounded bg-slate-900 p-2 text-xs text-slate-100">{PY}</pre>
			<p class="mt-1 text-xs">교재 결과: <code>{"{'학교에': 0.75, '도서관에': 0.25}"}</code></p>
			<p class="mt-1 text-xs">이 실험실 결과: <code data-testid="d-py">{pyOut}</code></p>
		</div>
	</section>

	<section class="rounded-lg border-l-4 border-indigo-700 bg-indigo-50 p-3 text-sm">
		<p><strong>LLM은 이것을 아주 큰 데이터와 신경망으로 하는 것</strong>이에요. 몇 개 문장의 빈도표 대신, 방대한 텍스트에서 '다음 토큰 맞히기' 문제를 수없이 풀며 내부 값을 조정해요(사전학습).</p>
		<p class="mt-1">이 앱의 <strong>규칙 기반 모드</strong>가 바로 이 원리예요. 한국어 위키백과 일부에서 어절 빈도를 세어 다음 어절을 예측해요. LLM이 아니라서 문맥을 넓게 보지 못해요.</p>
	</section>

	<ActivityBox code="A5-1" />
</LabShell>
