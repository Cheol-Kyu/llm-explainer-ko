/** 런타임 설정. Phase 4 부터 /api/config 가 값을 덮어쓴다(서버가 없으면 이 기본값). */
import { u } from '$lib/paths';
export const DEFAULT_MODEL_VERSION = '1.1.0';
// onnxruntime-web 버전이 경로에 들어간다(서버가 1년 immutable 캐시). package.json 의 버전과 맞춘다.
export const ORT_VERSION = '1.20.1';
export const ORT_WASM_PATH = u(`/ort/${ORT_VERSION}/`);

export function modelBaseUrl(version = DEFAULT_MODEL_VERSION): string {
	return u(`/models/${version}`);
}
