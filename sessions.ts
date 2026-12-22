// Server only. No passwords in the pool. Each slot belongs to a panel and provider.
export type Session = {
	cookies: Map<string, string>;
	bearer?: string;
	until: number;
	quota?: number;
	blockedUntil: number;
};
export function emptySession(): Session {
	return { cookies: new Map(), until: 0, blockedUntil: 0 };
}
export function clear(s: Session) {
	s.cookies.clear();
	s.bearer = undefined;
	s.until = 0;
}
export function pool() {
	const slots = new Map<string, { state: Session; tail: Promise<void>; timer?: ReturnType<typeof setTimeout> }>();
	function drop(key: string) {
		const slot = slots.get(key);
		if (!slot) return;
		clearTimeout(slot.timer);
		clear(slot.state);
		slots.delete(key);
	}
	async function serial<T>(key: string, job: (state: Session) => Promise<T>) {
		let slot = slots.get(key);
		if (!slot) {
			slot = { state: emptySession(), tail: Promise.resolve() };
			slots.set(key, slot);
		}
		clearTimeout(slot.timer);
		const current = slot;
		const result = current.tail.then(() => job(current.state));
		const tail = result.then(
			() => {},
			() => {},
		);
		current.tail = tail;
		try {
			return await result;
		} finally {
			if (current.tail === tail && slots.get(key) === current) {
				const delay = Math.max(current.state.until, current.state.blockedUntil) - Date.now();
				if (delay <= 0) drop(key);
				else current.timer = setTimeout(() => drop(key), delay);
			}
		}
	}
	return { serial, drop };
}
