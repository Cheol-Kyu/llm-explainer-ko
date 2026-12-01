/**
 * Engine — 메인 화면의 상태와 동작(스토어 중심 상태 관리, transformer-explainer 패턴 참고·새로 작성).
 *
 * 흐름: 입력(토큰 ID) → 모드 결정(ModeController) → 장면(Scene) 계산 → 확률(온도·금칙어) → 선택(생성)
 *  - 실시간: 브라우저 Web Worker 의 KoGPT2 (이어서 계산)
 *  - 사전 계산: PresetStore(교재 예문 + 생성 트리)
 *  - 규칙 기반: 어절 n-gram 빈도(LLM 아님)
 */
import { u } from '$lib/paths';
import { checkDevice, type DeviceReport } from '$lib/model/device';
import { ModelManager, type Progress } from '$lib/model/modelManager';
import { KoTokenizer, MAX_TOKENS } from '$lib/model/tokenizer';
import { InferenceClient } from '$lib/worker/inferenceClient';
import { PresetStore, type PresetIndexItem } from '$lib/data/presetStore';
import { RuleModel } from '$lib/core/ruleModel';
import { ModeController, type ModeChange, type RunMode, type TeacherMode } from '$lib/core/modeController';
import { Blocklist } from '$lib/core/blocklist';
import { softmaxWithTemperature, applyTemperatureToProbs, topK } from '$lib/core/probability';
import { selectToken, type SelectionMode } from '$lib/core/sampling';
import { mulberry32, randomSeed } from '$lib/core/prng';
import { displayToken, wordIndexOf } from '$lib/core/tokenDisplay';
import { loadBlockedWords, loadConfig, reportLoad, type AppConfig } from './api';
import { fromLive, fromPreset, fromRule, type HeadSel, type Scene } from './scene';

export interface Candidate {
	id: number; // 규칙 기반이면 후보 순번
	text: string; // 표시용
	prob: number;
	score: number | null;
	rank: number;
	blocked: boolean;
}
export interface HistoryRow {
	step: number;
	text: string;
	prob: number;
	rank: number; // 1부터
	mode: RunMode;
	note?: string;
}
export type ColumnId = 'tokenize' | 'embedding' | 'attention' | 'probability' | 'select';

export const DEFAULT_TEMPERATURE = 0.8;
export const DEFAULT_SEED = 2026;

export class Engine {
	// ---- 준비 상태 ----
	ready = $state(false);
	config = $state<AppConfig | null>(null);
	device = $state<DeviceReport | null>(null);
	progress = $state<Progress | null>(null);
	modelReady = $state(false);
	modelError = $state<string | null>(null);
	blockedSource = $state<'server' | 'builtin'>('builtin');
	presets = $state<PresetIndexItem[]>([]);

	// ---- 입력 ----
	text = $state('');
	ids = $state<number[]>([]);
	tokens = $state<string[]>([]);
	presetPrompt = $state<string | null>(null); // 지금 보고 있는 교재 예문(사전 계산)

	// ---- 설정 ----
	temperature = $state(DEFAULT_TEMPERATURE);
	selection = $state<SelectionMode>('sample');
	advanced = $state(false);
	seedFixed = $state(false);
	seed = $state(DEFAULT_SEED);
	topK = $state(0); // 심화 보기에서만
	teacherMode = $state<TeacherMode>('AUTO');

	// ---- 화면 ----
	mode = $state<RunMode>('preset');
	scene = $state.raw<Scene | null>(null);
	busy = $state(false);
	expanded = $state<ColumnId | null>(null);
	highlight = $state<ColumnId | null>(null); // 교과서 패널이 강조하는 열
	layer = $state(11);
	head = $state<HeadSel>('avg');
	attnUnit = $state<'token' | 'word'>('token');
	focusToken = $state<number | null>(null);
	history = $state<HistoryRow[]>([]);
	lastPick = $state<{ text: string; prob: number; rank: number } | null>(null);
	notice = $state<string | null>(null); // 화면 안내(사전 계산 범위 끝 등)
	toasts = $state<{ id: number; text: string }[]>([]);
	animate = $state(true);
	flowTick = $state(0); // 흐름 애니메이션 트리거

	// ---- 내부 ----
	tok: KoTokenizer | null = null;
	private blocklist: Blocklist | null = null;
	readonly store = new PresetStore(u('/data'));
	private rule: RuleModel | null = null;
	private client: InferenceClient | null = null;
	private mm: ModelManager | null = null;
	private modes = new ModeController();
	private step = 0;
	private reqSeq = 0;
	private toastSeq = 0;

	// ---------- 파생 값 ----------

	/** 토큰별 어절 번호 */
	get wordIndex(): number[] {
		return wordIndexOf(this.tokens);
	}
	get words(): string[] {
		const out: string[] = [];
		this.tokens.forEach((t, i) => {
			const w = this.wordIndex[i];
			out[w] = (out[w] ?? '') + t;
		});
		return out.map((w) => (w ?? '').replaceAll('▁', '').trim() || '␣');
	}
	get display(): string[] {
		return this.tokens.map(displayToken);
	}
	/** 화면에 보이는 장면의 토큰 ID(입력 ids 와 잠깐 다를 수 있음) */
	get shownIds(): number[] {
		return this.scene?.ids ?? this.ids;
	}
	get remaining(): number {
		return MAX_TOKENS - this.ids.length;
	}

	/** 지금 장면·온도·금칙어로 계산한 다음 토큰 확률(전체). 사전 계산 노드는 상위 200개 기준 근사 */
	get probs(): { exact: boolean; ids: number[] | null; p: Float64Array } | null {
		const s = this.scene;
		if (!s?.scores) return null;
		const p = softmaxWithTemperature(s.scores.values, this.temperature);
		return { exact: s.scores.exact, ids: s.scores.ids ? Array.from(s.scores.ids) : null, p };
	}

	private isBlockedFn(): (id: number) => boolean {
		if (!this.blocklist || !this.tok) return () => false;
		return this.blocklist.forContext(this.tok.decode(this.ids));
	}

	/** 화면에 보이는 상위 후보(기본 10개). 금칙 토큰은 자리를 유지하고 blocked=true */
	candidates(k = 10): Candidate[] {
		const s = this.scene;
		if (!s) return [];
		if (s.rule) {
			return s.rule.candidates.slice(0, k).map((c, i) => ({
				id: i, text: c.word, prob: c.prob, score: c.count, rank: i, blocked: false
			}));
		}
		const pr = this.probs;
		if (!pr || !this.tok) return [];
		const blocked = this.isBlockedFn();
		const tops = topK(pr.p, k);
		return tops.map((c) => {
			const id = pr.ids ? pr.ids[c.id] : c.id;
			return {
				id,
				text: displayToken(this.tok!.idsToTokens([id])[0] ?? ''),
				prob: c.prob,
				score: s.scores!.values[c.id],
				rank: c.rank,
				blocked: blocked(id)
			};
		});
	}

	/** 어텐션 행렬(지금 층·헤드). 없으면 null */
	attentionMatrix(layer = this.layer, head: HeadSel = this.head): Float32Array | null {
		return this.scene?.attention?.(layer, head) ?? null;
	}

	// ---------- 초기화 ----------

	// ---------- 실험실에서 쓰는 공개 도우미 ----------

	/** 규칙 기반 모델(빈도표) — 처음 쓸 때 받는다 */
	async getRule(): Promise<RuleModel> {
		this.rule ??= await RuleModel.load(u('/data/ngram.json'));
		return this.rule;
	}

	/** 실시간 모델로 계산(모델이 준비됐을 때만). 실험실 B 의 자유 입력 유사도 등 */
	async runLive(ids: number[]) {
		if (!this.client || !this.modelReady) return null;
		return this.client.run(ids);
	}

	private initPromise: Promise<void> | null = null;
	/** 여러 화면(메인·실험실)이 같은 엔진을 쓰므로 한 번만 초기화 */
	ensureInit(opts: { classCode?: string | null; autoLoadModel?: boolean } = {}): Promise<void> {
		this.initPromise ??= this.init(opts);
		return this.initPromise;
	}

	async init(opts: { classCode?: string | null; autoLoadModel?: boolean } = {}) {
		const t0 = performance.now();
		const [config, device, blocked] = await Promise.all([loadConfig(opts.classCode), checkDevice(), loadBlockedWords()]);
		this.config = config;
		this.device = device;
		this.teacherMode = config.defaultRunMode;
		if (config.fixedSeed != null) {
			this.seedFixed = true;
			this.seed = config.fixedSeed;
		}
		const base = config.manifestPath.replace(/\/manifest\.json$/, '');
		this.tok = await KoTokenizer.load(`${base}/tokenizer`); // 토크나이저는 항상 로드
		this.blocklist = new Blocklist(this.tok.vocabTokens(), blocked.words);
		this.blockedSource = blocked.source;
		try {
			this.presets = await this.store.list();
		} catch {
			this.presets = [];
		}
		this.modes.onChange((c) => this.onModeChange(c));
		this.modes.update({ teacher: this.teacherMode, modelReady: false, inPreset: true });
		this.mode = this.modes.mode;

		const first = this.presets.find((p) => p.id === 'gen-1') ?? this.presets[0];
		if (first) await this.choosePreset(first.id);
		else await this.setText('나는 학교에');
		this.ready = true;

		if ((opts.autoLoadModel ?? true) && this.teacherMode === 'AUTO') {
			if (device.canRunModel) void this.loadModel(base, t0);
			else reportLoad('SKIPPED', device.tier, 0);
		}
	}

	async loadModel(base?: string, t0 = performance.now()) {
		if (this.modelReady) return;
		const dev = this.device!;
		base ??= (this.config?.manifestPath ?? '').replace(/\/manifest\.json$/, '');
		this.mm ??= new ModelManager(base);
		this.mm.onProgress((p) => (this.progress = { ...p }));
		this.modelError = null;
		try {
			const buf = await this.mm.load();
			this.client?.terminate();
			this.client = new InferenceClient();
			await this.client.init(buf, { wasmPaths: this.config?.ortWasmPath, fold: dev.runtime.fold, threads: dev.runtime.threads });
			this.modelReady = true;
			reportLoad('OK', dev.tier, performance.now() - t0);
			this.modes.update({ modelReady: true });
			await this.refresh();
		} catch (e) {
			const msg = String((e as Error)?.message ?? e);
			if (msg === 'paused') return;
			this.modelError = msg;
			reportLoad('FAIL', dev.tier, performance.now() - t0);
		}
	}

	pauseModel() {
		this.mm?.pause();
	}

	private onModeChange(c: ModeChange) {
		this.mode = c.to;
		if (c.from !== null) this.toast(c.message);
	}

	toast(text: string) {
		const id = ++this.toastSeq;
		this.toasts = [...this.toasts, { id, text }];
		setTimeout(() => (this.toasts = this.toasts.filter((t) => t.id !== id)), 5000);
	}

	// ---------- 입력 ----------

	/** 자유 입력 문장(토큰화 → 장면) */
	async setText(text: string) {
		if (!this.tok) return;
		const t = this.tok.tokenize(text);
		this.text = text;
		this.presetPrompt = null;
		this.history = [];
		this.lastPick = null;
		this.step = 0;
		this.setIds(t.ids, t.truncated ? `최대 ${MAX_TOKENS}토큰까지만 써요.` : null);
		await this.refresh();
	}

	async choosePreset(id: string) {
		const item = this.presets.find((p) => p.id === id);
		if (!item) return;
		await this.setText(item.prompt);
		this.presetPrompt = item.prompt;
	}

	/** 입력 토큰 ID 를 바꾼다. 화면의 토큰(tokens)은 장면이 계산된 뒤 함께 바뀐다(열마다 길이가 어긋나지 않게) */
	private setIds(ids: number[], notice: string | null = null) {
		this.ids = ids;
		this.notice = notice;
		if (this.focusToken !== null && this.focusToken >= ids.length) this.focusToken = null;
	}

	setTeacherMode(m: TeacherMode) {
		this.teacherMode = m;
		this.modes.update({ teacher: m });
		void this.refresh();
	}

	/** 학급 설정 적용(학생이 입장했을 때·교사 설정이 바뀌었을 때): 실행 모드·시드 고정·공개할 절 */
	applyClass(c: { runMode: string; fixedSeed: number | null; visibleSections: number[] }) {
		const m = (['AUTO', 'PRESET', 'RULE'].includes(c.runMode) ? c.runMode : 'AUTO') as TeacherMode;
		if (c.fixedSeed != null) {
			this.seedFixed = true;
			this.seed = c.fixedSeed;
		}
		if (this.config) this.config = { ...this.config, visibleSections: c.visibleSections, defaultRunMode: m, fixedSeed: c.fixedSeed };
		if (m !== this.teacherMode) {
			this.setTeacherMode(m);
			if (m === 'AUTO' && !this.modelReady && this.device?.canRunModel) void this.loadModel();
		}
	}

	// ---------- 수업 진행 모드(큰 글씨, 시드 고정, 애니메이션 느리게) ----------
	present = $state(false);
	setPresent(on: boolean) {
		this.present = on;
		if (on) this.seedFixed = true;
		try {
			document.documentElement.classList.toggle('present-mode', on);
		} catch {
			/* SSR 없음 */
		}
	}
	/** 애니메이션 속도 배율(수업 진행 모드는 느리게) */
	get animScale(): number {
		return this.present ? 2.2 : 1;
	}

	/** 지금 입력으로 모드를 정하고 장면을 다시 계산 */
	async refresh() {
		if (!this.tok) return;
		const seq = ++this.reqSeq;
		const ids = [...this.ids];
		// 계산이 끝날 때까지 생성 버튼을 막는다(사전 계산 파일을 받는 동안 이전 장면으로 생성하는 경쟁 상태 방지)
		this.busy = true;
		let scene: Scene;
		let mode: RunMode;
		try {
			const preset = await this.store.resolveIds(ids, (t) => this.promptIds(t)).catch(() => null);
			this.modes.update({ inPreset: !!preset });
			mode = this.modes.mode;
			if (mode === 'live' && this.client) {
				const o = await this.client.run(ids);
				scene = fromLive(o, ids, this.recommendedFor(ids));
			} else if (mode === 'preset' && preset) {
				scene = fromPreset(preset);
			} else {
				await this.getRule();
				scene = fromRule(ids, this.rule!.predict(this.tok.decode(ids)));
			}
		} finally {
			if (seq === this.reqSeq) this.busy = false;
		}
		if (seq !== this.reqSeq) return; // 더 새로운 요청이 있음
		this.tokens = this.tok.idsToTokens(scene.ids);
		this.scene = scene;
		this.mode = mode;
		if (mode === 'preset' && scene.presetChildren?.length === 0)
			this.notice = '미리 계산된 범위를 다 봤어요. 모델을 받으면 계속할 수 있어요.';
		this.flowTick++;
	}

	private promptIdCache = new Map<string, number[]>();
	private promptIds(text: string): number[] {
		let v = this.promptIdCache.get(text);
		if (!v) this.promptIdCache.set(text, (v = this.tok!.encodeIds(text)));
		return v;
	}

	/** 추천 헤드: 교재 셀프어텐션 예문에서 찾은 헤드(실시간 자유 입력에도 같은 헤드를 제안) */
	private recommendedFor(ids: number[]): { layer: number; head: number }[] {
		const exact = this.presets.find((p) => p.recommendedHeads.length && this.promptIds(p.prompt).every((x, i) => ids[i] === x));
		if (exact) return exact.recommendedHeads;
		const all = this.presets.flatMap((p) => p.recommendedHeads);
		const seen = new Set<string>();
		return all.filter((h) => !seen.has(`${h.layer},${h.head}`) && seen.add(`${h.layer},${h.head}`)).slice(0, 3);
	}

	// ---------- 생성(자기회귀) ----------

	private rng() {
		return this.seedFixed ? mulberry32(this.seed + this.step * 7919) : mulberry32(randomSeed());
	}

	/** [다음 토큰 생성] */
	async generate() {
		const s = this.scene;
		if (!s || this.busy || !this.tok) return;
		// 화면의 장면이 지금 입력과 같을 때만 생성(다르면 계산 중)
		if (s.ids.length !== this.ids.length || s.ids.some((x, i) => x !== this.ids[i])) return;
		if (this.ids.length >= MAX_TOKENS) {
			this.notice = `최대 ${MAX_TOKENS}토큰까지 만들 수 있어요.`;
			return;
		}
		const rng = this.rng();
		this.step++;
		if (s.mode === 'rule' && s.rule) {
			const cands = s.rule.candidates;
			if (!cands.length) return;
			const p = Float64Array.from(cands.map((c) => c.prob));
			const pick = selectToken(p, this.selection, rng);
			const word = cands[pick.id].word;
			this.pushHistory(word, pick.prob, pick.rank, 'rule', '빈도 기반(LLM 아님)');
			const text = this.tok.decode(this.ids) + ' ' + word;
			const t = this.tok.tokenize(text);
			this.setIds(t.ids);
			this.text = text;
			await this.refresh();
			return;
		}
		const pr = this.probs!;
		const blocked = this.isBlockedFn();
		let id: number, prob: number, rank: number, note: string | undefined;
		if (s.mode === 'preset') {
			const kids = s.presetChildren ?? [];
			if (!kids.length) {
				this.notice = '미리 계산된 범위를 다 봤어요. 모델을 받으면 계속할 수 있어요.';
				return;
			}
			// 사전 계산: 미리 계산한 상위 후보(최대 5개) 안에서 고른다
			const kp = kids.map((k) => {
				const j = pr.ids ? pr.ids.indexOf(k.tokenId) : k.tokenId;
				return j >= 0 ? pr.p[j] : 0;
			});
			const pick = selectToken(Float64Array.from(kp), this.selection, rng);
			id = kids[pick.id].tokenId;
			const j = pr.ids ? pr.ids.indexOf(id) : id;
			prob = pr.p[j];
			rank = topK(pr.p, 200).findIndex((c) => c.id === j);
			note = `미리 계산한 상위 ${kids.length}개 후보 안에서 골랐어요`;
		} else {
			const pick = selectToken(pr.p, this.selection, rng, blocked, this.advanced ? this.topK : 0);
			id = pick.id;
			prob = pick.prob;
			rank = pick.rank;
		}
		this.lastPick = { text: displayToken(this.tok.idsToTokens([id])[0]), prob, rank };
		this.pushHistory(this.lastPick.text, prob, rank, s.mode, note);
		this.setIds([...this.ids, id]);
		this.text = this.tok.decode(this.ids);
		await this.refresh();
	}

	private pushHistory(text: string, prob: number, rank: number, mode: RunMode, note?: string) {
		this.history = [...this.history, { step: this.history.length + 1, text, prob, rank: rank + 1, mode, note }];
	}

	/** 교재 표(실험실 E)처럼 확률 목록에 온도 적용 */
	static tempTable(probs: number[], T: number) {
		return applyTemperatureToProbs(probs, T);
	}

	/** 심화 보기: 0번 층 점수 행렬이 이어서 계산 때문에 일부 비어 있으면 처음부터 다시 계산 */
	async ensureFullL0() {
		const s = this.scene;
		if (!s || s.mode !== 'live' || !this.client || s.l0?.complete) return;
		const o = await this.client.run(this.ids, true);
		this.scene = fromLive(o, this.ids, s.recommendedHeads);
	}

	/** 실험실용: 주어진 문맥(토큰 ID)에서 금칙 후보인지 판정하는 함수 */
	blockedFor(contextIds: number[]): (id: number) => boolean {
		if (!this.blocklist || !this.tok) return () => false;
		return this.blocklist.forContext(this.tok.decode(contextIds));
	}

	/** 테스트·교사용: 금칙어 목록 바꾸기 */
	setBlockedWords(words: string[]) {
		if (this.tok) this.blocklist = new Blocklist(this.tok.vocabTokens(), words);
		this.scene = this.scene ? { ...this.scene } : null;
	}
}
