// 벤치마크 전용 정적 서버 (자체 오리진, COOP/COEP 로 crossOriginIsolated)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const roots = { '/ort/': path.join(here, 'node_modules/onnxruntime-web/dist/'),
                '/models/': path.join(here, '../.cache/build/'), '/': here + '/' };
const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm',
                '.html': 'text/html', '.onnx': 'application/octet-stream' };
export function start(port = 8765) {
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const pre = Object.keys(roots).find((p) => url.startsWith(p));
    const file = path.join(roots[pre], url.slice(pre.length));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
      'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => srv.listen(port, () => r(srv)));
}
