/** 앱 전체가 함께 쓰는 엔진(메인 화면·교과서 패널·실험실). 모델은 한 번만 받는다. */
import { Engine } from './engine.svelte';
export const app = new Engine();
