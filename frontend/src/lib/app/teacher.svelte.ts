/** 교사 화면 상태·API. 교사 토큰은 이 탭(sessionStorage)에만 둔다. */
import { u } from '$lib/paths';
const KEY = 'llm-explainer-teacher';

export interface ResponseRow {
	id: number; nickname: string; sectionNo: number; activityCode: string; activityTitle: string;
	answerText: string | null; payloadJson: string | null; runMode: string | null; createdAt: string;
}
export interface WordRow { id: number; word: string; createdBy: string }
export interface LoadStatRow { date: string; result: string; deviceTier: string; avgLoadMs: number; count: number }
export interface Settings { runMode: 'AUTO' | 'PRESET' | 'RULE'; fixedSeed: number | null; visibleSections: number[] }

class Teacher {
	token = $state<string | null>(null);
	code = $state<string | null>(null);
	name = $state<string | null>(null);

	init() {
		try {
			const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
			if (s) Object.assign(this, s);
		} catch {
			/* 무시 */
		}
	}
	private save() {
		try {
			sessionStorage.setItem(KEY, JSON.stringify({ token: this.token, code: this.code, name: this.name }));
		} catch {
			/* 무시 */
		}
	}
	logout() {
		this.token = this.code = this.name = null;
		try {
			sessionStorage.removeItem(KEY);
		} catch {
			/* 무시 */
		}
	}

	private async call<T>(method: string, url: string, body?: unknown): Promise<T> {
		const r = await fetch(url, {
			method,
			headers: { 'Content-Type': 'application/json', ...(this.token ? { 'X-Teacher-Token': this.token } : {}) },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		if (r.status === 401) this.logout();
		if (!r.ok) {
			const b = await r.json().catch(() => ({}));
			throw new Error(b.message ?? `요청 실패(${r.status})`);
		}
		return r.status === 204 ? (undefined as T) : ((await r.json()) as T);
	}

	async create(name: string, pin: string) {
		const r = await this.call<{ code: string; name: string; teacherToken: string }>('POST', u('/api/classes'), { name, teacherPin: pin });
		this.token = r.teacherToken;
		this.code = r.code;
		this.name = r.name;
		this.save();
	}
	async login(code: string, pin: string) {
		const r = await this.call<{ code: string; name: string; teacherToken: string }>('POST', u('/api/teacher/login'), { code, pin });
		this.token = r.teacherToken;
		this.code = r.code;
		this.name = r.name;
		this.save();
	}
	responses() {
		return this.call<ResponseRow[]>('GET', u(`/api/teacher/classes/${this.code}/responses`));
	}
	async downloadCsv() {
		const r = await fetch(u(`/api/teacher/classes/${this.code}/responses?format=csv`), { headers: { 'X-Teacher-Token': this.token ?? '' } });
		if (!r.ok) throw new Error('CSV 를 받지 못했어요');
		const url = URL.createObjectURL(await r.blob());
		const a = Object.assign(document.createElement('a'), { href: url, download: `responses-${this.code}.csv` });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	async settings(): Promise<Settings> {
		const c = await this.call<{ defaultRunMode: Settings['runMode']; fixedSeed: number | null; visibleSections: number[] }>('GET', u(`/api/config?classCode=${this.code}`));
		return { runMode: c.defaultRunMode, fixedSeed: c.fixedSeed ?? null, visibleSections: c.visibleSections };
	}
	saveSettings(s: Settings) {
		return this.call<Settings>('PUT', u(`/api/teacher/classes/${this.code}/settings`), s);
	}
	words() {
		return this.call<WordRow[]>('GET', u('/api/teacher/blocked-words'));
	}
	addWord(word: string) {
		return this.call<WordRow>('POST', u('/api/teacher/blocked-words'), { word });
	}
	updateWord(id: number, word: string) {
		return this.call<WordRow>('PUT', u(`/api/teacher/blocked-words/${id}`), { word });
	}
	deleteWord(id: number) {
		return this.call<void>('DELETE', u(`/api/teacher/blocked-words/${id}`));
	}
	loadStats() {
		return this.call<LoadStatRow[]>('GET', u('/api/teacher/load-stats'));
	}
}
export const teacher = new Teacher();
