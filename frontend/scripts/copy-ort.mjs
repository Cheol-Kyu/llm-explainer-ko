// 빌드 후 onnxruntime-web 의 WASM 파일을 build/ort/<버전>/ 에 복사한다(자체 호스팅, CDN 금지).
import fs from 'node:fs';
import path from 'node:path';
const pkgDir = path.join('node_modules', 'onnxruntime-web');
const ver = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).version;
const src = path.join(pkgDir, 'dist');
const dst = path.join('build', 'ort', ver);
fs.mkdirSync(dst, { recursive: true });
// WebGPU(jsep) 판은 쓰지 않으므로 복사하지 않는다(약 21MB 절약)
const files = fs.readdirSync(src).filter((f) => /^ort-wasm-simd-threaded\.(wasm|mjs)$/.test(f));
for (const f of files) fs.copyFileSync(path.join(src, f), path.join(dst, f));
console.log(`onnxruntime-web ${ver}: ${files.length} files → ${dst}`);
