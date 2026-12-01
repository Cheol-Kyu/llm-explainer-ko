/**
 * 서버 API 클라이언트. 서버(Spring Boot)가 없어도 앱이 동작하도록 실패하면 기본값을 쓴다.
 * 학생이 입력한 문장은 서버로 보내지 않는다(활동 응답 제출만 예외).
 */
import { u } from '$lib/paths';
import builtinBlocked from '$lib/data/blocked-words.default.json';
import { DEFAULT_MODEL_VERSION, ORT_WASM_PATH } from '$lib/config';
import type { TeacherMode } from '$lib/core/modeController';

export interface AppConfig {
	modelVersion: string;
	manifestPath: string;
	ortWasmPath: string;
	defaultRunMode: TeacherMode;
	fixedSeed: number | null;
	visibleSections: number[];
	serverAvailable: boolean;
}

async function getJson<T>(url: string, timeoutMs = 4000): Promise<T> {
	const ac = new AbortController();
	const t = setTimeout(() => ac.abort(), timeoutMs);
	try {
		const r = await fetch(url, { signal: ac.signal, headers: { Accept: 'application/json' } });
		if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(String(r.status));
		return (await r.json()) as T;
	} finally {
		clearTimeout(t);
	}
}

export async function loadConfig(classCode?: string | null): Promise<AppConfig> {
	try {
		const c = await getJson<Omit<AppConfig, 'serverAvailable'>>(
			u('/api/config') + (classCode ? `?classCode=${encodeURIComponent(classCode)}` : '')
		);
		return { ...c, fixedSeed: c.fixedSeed ?? null, serverAvailable: true };
	} catch {
		return {
			modelVersion: DEFAULT_MODEL_VERSION,
			manifestPath: u(`/models/${DEFAULT_MODEL_VERSION}/manifest.json`),
			ortWasmPath: ORT_WASM_PATH,
			defaultRunMode: 'AUTO',
			fixedSeed: null,
			visibleSections: [1, 2, 3, 4, 5],
			serverAvailable: false
		};
	}
}

/** 서버 금칙어(교사 관리). 서버가 없으면 빌드에 포함된 기본 목록 */
export async function loadBlockedWords(): Promise<{ version: string; words: string[]; source: 'server' | 'builtin' }> {
	try {
		const r = await getJson<{ version: string; words: string[] }>(u('/api/blocked-words'));
		return { ...r, source: 'server' };
	} catch {
		return { version: builtinBlocked.version, words: builtinBlocked.words, source: 'builtin' };
	}
}

/** (선택) 모델 로딩 집계: 결과·기기 등급·시간만 보낸다 */
export function reportLoad(result: 'OK' | 'FAIL' | 'SKIPPED', deviceTier: string, loadMs: number): void {
	fetch(u('/api/telemetry/load'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ result, deviceTier, loadMs: Math.round(loadMs) })
	}).catch(() => {});
}
