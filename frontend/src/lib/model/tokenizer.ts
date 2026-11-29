/**
 * KoGPT2 토크나이저 — transformers.js 의 토크나이저 기능만 쓴다.
 * 로컬 tokenizer.json / tokenizer_config.json 객체로 직접 만들며, 원격 허브 접근은 끈다.
 */
import { env, PreTrainedTokenizer } from '@huggingface/transformers';
import { displayToken, wordIndexOf } from '$lib/core/tokenDisplay';

env.allowRemoteModels = false;
env.allowLocalModels = false;
env.useBrowserCache = false;

export const MAX_TOKENS = 48;

export interface Tokenized {
	ids: number[];
	tokens: string[]; // '▁' 포함 원형
	display: string[]; // '␣' 로 바꾼 표시용
	wordIndex: number[]; // 토큰별 어절 번호
	truncated: boolean;
}

export class KoTokenizer {
	private tok: PreTrainedTokenizer;
	readonly vocabSize: number;

	constructor(tokenizerJson: object, tokenizerConfig: object) {
		this.tok = new PreTrainedTokenizer(tokenizerJson, tokenizerConfig);
		this.vocabSize = this.vocabTokens().length;
	}

	static async load(baseUrl: string): Promise<KoTokenizer> {
		const [j, c] = await Promise.all([
			fetch(`${baseUrl}/tokenizer.json`).then((r) => r.json()),
			fetch(`${baseUrl}/tokenizer_config.json`).then((r) => r.json())
		]);
		return new KoTokenizer(j, c);
	}

	encodeIds(text: string): number[] {
		return this.tok.encode(text, { add_special_tokens: false });
	}

	tokenize(text: string, max = MAX_TOKENS): Tokenized {
		const all = this.encodeIds(text);
		const ids = all.slice(0, max);
		const tokens = this.idsToTokens(ids);
		return {
			ids,
			tokens,
			display: tokens.map(displayToken),
			wordIndex: wordIndexOf(tokens),
			truncated: all.length > max
		};
	}

	idsToTokens(ids: number[]): string[] {
		return this.tok.model.convert_ids_to_tokens(ids) as string[];
	}

	decode(ids: number[]): string {
		return this.tok.decode(ids, { skip_special_tokens: false, clean_up_tokenization_spaces: false });
	}

	/** 토큰 ID 순서의 토큰 문자열 목록(금칙어 사전 계산용) */
	vocabTokens(): string[] {
		const v = (this.tok.model as unknown as { vocab: string[] }).vocab;
		return Array.isArray(v) ? v : Array.from(v as Iterable<string>);
	}
}
