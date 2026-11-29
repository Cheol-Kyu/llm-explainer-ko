/** 사전 계산 파일의 base64(리틀엔디언) → 형식 배열 */
function bytes(b64: string): Uint8Array {
	if (typeof atob === 'function') {
		const s = atob(b64);
		const u = new Uint8Array(s.length);
		for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
		return u;
	}
	return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function f32(b64: string): Float32Array {
	const u = bytes(b64);
	return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4);
}

export function u16(b64: string): Uint16Array {
	const u = bytes(b64);
	return new Uint16Array(u.buffer, u.byteOffset, u.byteLength / 2);
}

/** 어텐션: u16 천분율 → 0~1 */
export function permille(b64: string): Float32Array {
	const a = u16(b64);
	const out = new Float32Array(a.length);
	for (let i = 0; i < a.length; i++) out[i] = a[i] / 1000;
	return out;
}
