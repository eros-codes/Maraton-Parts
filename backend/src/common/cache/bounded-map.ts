// A Map that holds at most `max` entries and drops the least recently used
// one to make room.
//
// The catalogue cache used a plain one. An expired answer is only removed
// when the same address is asked for again, and every search is an address
// of its own - so each search anyone ever made stayed in memory until the
// API ran out of it. Sending random searches was enough to bring it down.
export class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly max: number) {
    super();
  }

  get(key: K): V | undefined {
    const value = super.get(key);
    if (value !== undefined) {
      super.delete(key);
      super.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): this {
    super.delete(key);
    super.set(key, value);
    if (this.size > this.max) {
      super.delete(this.keys().next().value as K);
    }
    return this;
  }
}
