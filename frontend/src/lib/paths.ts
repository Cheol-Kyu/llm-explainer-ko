/**
 * 배포 경로(base) 붙이기. Spring 서버는 base = '' (루트), GitHub Pages 는 '/<저장소 이름>'.
 * 빌드할 때 BASE_PATH 환경 변수로 정한다(svelte.config.js).
 */
import { base } from '$app/paths';
export const u = (p: string): string => base + p;
export { base };
