/** 작은 LRU 캐시: 같은 입력의 추론 결과를 메모리에 둔다. */
export class LRU<K, V> {
	private map = new Map<K, V>();
	constructor(private capacity: number) {}

	get(key: K): V | undefined {
		const v = this.map.get(key);
		if (v !== undefined) {
			this.map.delete(key);
			this.map.set(key, v);
		}
		return v;
	}

	set(key: K, value: V): void {
		this.map.delete(key);
		this.map.set(key, value);
		while (this.map.size > this.capacity) this.map.delete(this.map.keys().next().value as K);
	}

	get size(): number {
		return this.map.size;
	}
}
