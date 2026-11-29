/**
 * 실행 모드 자동 전환 (PROMPT.md 5-2, CLAUDE.md 불변 규칙 2)
 *   live   실시간 모드: 브라우저 KoGPT2 계산
 *   preset 사전 계산 모드: 미리 계산된 결과
 *   rule   규칙 기반 모드: 빈도 통계, LLM 아님
 */
export type RunMode = 'live' | 'preset' | 'rule';
export type TeacherMode = 'AUTO' | 'PRESET' | 'RULE';

export const MODE_LABEL: Record<RunMode, string> = {
	live: '실시간 모드',
	preset: '사전 계산 모드',
	rule: '규칙 기반 모드'
};
export const MODE_DESC: Record<RunMode, string> = {
	live: '이 컴퓨터의 브라우저가 KoGPT2를 직접 계산한 결과예요.',
	preset: '같은 모델로 미리 계산해 둔 결과예요.',
	rule: '말뭉치에서 센 어절 빈도로 예측해요. 대규모 언어 모델(LLM)이 아니에요.'
};

export interface ModeInputs {
	teacher: TeacherMode;
	modelReady: boolean;
	/** 현재 입력이 사전 계산 예문(또는 그 생성 트리 안)인가 */
	inPreset: boolean;
}

export function decideMode({ teacher, modelReady, inPreset }: ModeInputs): RunMode {
	if (teacher === 'RULE') return 'rule';
	if (teacher === 'PRESET') return inPreset ? 'preset' : 'rule';
	if (modelReady) return 'live';
	return inPreset ? 'preset' : 'rule';
}

/** 모드별로 보여 줄 수 있는 것(불가능한 것은 흉내 내지 않고 안내) */
export function capabilities(mode: RunMode) {
	return {
		tokenize: true, // 토크나이저는 항상 로드
		embeddingValues: mode !== 'rule',
		attention: mode !== 'rule',
		modelProbabilities: mode !== 'rule',
		freeInput: mode === 'live',
		ngramPrediction: mode === 'rule'
	};
}

export const UNAVAILABLE_IN_RULE = '실시간 모드에서만 볼 수 있어요. 미리 계산된 교재 예문으로 볼 수도 있어요.';

export interface ModeChange {
	from: RunMode | null;
	to: RunMode;
	message: string;
}

export class ModeController {
	private current: RunMode | null = null;
	private inputs: ModeInputs = { teacher: 'AUTO', modelReady: false, inPreset: true };
	private listeners = new Set<(c: ModeChange) => void>();

	get mode(): RunMode {
		return this.current ?? decideMode(this.inputs);
	}

	onChange(fn: (c: ModeChange) => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	update(patch: Partial<ModeInputs>): RunMode {
		this.inputs = { ...this.inputs, ...patch };
		const next = decideMode(this.inputs);
		if (next !== this.current) {
			const change: ModeChange = { from: this.current, to: next, message: `${MODE_LABEL[next]}로 바뀌었어요. ${MODE_DESC[next]}` };
			this.current = next;
			this.listeners.forEach((f) => f(change));
		}
		return next;
	}
}
