// 사용: node run.mjs  → ../../artifacts/quant/wasm_bench.json
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { start } from './server.mjs';
const C = { FP32: 'kogpt2-explainer.fp32.onnx', A: 'kogpt2-explainer.int8.onnx', A2: 'kogpt2-explainer.int8pc.onnx',
  B: 'kogpt2-explainer.q4.onnx', C: 'kogpt2-explainer.fp16.onnx', D: 'kogpt2-explainer.w8.onnx', E: 'kogpt2-explainer.q8.onnx', E1: 'kogpt2-explainer.q8f.onnx', E2: 'kogpt2-explainer.q8l.onnx', F: 'kogpt2-explainer.mix.onnx' };
const throttle = Number(process.env.THROTTLE || 1);
const threads = Number(process.env.THREADS || 1);
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(C);
const srv = await start();
const outPath = new URL('../../artifacts/quant/wasm_bench.json', import.meta.url);
const all = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath)) : {};
function rssMB() { // 실행 중인 Chromium 프로세스 RSS 합 (한 번에 브라우저 1개만 띄움)
  const ps = execSync('ps -eo rss,args').toString().trim().split('\n').slice(1);
  return Math.round(ps.filter((l) => /chrom|headless_shell/.test(l)).reduce((a, l) => a + Number(l.trim().split(/\s+/)[0]), 0) / 1024);
}
function renderer() { // 가장 큰 렌더러 프로세스 RSS (= 탭 메모리 근사)
  const ps = execSync('ps -eo rss,args').toString().trim().split('\n').slice(1);
  return Math.round(Math.max(...ps.filter((l) => /--type=renderer/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]))) / 1024);
}
for (const k of keys) {
  const browser = await chromium.launch();
    const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.goto('http://localhost:8765/bench.html?about=blank');
  const base = rssMB();
  await page.goto(`http://localhost:8765/bench.html?model=${C[k]}&threads=${threads}&fold=${process.env.FOLD || 0}`);
  await page.waitForFunction(() => window.__result, null, { timeout: 600000 });
  const r = await page.evaluate(() => window.__result);
  r.rss_mb = rssMB(); r.tab_mb = renderer(); r.rss_base_mb = base; r.throttle = throttle;
  console.log(k, JSON.stringify(r));
  const tag = `${k}`;
  all[tag] = all[tag] || {};
  all[tag][`t${threads}_x${throttle}${process.env.FOLD === '1' ? '_fold' : ''}`] = r;
  if (!r.error) {
    const prev = all[tag];
    const t1 = prev.t1_x1, t4 = prev.t1_x4;
    prev.ms = [t1 && `${t1.ms}`, t4 && `x4:${t4.ms}`].filter(Boolean).join(' / ');
    prev.mem = t1 ? `탭 ${t1.tab_mb}MB` : prev.mem;
  } else all[tag].ms = '실행 불가';
  await browser.close();
}
fs.writeFileSync(outPath, JSON.stringify(all, null, 1));
srv.close();
