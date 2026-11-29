import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ORT_DIR = path.join(here, 'node_modules/onnxruntime-web/dist');
const ARTIFACTS = path.resolve(here, '../artifacts');

// 개발·미리보기 서버에서 운영(Spring)과 같은 경로로 모델·WASM 을 자체 오리진에서 제공한다.
//   /models/** → ../artifacts/model/**,  /ort/** → onnxruntime-web/dist (wasm, mjs)
//   운영에서는 Spring Boot 가 같은 경로를 제공한다(Phase 4).
const isolationHeaders = {
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Embedder-Policy': 'require-corp'
};
function selfHostedAssets(): Plugin {
	const types: Record<string, string> = {
		'.wasm': 'application/wasm', '.mjs': 'text/javascript', '.json': 'application/json'
	};
	const mount = (server: { middlewares: { use: (fn: any) => void } }) => {
		server.middlewares.use((req: any, res: any, next: any) => {
			const url = decodeURIComponent((req.url || '').split('?')[0]);
			let file: string | null = null;
			if (url.startsWith('/models/')) file = path.join(ARTIFACTS, 'model', url.slice(8));
			else if (url.startsWith('/ort/')) file = path.join(ORT_DIR, url.replace(/^\/ort\/[^/]+\//, ''));
			else if (url.startsWith('/data/')) file = path.join(ARTIFACTS, 'data', url.slice(6));
			if (!file) return next();
			if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
				res.statusCode = 404;
				return res.end();
			}
			res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
			res.setHeader('Content-Length', fs.statSync(file).size);
			for (const [k, v] of Object.entries(isolationHeaders)) res.setHeader(k, v);
			res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
			fs.createReadStream(file).pipe(res);
		});
	};
	return { name: 'self-hosted-assets', configureServer: mount, configurePreviewServer: mount };
}

// transformers.js 의 Node 전용 허브 인증 코드(토큰 환경 변수 읽기)를 번들에서 제거한다.
// 브라우저에서는 실행되지 않는 경로지만, No LLM API 정책상 API 키 설정 흔적을 배포물에 남기지 않는다.
function stripHubAuth(): Plugin {
	const re = /process\.env\?\.HF_TOKEN\s*\?\?\s*process\.env\?\.HF_ACCESS_TOKEN/g; // llm-policy-allow: 토큰 읽기 코드를 제거하는 규칙
	return {
		name: 'strip-hub-auth',
		enforce: 'pre',
		transform(code, id) {
			if (!id.includes('@huggingface/transformers')) return null;
			if (!re.test(code)) return null;
			return { code: code.replace(re, 'undefined'), map: null };
		}
	};
}

export default defineConfig({
	plugins: [stripHubAuth(), tailwindcss(), sveltekit(), selfHostedAssets()],
	resolve: {
		// transformers.js(토크나이저만 사용)가 끌어오는 ORT 를 우리가 쓰는 1.20.1 한 벌로 통일
		alias: [
			{ find: /^onnxruntime-web$/, replacement: path.join(ORT_DIR, 'ort.wasm.min.mjs') },
			{ find: /^onnxruntime-common$/, replacement: path.join(ORT_DIR, 'ort.wasm.min.mjs') }
		]
	},
	server: { headers: isolationHeaders, fs: { allow: ['..'] } },
	preview: { headers: isolationHeaders },
	worker: { format: 'es' },
	optimizeDeps: { exclude: ['onnxruntime-web'] },
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		testTimeout: 120000
	}
});
