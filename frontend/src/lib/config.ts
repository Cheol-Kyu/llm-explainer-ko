/** 런타임 설정. Phase 4 부터 /api/config 가 값을 덮어쓴다(서버가 없으면 이 기본값). */
export const DEFAULT_MODEL_VERSION = '1.1.0';
export const ORT_WASM_PATH = '/ort/';

export function modelBaseUrl(version = DEFAULT_MODEL_VERSION): string {
	return `/models/${version}`;
}
