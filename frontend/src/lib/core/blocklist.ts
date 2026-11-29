/**
 * 금칙어 필터 (LLM 기반 필터 아님, 문자열 규칙).
 *
 * 1) 정적 차단: 토큰 문자열 자체에 금칙어가 들어 있는 토큰(예: '▁씨발놈')은 항상 차단한다.
 * 2) 문맥 차단: 금칙어가 여러 토큰으로 쪼개지는 경우(예: '씨' + '발'), 지금까지의 문장 끝이
 *    금칙어 앞부분과 같고 다음 토큰이 나머지로 시작하면 그 토큰을 차단한다(접두어 추적).
 *
 * 차단된 후보는 확률 표에서 자리를 유지한 채 ■■로 가리고(Q4 가), 샘플링에서는 뺀다.
 */
export const SPACE_MARK = '▁';

function norm(s: string): string {
	return s.normalize('NFC').toLowerCase();
}

export class Blocklist {
	readonly words: string[];
	private texts: string[];
	private staticBlocked: Set<number>;

	/** @param vocabTokens 토큰 ID 순서의 토큰 문자열(▁ 포함) */
	constructor(vocabTokens: string[], words: string[]) {
		this.words = [...new Set(words.map((w) => norm(w.trim()).replace(/\s+/g, '')).filter(Boolean))];
		this.texts = vocabTokens.map((t) => norm((t ?? '').split(SPACE_MARK).join(' ')));
		this.staticBlocked = new Set();
		if (this.words.length === 0) return;
		this.texts.forEach((t, id) => {
			const compact = t.replace(/\s+/g, '');
			if (this.words.some((w) => compact.includes(w))) this.staticBlocked.add(id);
		});
	}

	get staticCount(): number {
		return this.staticBlocked.size;
	}

	isStaticBlocked(id: number): boolean {
		return this.staticBlocked.has(id);
	}

	/**
	 * 문맥(지금까지의 문장 끝부분)을 반영한 차단 판정 함수를 만든다.
	 * @param contextText 지금까지의 문장(디코딩한 문자열)
	 */
	forContext(contextText: string): (id: number) => boolean {
		const dynamic = new Set<number>();
		const tail = norm(contextText).slice(-24);
		const remainders: string[] = [];
		for (const w of this.words) {
			for (let k = 1; k < w.length; k++) {
				if (tail.endsWith(w.slice(0, k))) remainders.push(w.slice(k));
			}
		}
		if (remainders.length) {
			this.texts.forEach((t, id) => {
				if (remainders.some((r) => t.startsWith(r))) dynamic.add(id);
			});
		}
		return (id: number) => this.staticBlocked.has(id) || dynamic.has(id);
	}
}
