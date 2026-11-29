/** 기기 점검: 실시간 모드(브라우저 KoGPT2)를 쓸 수 있는지, 어떤 실행 설정이 좋은지 판단한다. */
export interface DeviceReport {
	wasmSimd: boolean;
	secureContext: boolean; // Cache API 에 필요(HTTPS 또는 localhost)
	crossOriginIsolated: boolean; // 멀티스레드 WASM 에 필요(COOP/COEP)
	deviceMemoryGB: number | null; // 크롬 계열만 제공(최대 8)
	cores: number;
	mobile: boolean;
	storageQuotaMB: number | null;
	storageFreeMB: number | null;
	canRunModel: boolean;
	reasons: string[]; // 실시간 모드를 못 쓰는 이유(한국어)
	tier: 'high' | 'mid' | 'low';
	runtime: { fold: boolean; threads: number };
}

// (i32.const 0) i8x16.splat 을 담은 최소 모듈: SIMD 지원 검사용
const SIMD_PROBE = new Uint8Array([
	0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11
]);

export const MODEL_SIZE_MB = 130;

export async function checkDevice(): Promise<DeviceReport> {
	const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
	let wasmSimd = false;
	try {
		wasmSimd = WebAssembly.validate(SIMD_PROBE);
	} catch {
		wasmSimd = false;
	}
	const mobile = nav.userAgentData?.mobile ?? /android|iphone|ipad|ipod/i.test(nav.userAgent);
	let quota: number | null = null;
	let free: number | null = null;
	try {
		const est = await navigator.storage?.estimate?.();
		if (est?.quota != null) {
			quota = Math.round(est.quota / 2 ** 20);
			free = Math.round((est.quota - (est.usage ?? 0)) / 2 ** 20);
		}
	} catch {
		/* 일부 브라우저는 미지원 */
	}
	const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
	const cores = nav.hardwareConcurrency || 2;

	const reasons: string[] = [];
	if (!wasmSimd) reasons.push('이 브라우저는 WASM SIMD를 지원하지 않아요');
	if (!window.isSecureContext) reasons.push('보안 연결(HTTPS)이 아니라서 모델을 저장할 수 없어요');
	if (!('caches' in window)) reasons.push('브라우저 저장소(Cache API)를 쓸 수 없어요');
	if (mobile) reasons.push('휴대 기기에서는 미리 계산한 결과로 보여 줘요');
	if (mem !== null && mem < 2) reasons.push('기기 메모리가 부족해요');
	if (free !== null && free < MODEL_SIZE_MB * 1.5) reasons.push('저장 공간이 부족해요');

	const tier: DeviceReport['tier'] = mem === null ? (cores >= 4 ? 'mid' : 'low') : mem >= 8 ? 'high' : mem >= 4 ? 'mid' : 'low';
	// ADR-008: 로딩 때 가중치를 풀어 두기(fold)는 탭 메모리 약 1.66GB(실측) → 메모리 8GB 이상 기기에서만.
	// 그 밖에는 fold 없이(약 1.2GB) 멀티스레드(교차 출처 격리일 때)로 실행한다.
	const fold = mem !== null && mem >= 8;
	const threads = crossOriginIsolated ? Math.min(4, Math.max(1, cores)) : 1;

	return {
		wasmSimd,
		secureContext: window.isSecureContext,
		crossOriginIsolated: !!globalThis.crossOriginIsolated,
		deviceMemoryGB: mem,
		cores,
		mobile,
		storageQuotaMB: quota,
		storageFreeMB: free,
		canRunModel: reasons.length === 0,
		reasons,
		tier,
		runtime: { fold, threads: fold ? 1 : threads }
	};
}
