/**
 * 학급 세션과 활동 응답.
 * - 학급 코드 + 닉네임만 쓴다(개인정보 없음). 세션 토큰은 이 탭에만(sessionStorage) 둔다.
 * - 학급에 들어오지 않았으면 응답은 이 브라우저 메모리에만 있다가 탭을 닫으면 사라진다.
 * - 학생이 입력한 실험 문장은 서버로 보내지 않는다. '제출'한 활동 응답만 보낸다.
 */
import { u } from '$lib/paths';
import builtin from '$lib/data/activities.json';
import type { RunMode } from '$lib/core/modeController';

export interface Activity {
	sectionNo: number;
	code: string;
	title: string;
	promptText: string;
	answerType: 'TEXT' | 'CHOICE' | 'JSON';
}
export interface Session {
	sessionToken: string;
	nickname: string;
	classInfo: { code: string; name: string; runMode: string; fixedSeed: number | null; visibleSections: number[] };
}
const KEY = 'llm-explainer-session';

function readSession(): Session | null {
	try {
		const s = sessionStorage.getItem(KEY);
		return s ? (JSON.parse(s) as Session) : null;
	} catch {
		return null;
	}
}

class Classroom {
	session = $state<Session | null>(null);
	activities = $state<Activity[]>(builtin.activities as Activity[]);
	/** 이 브라우저에 남긴 응답(제출 여부 포함) */
	answers = $state<Record<string, { text: string; payload?: unknown; saved: 'server' | 'local' }>>({});
	private loaded = false;

	init() {
		if (this.loaded) return;
		this.loaded = true;
		this.session = readSession();
		fetch(u('/api/activities'))
			.then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
			.then((a) => {
				if (Array.isArray(a) && a.length) this.activities = a;
			})
			.catch(() => {});
	}

	activity(code: string): Activity | undefined {
		return this.activities.find((a) => a.code === code);
	}

	async join(classCode: string, nickname: string): Promise<string | null> {
		try {
			const r = await fetch(u('/api/sessions'), {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ classCode: classCode.trim(), nickname: nickname.trim() })
			});
			const body = await r.json().catch(() => ({}));
			if (!r.ok) return body.message ?? '입장하지 못했어요';
			this.session = body as Session;
			try {
				sessionStorage.setItem(KEY, JSON.stringify(body));
			} catch {
				/* 저장 못 해도 이 화면에서는 동작 */
			}
			return null;
		} catch {
			return '서버에 연결할 수 없어요. 응답은 이 브라우저에만 임시로 남아요.';
		}
	}

	leave() {
		this.session = null;
		try {
			sessionStorage.removeItem(KEY);
		} catch {
			/* 무시 */
		}
	}

	/** 활동 응답 제출: 학급 세션이 있으면 서버에, 없으면 이 브라우저 메모리에만 */
	async submit(code: string, text: string, payload: unknown, mode: RunMode): Promise<{ saved: 'server' | 'local'; error?: string }> {
		if (this.session) {
			try {
				const r = await fetch(u('/api/responses'), {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'X-Session-Token': this.session.sessionToken },
					body: JSON.stringify({ activityCode: code, answerText: text || null, payload: payload ?? null, runMode: mode.toUpperCase() })
				});
				if (r.ok) {
					this.answers = { ...this.answers, [code]: { text, payload, saved: 'server' } };
					return { saved: 'server' };
				}
				const b = await r.json().catch(() => ({}));
				if (r.status === 401) this.leave();
				this.answers = { ...this.answers, [code]: { text, payload, saved: 'local' } };
				return { saved: 'local', error: b.message ?? '제출하지 못했어요' };
			} catch {
				/* 아래로 */
			}
		}
		this.answers = { ...this.answers, [code]: { text, payload, saved: 'local' } };
		return { saved: 'local', error: this.session ? '서버에 연결할 수 없어요' : undefined };
	}
}

export const classroom = new Classroom();
