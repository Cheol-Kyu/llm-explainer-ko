/**
 * 교과서 패널 페이지(교재 절 하나 = 한 페이지). transformer-explainer 의 textbookPages {id, on, out} 패턴을 따라 새로 작성.
 * on: 페이지를 펼칠 때 메인 화면의 해당 열을 펼치고 강조, out: 해제
 */
import type { Component } from 'svelte';
import type { Engine } from '$lib/app/engine.svelte';
import P1 from './P1Nlp.svelte';
import P2 from './P2Tokenize.svelte';
import P3 from './P3Embedding.svelte';
import P4 from './P4Attention.svelte';
import P5 from './P5Generation.svelte';

export interface TextbookPage {
	id: string;
	section: number;
	pages: string;
	title: string;
	component: Component<{ e: Engine }>;
	on: (e: Engine) => void | Promise<void>;
	out: (e: Engine) => void;
}

const clear = (e: Engine) => {
	e.highlight = null;
};

export const textbookPages: TextbookPage[] = [
	{ id: 'nlp', section: 1, pages: '140~143', title: '대규모 언어 모델 이해하기', component: P1, on: (e) => { e.highlight = 'tokenize'; }, out: clear },
	{ id: 'tokenize', section: 2, pages: '144~147', title: '토큰화 전처리', component: P2,
		on: async (e) => { if (e.presetPrompt === null || !e.presetPrompt.startsWith('여름')) await e.choosePreset('tok-1'); e.expanded = 'tokenize'; e.highlight = 'tokenize'; }, out: clear },
	{ id: 'embedding', section: 3, pages: '147~148', title: '임베딩', component: P3,
		on: (e) => { e.expanded = 'embedding'; e.highlight = 'embedding'; }, out: clear },
	{ id: 'attention', section: 4, pages: '149', title: '셀프어텐션', component: P4,
		on: async (e) => {
			if (!e.presetPrompt?.startsWith('용호는')) await e.choosePreset('attn-1');
			const r = e.scene?.recommendedHeads[0];
			if (r) { e.layer = r.layer; e.head = r.head; }
			e.attnUnit = 'word';
			e.expanded = 'attention';
			e.highlight = 'attention';
		}, out: clear },
	{ id: 'generation', section: 5, pages: '150~151', title: '다음 토큰을 예측하는 확률적 생성 모델', component: P5,
		on: async (e) => { if (e.presetPrompt !== '달면 삼키고 쓰면') await e.choosePreset('gen-1'); e.expanded = 'probability'; e.highlight = 'probability'; }, out: clear }
];
