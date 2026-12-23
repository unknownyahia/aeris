/**
 * What this browser keeps for AERIS: tests and swaps that could not go out yet ("waiting"), and forms that somebody has
 * not finished ("typed"). Signing out empties both (`sign-out.tsx`). A private window keeps nothing, and AERIS works
 * without it.
 */
export interface Shelf {
  all(): Promise<unknown[]>;
  get(key: string): Promise<unknown>;
  /** False when this browser keeps nothing. */
  put(key: string, value: unknown): Promise<boolean>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

const shelves = ["waiting", "typed"] as const;
let opened: Promise<IDBDatabase> | undefined;
const open = () =>
  (opened ??= new Promise((resolve, reject) => {
    const asked = indexedDB.open("aeris", 1);
    asked.onupgradeneeded = () => shelves.forEach((name) => asked.result.createObjectStore(name));
    asked.onerror = () => reject(asked.error);
    asked.onsuccess = () => {
      // Signing out in another window empties everything. Then this window begins anew.
      asked.result.onclose = () => (opened = undefined);
      resolve(asked.result);
    };
  }));

export function shelf(name: (typeof shelves)[number]): Shelf {
  const ask = async <T>(mode: IDBTransactionMode, what: (store: IDBObjectStore) => IDBRequest<T>) => {
    const asked = what((await open()).transaction(name, mode).objectStore(name));
    return new Promise<T>((resolve, reject) => {
      asked.onsuccess = () => resolve(asked.result);
      asked.onerror = () => reject(asked.error);
    });
  };
  const nothing = () => undefined;
  return {
    all: () => ask<unknown[]>("readonly", (store) => store.getAll()).catch(() => []),
    get: (key) => ask("readonly", (store) => store.get(key)).catch(() => undefined),
    put: (key, value) =>
      ask("readwrite", (store) => store.put(value, key)).then(
        () => true,
        () => false,
      ),
    remove: (key) => ask("readwrite", (store) => store.delete(key)).then(nothing, nothing),
    clear: () => ask("readwrite", (store) => store.clear()).then(nothing, nothing),
  };
}
