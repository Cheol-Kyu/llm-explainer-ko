<script lang="ts">
	import { u } from '$lib/paths';
	import { base } from '$lib/paths';
	import { onMount } from 'svelte';
	import { teacher, type ResponseRow, type Settings, type WordRow, type LoadStatRow } from '$lib/app/teacher.svelte';
	import builtinActs from '$lib/data/activities.json';
	import Footer from '$lib/components/Footer.svelte';

	let serverOk = $state<boolean | null>(null);
	let tab = $state<'responses' | 'settings' | 'words' | 'prepare'>('responses');
	let msg = $state('');
	let err = $state('');

	// 로그인/학급 만들기
	let lcode = $state(''), lpin = $state(''), cname = $state(''), cpin = $state('');
	async function doLogin(ev: Event) {
		ev.preventDefault();
		err = '';
		try { await teacher.login(lcode.trim(), lpin); await loadAll(); } catch (e) { err = (e as Error).message; }
	}
	async function doCreate(ev: Event) {
		ev.preventDefault();
		err = '';
		try { await teacher.create(cname.trim(), cpin); await loadAll(); } catch (e) { err = (e as Error).message; }
	}

	let rows = $state<ResponseRow[]>([]);
	let settings = $state<Settings | null>(null);
	let words = $state<WordRow[]>([]);
	let stats = $state<LoadStatRow[]>([]);
	let filter = $state('');
	async function loadAll() {
		if (!teacher.token) return;
		try {
			[rows, settings, words, stats] = await Promise.all([teacher.responses(), teacher.settings(), teacher.words(), teacher.loadStats()]);
		} catch (e) {
			err = (e as Error).message;
		}
	}
	onMount(async () => {
		teacher.init();
		serverOk = await fetch(u('/api/config')).then((r) => r.ok && (r.headers.get('content-type') ?? '').includes('json')).catch(() => false);
		await loadAll();
	});

	const acts = builtinActs.activities;
	const grouped = $derived.by(() => {
		const m = new Map<string, ResponseRow[]>();
		for (const r of rows) if (!filter || r.activityCode === filter) m.set(r.activityCode, [...(m.get(r.activityCode) ?? []), r]);
		return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
	});
	const students = $derived(new Set(rows.map((r) => r.nickname)).size);

	async function save(ev: Event) {
		ev.preventDefault();
		if (!settings) return;
		try {
			settings = await teacher.saveSettings(settings);
			msg = '설정을 저장했어요. 학생 화면은 새로고침하거나 다시 입장하면 바뀌어요.';
		} catch (e) { err = (e as Error).message; }
	}
	let seedOn = $derived(settings?.fixedSeed != null);
	function toggleSection(n: number, on: boolean) {
		if (!settings) return;
		settings.visibleSections = on ? [...new Set([...settings.visibleSections, n])].sort() : settings.visibleSections.filter((x) => x !== n);
	}

	let newWord = $state('');
	async function addWord(ev: Event) {
		ev.preventDefault();
		try { await teacher.addWord(newWord); newWord = ''; words = await teacher.words(); msg = '금칙어를 추가했어요.'; } catch (e) { err = (e as Error).message; }
	}
	let editing = $state<number | null>(null);
	let editText = $state('');
	async function saveEdit(id: number) {
		try { await teacher.updateWord(id, editText); editing = null; words = await teacher.words(); } catch (e) { err = (e as Error).message; }
	}
	async function del(w: WordRow) {
		if (!confirm(`'${w.word}' 를 지울까요?`)) return;
		try { await teacher.deleteWord(w.id); words = await teacher.words(); } catch (e) { err = (e as Error).message; }
	}
	const SECTIONS = ['1. 대규모 언어 모델 이해하기', '2. 토큰화 전처리', '3. 임베딩', '4. 셀프어텐션', '5. 확률적 생성'];
	const tierName: Record<string, string> = { high: '높음', mid: '보통', low: '낮음', unknown: '알 수 없음' };
	const modeName: Record<string, string> = { LIVE: '실시간', PRESET: '사전 계산', RULE: '규칙 기반' };
	const resultName: Record<string, string> = { OK: '성공', FAIL: '실패', SKIPPED: '기기 사양으로 건너뜀' };
</script>

<svelte:head><title>교사 화면 · LLM 작동 원리 탐험기</title></svelte:head>
<div class="flex min-h-screen flex-col bg-slate-100 text-slate-900">
	<header class="flex flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-4 py-2">
		<a class="text-sm text-indigo-800 underline" href="{base}/">← 탐험기</a>
		<h1 class="text-lg font-bold">교사 화면</h1>
		{#if teacher.token}
			<span class="rounded bg-emerald-100 px-2 py-0.5 text-sm" data-testid="t-class">{teacher.name} · 학급 코드 <strong class="tracking-widest">{teacher.code}</strong></span>
			<button class="ml-auto rounded border border-slate-400 px-2 text-sm" onclick={() => teacher.logout()}>로그아웃</button>
		{/if}
	</header>
	<main class="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4">
		{#if serverOk === false}
			<p class="rounded border border-amber-700 bg-amber-50 p-3" role="alert">서버에 연결할 수 없어요. 교사 화면은 학교 서버(docker compose)로 실행했을 때 쓸 수 있어요. 탐험기와 실험실은 서버 없이도 동작해요.</p>
		{/if}
		{#if err}<p class="rounded border border-red-700 bg-red-50 p-2 text-sm text-red-900" role="alert">{err} <button class="underline" onclick={() => (err = '')}>닫기</button></p>{/if}
		{#if msg}<p class="rounded border border-emerald-700 bg-emerald-50 p-2 text-sm" role="status">{msg} <button class="underline" onclick={() => (msg = '')}>닫기</button></p>{/if}

		{#if !teacher.token}
			<div class="grid gap-4 md:grid-cols-2">
				<form class="space-y-2 rounded-lg border border-slate-300 bg-white p-4" onsubmit={doLogin}>
					<h2 class="font-semibold">로그인</h2>
					<label class="block text-sm">학급 코드<input class="w-full rounded border border-slate-400 px-2 py-1 uppercase" bind:value={lcode} required data-testid="t-login-code" /></label>
					<label class="block text-sm">교사 PIN<input class="w-full rounded border border-slate-400 px-2 py-1" type="password" inputmode="numeric" bind:value={lpin} required data-testid="t-login-pin" /></label>
					<button class="rounded bg-indigo-700 px-3 py-1 text-white" type="submit" data-testid="t-login">로그인</button>
				</form>
				<form class="space-y-2 rounded-lg border border-slate-300 bg-white p-4" onsubmit={doCreate}>
					<h2 class="font-semibold">새 학급 만들기</h2>
					<label class="block text-sm">학급 이름<input class="w-full rounded border border-slate-400 px-2 py-1" bind:value={cname} maxlength="60" required placeholder="예: 2학년 3반 정보" data-testid="t-create-name" /></label>
					<label class="block text-sm">교사 PIN(숫자 4~8자리)<input class="w-full rounded border border-slate-400 px-2 py-1" type="password" inputmode="numeric" pattern={'\\d{4,8}'} bind:value={cpin} required data-testid="t-create-pin" /></label>
					<button class="rounded bg-emerald-800 px-3 py-1 text-white" type="submit" data-testid="t-create">학급 코드 발급</button>
					<p class="text-xs text-slate-600">학생은 학급 코드와 닉네임만으로 들어와요. 실명·이메일·전화번호는 받지 않아요.</p>
				</form>
			</div>
		{:else}
			<div class="flex flex-wrap gap-1" role="tablist" aria-label="교사 메뉴">
				{#each [['responses', '학생 응답'], ['settings', '수업 설정'], ['words', '금칙어'], ['prepare', '수업 준비']] as [k, label]}
					<button role="tab" aria-selected={tab === k} class="rounded px-3 py-1 text-sm {tab === k ? 'bg-indigo-700 text-white' : 'border border-slate-400 bg-white'}" onclick={() => { tab = k as typeof tab; loadAll(); }} data-testid="t-tab-{k}">{label}</button>
				{/each}
			</div>

			{#if tab === 'responses'}
				<section class="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
					<div class="flex flex-wrap items-center gap-2">
						<h2 class="font-semibold">학생 응답 <span class="text-sm font-normal text-slate-600">· 응답 {rows.length}개 · 학생 {students}명</span></h2>
						<label class="text-sm">활동
							<select class="rounded border border-slate-400" bind:value={filter}><option value="">전체</option>{#each acts as a}<option value={a.code}>{a.code} {a.title}</option>{/each}</select></label>
						<button class="rounded border border-slate-400 px-2 text-sm" onclick={loadAll} data-testid="t-refresh">새로고침</button>
						<button class="rounded bg-emerald-800 px-2 text-sm text-white" onclick={() => teacher.downloadCsv().catch((e) => (err = e.message))} data-testid="t-csv">CSV 내보내기</button>
					</div>
					{#if grouped.length === 0}<p class="text-sm text-slate-600">아직 제출된 응답이 없어요.</p>{/if}
					{#each grouped as [code, list]}
						<article class="rounded border border-slate-200 p-2" data-testid="t-group-{code}">
							<h3 class="text-sm font-semibold">{code} · {list[0].activityTitle} <span class="font-normal text-slate-600">({list.length}명)</span></h3>
							<table class="mt-1 w-full text-left text-sm">
								<thead class="text-xs text-slate-600"><tr><th>닉네임</th><th>응답</th><th>모드</th><th>제출 시각</th></tr></thead>
								<tbody>
									{#each list as r}
										<tr class="border-t border-slate-100" data-testid="t-row"><td class="font-semibold">{r.nickname}</td><td>{r.answerText ?? ''}{#if r.payloadJson}<code class="ml-1 text-xs text-slate-600">{r.payloadJson}</code>{/if}</td><td class="text-xs">{r.runMode ? (modeName[r.runMode] ?? r.runMode) : ''}</td><td class="text-xs tabular-nums">{r.createdAt}</td></tr>
									{/each}
								</tbody>
							</table>
						</article>
					{/each}
				</section>
			{:else if tab === 'settings' && settings}
				<form class="space-y-4 rounded-lg border border-slate-300 bg-white p-4" onsubmit={save}>
					<fieldset>
						<legend class="font-semibold">기본 실행 모드</legend>
						{#each [['AUTO', '자동', '모델을 받을 수 있으면 실시간, 아니면 사전 계산·규칙 기반'], ['PRESET', '사전 계산 고정', '저사양 교실·느린 학교망: 모델을 받지 않고 교재 예문만'], ['RULE', '규칙 기반 고정', '빈도 기반 예측만(LLM 아님). 어텐션은 볼 수 없어요']] as [v, n, d]}
							<label class="mt-1 flex items-start gap-2 text-sm"><input type="radio" name="mode" value={v} bind:group={settings.runMode} data-testid="t-mode-{v}" /><span><strong>{n}</strong> — {d}</span></label>
						{/each}
					</fieldset>
					<fieldset>
						<legend class="font-semibold">공개할 절(교과서 패널)</legend>
						{#each SECTIONS as s, i}
							<label class="mr-3 inline-flex items-center gap-1 text-sm"><input type="checkbox" checked={settings.visibleSections.includes(i + 1)} onchange={(ev) => toggleSection(i + 1, (ev.target as HTMLInputElement).checked)} />{s}</label>
						{/each}
					</fieldset>
					<fieldset>
						<legend class="font-semibold">수업용 시드 고정</legend>
						<label class="flex items-center gap-2 text-sm"><input type="checkbox" checked={seedOn} onchange={(ev) => (settings!.fixedSeed = (ev.target as HTMLInputElement).checked ? 2026 : null)} data-testid="t-seed" />모든 학생이 같은 생성 결과를 보게 하기</label>
						{#if settings.fixedSeed != null}<label class="mt-1 block text-sm">시드 값 <input type="number" class="w-28 rounded border border-slate-400 px-1" bind:value={settings.fixedSeed} /></label>{/if}
					</fieldset>
					<button class="rounded bg-indigo-700 px-3 py-1 text-white" type="submit" data-testid="t-save">설정 저장</button>
				</form>
			{:else if tab === 'words'}
				<section class="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
					<h2 class="font-semibold">금칙어 관리 <span class="text-sm font-normal text-slate-600">· {words.length}개(학교 전체 공통)</span></h2>
					<p class="text-sm text-slate-700">KoGPT2는 걸러지지 않은 글로 학습해 부적절한 말을 만들 수 있어요. 여기 있는 낱말이 들어간 후보는 학생 화면에서 ■■로 가리고 뽑지 않아요. 일상 낱말과 겹치면 오히려 수업을 방해할 수 있으니 주의하세요(예: '보지' → '보지 않다').</p>
					<form class="flex gap-2" onsubmit={addWord}>
						<input class="rounded border border-slate-400 px-2" bind:value={newWord} maxlength="40" required placeholder="추가할 금칙어" data-testid="t-word-input" />
						<button class="rounded bg-indigo-700 px-3 text-white" type="submit" data-testid="t-word-add">추가</button>
					</form>
					<ul class="grid gap-1 sm:grid-cols-2 md:grid-cols-3" data-testid="t-words">
						{#each words as w (w.id)}
							<li class="flex items-center justify-between gap-1 rounded border border-slate-200 px-2 py-0.5 text-sm">
								{#if editing === w.id}
									<input class="min-w-0 flex-1 rounded border border-slate-400 px-1" bind:value={editText} aria-label="금칙어 수정" />
									<button class="text-xs underline" onclick={() => saveEdit(w.id)}>저장</button>
								{:else}
									<span>{w.word}</span>
									<span class="flex gap-1 text-xs"><button class="underline" onclick={() => { editing = w.id; editText = w.word; }}>수정</button><button class="underline text-red-800" onclick={() => del(w)}>삭제</button></span>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{:else if tab === 'prepare'}
				<section class="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
					<h2 class="font-semibold">수업 준비</h2>
					<ol class="list-decimal space-y-1 pl-5 text-sm">
						<li>수업 전, 학생 PC마다 <a class="text-indigo-800 underline" href="{base}/prefetch">모델 미리 받기</a> 화면을 한 번 열어 두세요. 모델(약 124MB)을 받아 브라우저에 저장하면 수업 시간에는 다시 받지 않아요.</li>
						<li>학교망이 느리면 한꺼번에 받지 말고 모둠별로 나누어 받으세요. 받는 동안에도 탐험기는 사전 계산 모드로 바로 쓸 수 있어요.</li>
						<li>학생에게 학급 코드 <strong>{teacher.code}</strong> 를 알려 주세요(탐험기 위쪽 '학급 입장').</li>
						<li>큰 화면으로 설명할 때는 탐험기의 <a class="text-indigo-800 underline" href="{base}/?present=1">수업 진행 모드</a>(큰 글씨, 시드 고정, 느린 애니메이션)를 쓰세요.</li>
					</ol>
					<h3 class="font-semibold">모델 로딩 현황(집계값)</h3>
					<p class="text-xs text-slate-600">날짜·결과·기기 등급별 횟수와 평균 시간만 모아요. 학생·기기를 구별하는 정보는 저장하지 않아요.</p>
					{#if stats.length}
						<table class="w-full max-w-2xl text-sm" data-testid="t-stats">
							<thead class="text-xs text-slate-600"><tr><th class="text-left">날짜</th><th>결과</th><th>기기 등급</th><th>횟수</th><th>평균 시간</th></tr></thead>
							<tbody>{#each stats as s}<tr class="border-t border-slate-100"><td>{s.date}</td><td class="text-center">{resultName[s.result] ?? s.result}</td><td class="text-center">{tierName[s.deviceTier] ?? s.deviceTier}</td><td class="text-center tabular-nums">{s.count}</td><td class="text-center tabular-nums">{(s.avgLoadMs / 1000).toFixed(1)}초</td></tr>{/each}</tbody>
						</table>
					{:else}<p class="text-sm text-slate-600">아직 집계가 없어요.</p>{/if}
				</section>
			{/if}
		{/if}
	</main>
	<Footer />
</div>
