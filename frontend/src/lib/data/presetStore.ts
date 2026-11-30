/**
 * PresetStore — 사전 계산 결과(교재 예문 + 생성 트리)를 불러와 실시간 모드와 비슷한 형태로 돌려준다.
 * 값은 빌드 때 같은 양자화 모델로 계산한 실제 값이다(가짜 데이터 아님).
 *
 * - 루트(교재 예문 그대로): 모든 층·헤드 어텐션, 전체 점수(51,200개) → 온도 변경도 정확
 * - 생성 트리 노드: 점수 상위 200개, 층별 헤드 평균 어텐션, 추천 헤드 어텐션만 → 온도 변경은 '상위 200개 기준 근사'
 */
import { f32, permille, u16 } from '$lib/core/b64';

const L = 12;
const H = 12;

export interface PresetIndexItem {
	id: string;
	section: number;
	page: string;
	title: string;
	prompt: string;
	file: string;
	tokens: number;
	recommendedHeads: { layer: number; head: number }[];
}

interface RawNode {
	p: number;
	t: number;
	d: number;
	emb64: string;
	topIds: string;
	topScores: string;
	rowAvg: string;
	recRows: string;
	kids?: number[];
}
interface RawPreset {
	id: string;
	prompt: string;
	title: string;
	section: number;
	page: string;
	modelVersion: string;
	tokens: { ids: number[]; tokens: string[]; wordIndex: number[]; words: string[] };
	root: { tokEmb64: string; attn: string; l0Scores: string; l0Masked: string; scores: string; hiddenMean: string };
	recommendedHeads: { layer: number; head: number }[];
	headSearch: unknown;
	tree: { depth: number; branch: number; topN: number; nodes: RawNode[] };
}

/** 화면이 쓰는 사전 계산 결과 한 장면(루트 또는 트리 노드) */
export interface PresetView {
	source: 'preset';
	presetId: string;
	nodeIndex: number;
	depth: number;
	ids: number[];
	T: number;
	/** 다음 토큰 점수. exact=true 면 51,200개 전체, 아니면 ids 의 상위 200개만 */
	scores: { exact: boolean; ids: Uint16Array | null; values: Float32Array };
	/** [L, T, T] 층별 헤드 평균 어텐션(항상 있음) */
	attnHeadAvg: Float32Array;
	/** [L, H, T, T] 모든 헤드 — 루트(교재 예문 그대로)에서만 */
	attnFull: Float32Array | null;
	recommendedHeads: { layer: number; head: number }[];
	/** [추천 헤드 수, T, T] */
	attnRecommended: Float32Array;
	/** [T, 64] 토큰 임베딩 앞 64차원 */
	tokEmb64: Float32Array;
	/** 0번 층 단계값(루트만) */
	l0: { scores: Float32Array; masked: Float32Array } | null;
	hiddenMean: Float32Array | null;
	/** 이 장면에서 이어갈 수 있는 다음 토큰(트리 자식). 비어 있으면 미리 계산한 범위 끝 */
	children: { tokenId: number; nodeIndex: number }[];
}

export class Preset {
	readonly raw: RawPreset;
	private rootAttn: Float32Array; // [L,H,T0,T0]
	private cache = new Map<number, PresetView>();

	constructor(raw: RawPreset) {
		this.raw = raw;
		this.rootAttn = permille(raw.root.attn);
	}

	get id() {
		return this.raw.id;
	}
	get rootIds() {
		return this.raw.tokens.ids;
	}

	/** 토큰 ID 열이 이 예문(+ 트리 경로)에 해당하면 노드 번호, 아니면 null */
	resolve(ids: number[]): number | null {
		const r = this.raw.tokens.ids;
		if (ids.length < r.length) return null;
		for (let i = 0; i < r.length; i++) if (ids[i] !== r[i]) return null;
		let node = 0;
		for (let i = r.length; i < ids.length; i++) {
			const kids = this.raw.tree.nodes[node].kids ?? [];
			const next = kids.find((k) => this.raw.tree.nodes[k].t === ids[i]);
			if (next === undefined) return null;
			node = next;
		}
		return node;
	}

	private path(nodeIndex: number): number[] {
		const p: number[] = [];
		for (let n = nodeIndex; n > 0; n = this.raw.tree.nodes[n].p) p.unshift(n);
		return p; // 루트(0) 제외, 깊이 순
	}

	view(nodeIndex = 0): PresetView {
		const hit = this.cache.get(nodeIndex);
		if (hit) return hit;
		const nodes = this.raw.tree.nodes;
		const path = this.path(nodeIndex);
		const T0 = this.raw.tokens.ids.length;
		const T = T0 + path.length;
		const ids = [...this.raw.tokens.ids, ...path.map((n) => nodes[n].t)];
		const rec = this.raw.recommendedHeads;

		// 층별 헤드 평균: 루트 행은 전체 헤드에서 평균, 이후 행은 노드에 저장된 행
		const avg = new Float32Array(L * T * T);
		for (let l = 0; l < L; l++)
			for (let q = 0; q < T0; q++)
				for (let k = 0; k <= q; k++) {
					let s = 0;
					for (let h = 0; h < H; h++) s += this.rootAttn[((l * H + h) * T0 + q) * T0 + k];
					avg[(l * T + q) * T + k] = s / H;
				}
		const recA = new Float32Array(rec.length * T * T);
		rec.forEach(({ layer, head }, r) => {
			for (let q = 0; q < T0; q++)
				for (let k = 0; k <= q; k++)
					recA[(r * T + q) * T + k] = this.rootAttn[((layer * H + head) * T0 + q) * T0 + k];
		});
		path.forEach((n, i) => {
			const q = T0 + i; // 이 노드가 덧붙인 토큰의 위치
			const S = q + 1;
			const row = permille(nodes[n].rowAvg); // [L, S]
			for (let l = 0; l < L; l++) avg.set(row.subarray(l * S, (l + 1) * S), (l * T + q) * T);
			if (rec.length) {
				const rr = permille(nodes[n].recRows); // [nRec, S]
				for (let r = 0; r < rec.length; r++) recA.set(rr.subarray(r * S, (r + 1) * S), (r * T + q) * T);
			}
		});

		const emb = new Float32Array(T * 64);
		emb.set(f32(this.raw.root.tokEmb64));
		path.forEach((n, i) => emb.set(f32(nodes[n].emb64), (T0 + i) * 64));

		const node = nodes[nodeIndex];
		const isRoot = nodeIndex === 0;
		const v: PresetView = {
			source: 'preset',
			presetId: this.raw.id,
			nodeIndex,
			depth: node.d,
			ids,
			T,
			scores: isRoot
				? { exact: true, ids: null, values: f32(this.raw.root.scores) }
				: { exact: false, ids: u16(node.topIds), values: f32(node.topScores) },
			attnHeadAvg: avg,
			attnFull: isRoot ? this.rootAttn : null,
			recommendedHeads: rec,
			attnRecommended: recA,
			tokEmb64: emb,
			l0: isRoot ? { scores: f32(this.raw.root.l0Scores), masked: f32(this.raw.root.l0Masked) } : null,
			hiddenMean: isRoot ? f32(this.raw.root.hiddenMean) : null,
			children: (node.kids ?? []).map((k) => ({ tokenId: nodes[k].t, nodeIndex: k }))
		};
		this.cache.set(nodeIndex, v);
		return v;
	}
}

export class PresetStore {
	private index: PresetIndexItem[] | null = null;
	private presets = new Map<string, Preset>();
	constructor(private baseUrl = '/data', private fetchImpl: typeof fetch = fetch.bind(globalThis)) {}

	async list(): Promise<PresetIndexItem[]> {
		if (!this.index) {
			const r = await this.fetchImpl(`${this.baseUrl}/presets/index.json`);
			if (!r.ok) throw new Error('사전 계산 목록을 불러오지 못했어요');
			this.index = (await r.json()).presets as PresetIndexItem[];
		}
		return this.index;
	}

	async get(id: string): Promise<Preset> {
		const hit = this.presets.get(id);
		if (hit) return hit;
		const item = (await this.list()).find((p) => p.id === id);
		if (!item) throw new Error(`없는 예문: ${id}`);
		const r = await this.fetchImpl(`${this.baseUrl}/${item.file}`);
		if (!r.ok) throw new Error('사전 계산 결과를 불러오지 못했어요');
		const p = new Preset(await r.json());
		this.presets.set(id, p);
		return p;
	}

	/** 입력 문장(공백 정리 후)이 교재 예문과 같으면 그 예문 */
	async findByPrompt(text: string): Promise<PresetIndexItem | null> {
		const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
		return (await this.list()).find((p) => norm(p.prompt) === norm(text)) ?? null;
	}

	/**
	 * 토큰 ID 열이 어느 예문의 트리 안에 있으면 그 장면.
	 * encode 를 주면 예문 문장을 토큰화해 앞부분이 맞는 예문 파일만 받는다(파일을 모두 받지 않도록).
	 */
	async resolveIds(ids: number[], encode?: (text: string) => number[]): Promise<PresetView | null> {
		for (const item of await this.list()) {
			if (encode) {
				const pids = encode(item.prompt);
				if (pids.length > ids.length || pids.some((x, i) => ids[i] !== x)) continue;
			}
			const p = await this.get(item.id);
			const n = p.resolve(ids);
			if (n !== null) return p.view(n);
		}
		return null;
	}
}
