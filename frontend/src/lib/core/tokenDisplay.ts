/**
 * 토큰 표시용 도우미.
 * - KoGPT2 토큰의 공백 표시 '▁' → 눈에 보이는 공백 기호 '␣'
 * - 각 토큰이 원문의 몇 번째 어절(공백 기준)에 속하는지 계산. 공백만 있는 토큰('▁')은 다음 어절에 붙인다.
 */
export const VISIBLE_SPACE = '␣';
export const SPACE_MARK = '▁';

export function displayToken(token: string): string {
	return token
		.split(SPACE_MARK).join(VISIBLE_SPACE)
		.replace(/\n/g, '⏎')
		.replace(/\t/g, '⇥');
}

export function wordIndexOf(tokens: string[]): number[] {
	const res: number[] = [];
	let idx = -1;
	let pendingNewWord = false; // 직전 토큰이 '▁' 단독이었음
	tokens.forEach((t, i) => {
		const startsWord = t.startsWith(SPACE_MARK) || i === 0;
		if (t === SPACE_MARK) {
			res.push(idx + 1);
			pendingNewWord = true;
			return;
		}
		if (pendingNewWord) {
			idx += 1;
			pendingNewWord = false;
		} else if (startsWord) {
			idx += 1;
		}
		res.push(Math.max(idx, 0));
	});
	return res;
}
