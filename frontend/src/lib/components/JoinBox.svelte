<script lang="ts">
	// 학급 입장: 학급 코드 + 닉네임(실명·이메일·전화번호를 쓰지 마세요)
	import { classroom } from '$lib/app/classroom.svelte';
	import { app } from '$lib/app/shared';
	let code = $state('');
	let nick = $state('');
	let err = $state('');
	let open = $state(false);
	async function join(ev: Event) {
		ev.preventDefault();
		err = (await classroom.join(code, nick)) ?? '';
		if (!err) {
			open = false;
			if (classroom.session) app.applyClass(classroom.session.classInfo);
		}
	}
</script>

{#if app.config && !app.config.serverAvailable}
	<span class="text-xs text-slate-600" title="학급 서버가 없는 공개 체험판이에요. 활동 응답은 이 브라우저에만 임시로 남아요." data-testid="no-server">공개 체험판(학급 기능 없음)</span>
{:else if classroom.session}
	<span class="flex items-center gap-1 text-xs" data-testid="joined">
		<span class="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">{classroom.session.nickname} · {classroom.session.classInfo.name}</span>
		<button class="underline" onclick={() => classroom.leave()}>나가기</button>
	</span>
{:else}
	<div class="relative">
		<button class="rounded border border-emerald-800 px-2 py-0.5 text-xs text-emerald-900" aria-expanded={open} onclick={() => (open = !open)} data-testid="join-open">학급 입장</button>
		{#if open}
			<form class="absolute right-0 top-7 z-40 w-64 space-y-1 rounded-md border border-slate-300 bg-white p-2 text-sm shadow-lg" onsubmit={join}>
				<label class="block">학급 코드<input class="w-full rounded border border-slate-400 px-1 uppercase" bind:value={code} required autocomplete="off" data-testid="join-code" /></label>
				<label class="block">닉네임<input class="w-full rounded border border-slate-400 px-1" bind:value={nick} required maxlength="20" autocomplete="off" data-testid="join-nick" /></label>
				<p class="text-[11px] text-slate-600">실명·이메일·전화번호는 쓰지 마세요.</p>
				{#if err}<p class="text-xs text-red-800" role="alert">{err}</p>{/if}
				<button class="w-full rounded bg-emerald-800 py-0.5 text-white" type="submit" data-testid="join-submit">입장</button>
			</form>
		{/if}
	</div>
{/if}
