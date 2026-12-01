<script lang="ts">
	// '활동하기' 응답 칸: 서술형(TEXT) 또는 선택형(CHOICE)
	import { classroom } from '$lib/app/classroom.svelte';
	import { app } from '$lib/app/shared';
	let { code, choices = [], payload = null }: { code: string; choices?: string[]; payload?: unknown } = $props();
	const a = $derived(classroom.activity(code));
	const prev = $derived(classroom.answers[code]);
	let text = $state('');
	let status = $state('');
	let sending = $state(false);
	$effect(() => {
		if (prev && !text) text = prev.text;
	});
	async function submit(ev: Event) {
		ev.preventDefault();
		if (!text.trim()) {
			status = '응답을 먼저 써 주세요.';
			return;
		}
		sending = true;
		const r = await classroom.submit(code, text.trim(), payload, app.mode);
		sending = false;
		status = r.saved === 'server' ? '제출했어요.' : r.error ? `${r.error} — 이 브라우저에만 임시 저장했어요.` : '이 브라우저에만 임시 저장했어요(학급에 입장하면 제출할 수 있어요).';
	}
</script>

{#if a}
	<form class="rounded-md border border-emerald-700 bg-emerald-50 p-2 text-sm" onsubmit={submit} data-testid="activity-{code}">
		<p class="font-semibold text-emerald-900">활동하기 · {a.title}</p>
		<p class="mt-0.5 text-slate-800">{a.promptText}</p>
		{#if a.answerType === 'CHOICE' && choices.length}
			<fieldset class="mt-1 flex flex-wrap gap-1">
				<legend class="sr-only">고르기</legend>
				{#each choices as c}
					<label class="cursor-pointer rounded border px-2 py-0.5 {text === c ? 'border-emerald-800 bg-white font-semibold' : 'border-slate-400 bg-white'}">
						<input class="sr-only" type="radio" name="choice-{code}" value={c} bind:group={text} />{c}</label>
				{/each}
			</fieldset>
		{:else}
			<label class="sr-only" for="ans-{code}">응답</label>
			<textarea id="ans-{code}" class="mt-1 w-full rounded border border-slate-400 bg-white p-1 text-sm" rows="3" maxlength="2000" bind:value={text}></textarea>
		{/if}
		<div class="mt-1 flex items-center gap-2">
			<button class="rounded bg-emerald-800 px-3 py-0.5 text-white disabled:opacity-50" disabled={sending} type="submit">제출</button>
			<span class="text-xs text-slate-700" role="status">{status || (prev ? (prev.saved === 'server' ? '제출한 응답이 있어요.' : '임시 저장한 응답이 있어요.') : '')}</span>
		</div>
	</form>
{/if}
