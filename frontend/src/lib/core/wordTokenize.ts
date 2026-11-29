/**
 * 단어 수준 토큰화 — Keras `tf.keras.preprocessing.text.text_to_word_sequence` 기본값과 같은 규칙.
 *   1) 소문자화  2) 필터 문자를 공백으로 바꿈  3) 공백으로 나누고 빈 문자열 제거
 * 교재 144~145쪽 코드 결과와 같아야 한다.
 */
export const KERAS_FILTERS = '!"#$%&()*+,-./:;<=>?@[\\]^_`{|}~\t\n';

export function textToWordSequence(
	text: string,
	filters: string = KERAS_FILTERS,
	lower = true,
	split = ' '
): string[] {
	let s = lower ? text.toLowerCase() : text;
	for (const ch of filters) s = s.split(ch).join(split);
	return s.split(split).filter((w) => w.length > 0);
}
