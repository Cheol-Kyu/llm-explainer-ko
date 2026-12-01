<script lang="ts">
	// 실험실 A: 토큰화 비교 (교재 145~147쪽, 모든 모드 — 토크나이저는 항상 브라우저에 있음)
	import { app } from '$lib/app/shared';
	import { textToWordSequence } from '$lib/core/wordTokenize';
	import { displayToken } from '$lib/core/tokenDisplay';
	import LabShell from '$lib/components/labs/LabShell.svelte';
	import ActivityBox from '$lib/components/ActivityBox.svelte';
	import ExampleLabel from '$lib/components/textbook/ExampleLabel.svelte';
	import Help from '$lib/components/common/Help.svelte';

	const EX = ['여름 벌레에게 얼음을 이야기 할 수 없다는 하충어빙', '여름 벌레에게는 얼음을 말해줄 수 없다는 하충어빙'];
	let text = $state(EX[0]);
	const words = $derived(textToWordSequence(text));
	const bpe = $derived(app.tok ? app.tok.tokenize(text, 200) : null);
	const KERAS = `from tensorflow.keras.preprocessing.text import text_to_word_sequence
text = "${EX[0]}"
print(text_to_word_sequence(text))`;
	const KERAS_OUT = `['여름', '벌레에게', '얼음을', '이야기', '할', '수', '없다는', '하충어빙']`;
	const pyOut = $derived(`[${words.map((w) => `'${w}'`).join(', ')}]`);

	// '벌레가/벌레는/벌레를' 실험
	let bugOn = $state(false);
	const BUG = ['벌레가', '벌레는', '벌레를'];
	const bug = $derived(app.tok ? BUG.map((w) => ({ w, toks: app.tok!.tokenize(' ' + w), word: textToWordSequence(w)[0] })) : []);
	const shared = $derived.by(() => {
		if (!bug.length) return [] as number[];
		const sets = bug.map((b) => new Set(b.toks.ids));
		return [...sets[0]].filter((id) => sets.every((s) => s.has(id)));
	});
	const maxN = $derived(Math.max(words.length, bpe?.ids.length ?? 0, 16));
</script>

<LabShell id="A" title="토큰화 비교 실험실" pages="145~147" modes="모든 모드">
	<section class="rounded-lg border border-slate-300 bg-white p-3">
		<label class="block text-sm font-semibold" for="lab-a-text">문장</label>
		<div class="mt-1 flex flex-wrap gap-2">
			<input id="lab-a-text" class="min-w-0 flex-1 rounded border border-slate-400 px-2 py-1" bind:value={text} maxlength="200" data-testid="lab-a-input" />
			{#each EX as x, i}<button class="rounded border border-slate-400 px-2 text-sm" onclick={() => (text = x)}>교재 예문 {i + 1}</button>{/each}
		</div>
	</section>

	<div class="grid gap-3 md:grid-cols-3">
		<section class="rounded-lg border border-slate-300 bg-white p-3" data-testid="lab-a-word">
			<h2 class="font-semibold">단어 수준 토큰화 · <span data-testid="lab-a-word-count">{words.length}</span>개</h2>
			<p class="text-xs text-slate-600">공백·구두점 기준(Keras <code>text_to_word_sequence</code>와 같은 규칙)</p>
			<p class="mt-2 flex flex-wrap gap-1">{#each words as w}<span class="rounded border border-slate-400 bg-slate-50 px-1">{w}</span>{/each}</p>
		</section>
		<section class="rounded-lg border border-slate-300 bg-white p-3" data-testid="lab-a-bpe">
			<h2 class="font-semibold">KoGPT2 BPE · <span data-testid="lab-a-bpe-count">{bpe?.ids.length ?? 0}</span>개<Help term="bpe" /></h2>
			<p class="text-xs text-slate-600">이 앱의 모델이 실제로 쓰는 토크나이저(␣ = 띄어쓰기)</p>
			<p class="mt-2 flex flex-wrap gap-1">{#each bpe?.display ?? [] as t, i}<span class="rounded border border-indigo-400 bg-indigo-50 px-1" title="토큰 ID {bpe?.ids[i]}">{t}</span>{/each}</p>
		</section>
		<section class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">tiktoken o200k_base · 16개 <ExampleLabel kind="textbook" /></h2>
			<p class="text-xs text-slate-600">교재 146쪽 결과(「여름 벌레에게 얼음을 이야기할 수 없다는 하충어빙」). 다른 토크나이저라 이 앱에서 직접 계산하지 않고 교재 값을 보여 줘요.</p>
		</section>
	</div>

	<section class="rounded-lg border border-slate-300 bg-white p-3" aria-label="토큰 수 비교">
		<h2 class="font-semibold">토큰 수 비교</h2>
		{#each [['단어 수준', words.length, 'bg-slate-500'], ['KoGPT2 BPE', bpe?.ids.length ?? 0, 'bg-indigo-600'], ['o200k_base(교재 값)', 16, 'bg-amber-500']] as [n, v, c]}
			<div class="mt-1 grid grid-cols-[10rem_1fr_3rem] items-center gap-2 text-sm">
				<span>{n}</span><span class="h-3 rounded bg-slate-100"><span class="block h-full rounded {c}" style="width:{(Number(v) / maxN) * 100}%"></span></span><span class="tabular-nums">{v}개</span>
			</div>
		{/each}
		<p class="mt-2 text-xs text-slate-700"><strong>토크나이저가 다르면 결과도 달라요.</strong> 같은 문장도 모델마다 토큰 수와 경계가 달라요.</p>
	</section>

	<section class="grid gap-3 md:grid-cols-2">
		<div class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">교재 Python 코드와 비교</h2>
			<pre class="mt-1 overflow-x-auto rounded bg-slate-900 p-2 text-xs text-slate-100">{KERAS}</pre>
			<p class="mt-1 text-xs">교재 실행 결과: <code>{KERAS_OUT}</code></p>
			<p class="mt-1 text-xs">이 앱 결과({text === EX[0] ? '같은 문장' : '지금 문장'}): <code data-testid="lab-a-py">{pyOut}</code></p>
			{#if text === EX[0]}<p class="mt-1 text-sm font-semibold {pyOut === KERAS_OUT ? 'text-emerald-800' : 'text-red-800'}" data-testid="lab-a-same">{pyOut === KERAS_OUT ? '✔ 교재 코드와 같은 결과예요' : '✘ 교재 결과와 달라요'}</p>{/if}
		</div>
		<div class="rounded-lg border border-slate-300 bg-white p-3">
			<h2 class="font-semibold">'벌레가 / 벌레는 / 벌레를' 실험</h2>
			<button class="mt-1 rounded bg-indigo-700 px-2 py-0.5 text-sm text-white" onclick={() => (bugOn = true)} data-testid="lab-a-bug">실험하기</button>
			{#if bugOn}
				<table class="mt-2 w-full text-sm" data-testid="lab-a-bug-table">
					<thead class="text-xs text-slate-600"><tr><th class="text-left">말</th><th class="text-left">단어 수준</th><th class="text-left">BPE 토큰(ID)</th></tr></thead>
					<tbody>
						{#each bug as b}
							<tr class="border-t border-slate-100"><td>{b.w}</td><td>{b.word}</td>
								<td>{#each b.toks.ids as id, i}<span class="mr-1 rounded px-1 {shared.includes(id) ? 'bg-amber-200 font-semibold' : 'bg-slate-100'}">{b.toks.display[i]}({id})</span>{/each}</td></tr>
						{/each}
					</tbody>
				</table>
				<p class="mt-1 text-xs text-slate-700">단어 수준에서는 세 개가 모두 <strong>다른 단어</strong>예요.
					{#if shared.length}BPE에서는 <strong>{shared.map((id) => displayToken(app.tok!.idsToTokens([id])[0])).join(', ')}</strong> 토큰을 함께 써요(노란색).{:else}이 모델의 BPE는 세 말을 각각 한 토큰으로 기억해요. 공유하는 조각이 없어요.{/if}</p>
			{/if}
		</div>
	</section>

	<div class="grid gap-3 md:grid-cols-2">
		<ActivityBox code="A2-1" />
		<ActivityBox code="A2-2" />
	</div>
</LabShell>
