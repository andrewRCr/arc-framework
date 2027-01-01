/** a store whose reads of open work are counted, and can be answered in its place */
import type { Store } from "../../../src/lib/store/contract.js";

/** read a store's open work, which every store in these tests can */
export function openWork(store: Store): ReturnType<NonNullable<Store["openWork"]>> {
  if (store.openWork === undefined) throw new Error("Expected a store that reads open work");
  return store.openWork();
}

/**
 * watch the reads of open work that reach a store
 * @param store - the store
 * @param answer - what a read gives instead of the store's own answer
 * @returns the store to use, and how often its open work has been read
 */
export function watchOpenWork(store: Store, answer?: NonNullable<Store["openWork"]>): { store: Store; reads: () => number } {
  const read = answer ?? ((): ReturnType<typeof openWork> => openWork(store));
  let reads = 0;
  return { reads: () => reads, store: new Proxy(store, { get(target, key) {
    if (key === "openWork") return () => { reads += 1; return read(); };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } }) };
}
