// 브라우저 전용 앱(WASM, Cache API, Web Worker): SSR 끔.
// prerender: 경로마다 빈 셸 HTML 을 만들어 정적 호스팅(GitHub Pages)에서도 /lab/a 같은 주소로 바로 열 수 있게 한다.
export const ssr = false;
export const prerender = true;
export const trailingSlash = 'always';
