/**
 * ModelManager — 모델 청크 다운로드 · Cache API 저장 · SHA-256 무결성 확인 · 진행률 · 일시정지/재개.
 * transformer-explainer 의 fetchChunks(버전 이름 캐시, 이전 캐시 삭제) 패턴을 확장해 새로 작성했다(MIT 고지: THIRD_PARTY_NOTICES.md).
 */
export interface ChunkInfo {
	file: string;
	size: number;
	sha256: string;
}
export interface Manifest {
	modelVersion: string;
	file: string;
	totalSize: number;
	sha256: string;
	chunks: ChunkInfo[];
	quantization: { key: string; tag: string; description: string };
	maxTokens: number;
	tokenizer: { dir: string };
}
export type LoadState = 'idle' | 'checking' | 'downloading' | 'paused' | 'verifying' | 'ready' | 'error';
export interface Progress {
	state: LoadState;
	loadedBytes: number;
	totalBytes: number;
	cachedChunks: number;
	totalChunks: number;
	fromCache: boolean;
	error?: string;
}

export const CACHE_PREFIX = 'kogpt2-explainer-model-';
const CONCURRENCY = 2; // 학교망: 한꺼번에 모두 요청하지 않는다

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
	const h = await crypto.subtle.digest('SHA-256', buf);
	return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class ModelManager {
	readonly baseUrl: string;
	manifest: Manifest | null = null;
	private abort: AbortController | null = null;
	private progress: Progress = {
		state: 'idle', loadedBytes: 0, totalBytes: 0, cachedChunks: 0, totalChunks: 0, fromCache: false
	};
	private listeners = new Set<(p: Progress) => void>();
	// 메모리 절약: 청크를 받는 즉시 하나의 버퍼(merged)의 제자리에 써 넣는다(사본을 따로 들고 있지 않음)
	private merged: Uint8Array | null = null;
	private done: boolean[] = [];

	/** @param baseUrl 예) /models/1.0.0  (manifest.json 이 있는 폴더) */
	constructor(baseUrl: string, private fetchImpl: typeof fetch = fetch.bind(globalThis)) {
		this.baseUrl = baseUrl.replace(/\/$/, '');
	}

	onProgress(fn: (p: Progress) => void): () => void {
		this.listeners.add(fn);
		fn(this.progress);
		return () => this.listeners.delete(fn);
	}
	private emit(patch: Partial<Progress>) {
		this.progress = { ...this.progress, ...patch };
		this.listeners.forEach((f) => f(this.progress));
	}
	get state(): LoadState {
		return this.progress.state;
	}
	get cacheName(): string {
		return CACHE_PREFIX + (this.manifest?.modelVersion ?? 'unknown');
	}

	async loadManifest(): Promise<Manifest> {
		if (this.manifest) return this.manifest;
		const r = await this.fetchImpl(`${this.baseUrl}/manifest.json`, { cache: 'no-cache' });
		if (!r.ok) throw new Error(`manifest.json 을 받지 못했어요 (${r.status})`);
		this.manifest = (await r.json()) as Manifest;
		this.done = this.manifest.chunks.map(() => false);
		this.emit({ totalBytes: this.manifest.totalSize, totalChunks: this.manifest.chunks.length });
		return this.manifest;
	}

	/** 캐시 상태(교사용 '모델 미리 받기' 화면) */
	async cacheStatus(): Promise<{ version: string; cachedChunks: number; totalChunks: number; complete: boolean }> {
		const m = await this.loadManifest();
		const cache = await caches.open(this.cacheName);
		let n = 0;
		for (const c of m.chunks) if (await cache.match(this.chunkUrl(c))) n++;
		return { version: m.modelVersion, cachedChunks: n, totalChunks: m.chunks.length, complete: n === m.chunks.length };
	}

	private chunkUrl(c: ChunkInfo): string {
		return `${this.baseUrl}/${c.file}`;
	}

	async deleteOldCaches(): Promise<string[]> {
		const keep = this.cacheName;
		const names = await caches.keys();
		const old = names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== keep);
		await Promise.all(old.map((n) => caches.delete(n)));
		return old;
	}

	async clearCache(): Promise<void> {
		await caches.delete(this.cacheName);
	}

	/**
	 * 모든 청크를 받아(캐시 우선) 검증한 뒤 하나의 ArrayBuffer 로 합쳐 돌려준다.
	 * pause() 로 멈추면 'paused' 예외로 끝나고, 다시 호출하면 받은 청크는 건너뛴다.
	 */
	async load(): Promise<ArrayBuffer> {
		const m = await this.loadManifest();
		this.emit({ state: 'checking', error: undefined });
		try {
			await navigator.storage?.persist?.();
		} catch {
			/* 무시 */
		}
		await this.deleteOldCaches();
		const cache = await caches.open(this.cacheName);
		this.abort = new AbortController();
		const signal = this.abort.signal;

		if (!this.merged || this.merged.byteLength !== m.totalSize) {
			this.merged = new Uint8Array(m.totalSize);
			this.done = m.chunks.map(() => false);
		}
		const offsets: number[] = [];
		m.chunks.reduce((off, c) => (offsets.push(off), off + c.size), 0);
		const merged = this.merged;
		let loaded = m.chunks.reduce((a, c, i) => a + (this.done[i] ? c.size : 0), 0);
		let fromCacheAll = true;
		const queue = m.chunks.map((c, i) => ({ c, i })).filter(({ i }) => !this.done[i]);
		this.emit({ state: 'downloading', loadedBytes: loaded });

		const work = async () => {
			while (queue.length) {
				if (signal.aborted) return;
				const { c, i } = queue.shift()!;
				const url = this.chunkUrl(c);
				let buf: ArrayBuffer | null = null;
				const hit = await cache.match(url);
				if (hit) {
					buf = await hit.arrayBuffer();
					if ((await sha256Hex(buf)) !== c.sha256) {
						await cache.delete(url); // 손상된 캐시 → 다시 받기
						buf = null;
					}
				}
				if (!buf) {
					fromCacheAll = false;
					const r = await this.fetchImpl(url, { signal });
					if (!r.ok) throw new Error(`모델 조각을 받지 못했어요: ${c.file} (${r.status})`);
					buf = await r.arrayBuffer();
					if ((await sha256Hex(buf)) !== c.sha256) throw new Error(`모델 조각이 손상됐어요: ${c.file}`);
					await cache.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }));
				}
				if (buf.byteLength !== c.size) throw new Error(`모델 조각 크기가 달라요: ${c.file}`);
				merged.set(new Uint8Array(buf), offsets[i]);
				this.done[i] = true;
				loaded += buf.byteLength;
				this.emit({ loadedBytes: loaded, cachedChunks: this.done.filter(Boolean).length });
			}
		};

		try {
			await Promise.all(Array.from({ length: CONCURRENCY }, work));
		} catch (e) {
			if (signal.aborted) {
				this.emit({ state: 'paused' });
				throw new Error('paused');
			}
			this.emit({ state: 'error', error: (e as Error).message });
			throw e;
		}
		if (signal.aborted) {
			this.emit({ state: 'paused' });
			throw new Error('paused');
		}

		this.emit({ state: 'verifying' });
		if (!this.done.every(Boolean)) {
			this.emit({ state: 'error', error: '모델 조각이 빠졌어요' });
			throw new Error('missing chunks');
		}
		this.merged = null; // 소유권을 호출자에게 넘긴다(워커로 Transferable 전송)
		this.done = m.chunks.map(() => false);
		this.emit({ state: 'ready', fromCache: fromCacheAll });
		return merged.buffer as ArrayBuffer;
	}

	pause(): void {
		this.abort?.abort();
	}
}
