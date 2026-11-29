/** 시드를 지정할 수 있는 의사난수 생성기(mulberry32). 수업용 시드 고정에 쓴다. */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** 시드 고정을 끈 경우: 매번 다른 시드 */
export function randomSeed(): number {
	const a = new Uint32Array(1);
	crypto.getRandomValues(a);
	return a[0];
}
