/**
 * Runs one client component's hooks without a DOM or a renderer, so a check can drive the real thing: state, effects,
 * refs, stores and context work as React's do (effects after each render, cleanups before the next and on unmount).
 * Its children are not run: they come back as elements, to read a prop or call a handler. For checks only.
 */
import * as React from "react";
import type { Context, ReactElement } from "react";

type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: (() => void) | void; set?: (v: unknown) => void; effect?: () => (() => void) | void; due?: boolean };
type Internals = { H: unknown };

const internals = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: Internals }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const moved = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

export interface Mounted<P> {
  /** What the last render returned. */
  tree: () => unknown;
  /** New props, as a refresh brings them. */
  render: (props: P) => void;
  /** Renders again, as a changed context would. */
  again: () => void;
  unmount: () => void;
}

export function mountHooks<P>(Component: (props: P) => unknown, first: P, contextOf: (ctx: Context<unknown>) => unknown): Mounted<P> {
  const slots: Slot[] = [];
  let props = first;
  let tree: unknown = null;
  let at = 0;
  let busy = false;
  let dirty = false;
  let gone = false;
  const slot = () => (slots[at] ??= {}) && slots[at++];
  const changed = () => {
    dirty = true;
    if (!busy && !gone) flush();
  };
  const memo = (make: () => unknown, deps?: readonly unknown[]) => {
    const s = slot();
    if (moved(s.deps, deps)) Object.assign(s, { value: make(), deps });
    return s.value;
  };
  const effect = (run: Slot["effect"], deps?: readonly unknown[]) => {
    const s = slot();
    if (moved(s.deps, deps)) Object.assign(s, { deps: deps ?? undefined, effect: run, due: true });
  };
  const H = {
    useState: (init: unknown) => {
      const s = slot();
      if (!s.set) {
        s.value = typeof init === "function" ? (init as () => unknown)() : init;
        s.set = (v) => {
          const next = typeof v === "function" ? (v as (x: unknown) => unknown)(s.value) : v;
          if (Object.is(next, s.value)) return;
          s.value = next;
          changed();
        };
      }
      return [s.value, s.set];
    },
    useRef: (init: unknown) => memo(() => ({ current: init }), []),
    useMemo: memo,
    useCallback: (fn: unknown, deps?: readonly unknown[]) => memo(() => fn, deps),
    useEffect: effect,
    useLayoutEffect: effect,
    useSyncExternalStore: (subscribe: (fn: () => void) => () => void, get: () => unknown) => {
      effect(() => subscribe(changed), [subscribe]);
      return get();
    },
    useId: () => memo(() => `:h${at}:`, []),
    useTransition: () => [false, (fn: () => unknown) => void fn()],
    useContext: contextOf,
    // Next's own development reads: none is under way here.
    use: () => null,
    useDebugValue: () => undefined,
  };
  function flush() {
    busy = true;
    try {
      for (let n = 0; dirty; n++) {
        if (n > 50) throw new Error("it renders without end");
        dirty = false;
        const was = internals.H;
        internals.H = H;
        at = 0;
        try {
          tree = Component(props);
        } finally {
          internals.H = was;
        }
        // State set while rendering: drawn again before any effect, as React does.
        if (dirty) continue;
        const due = slots.filter((s) => s.due);
        for (const s of due) if (s.cleanup) s.cleanup();
        for (const s of due) Object.assign(s, { due: false, cleanup: s.effect?.() });
      }
    } finally {
      busy = false;
    }
  }
  dirty = true;
  flush();
  return {
    tree: () => tree,
    render: (next) => {
      props = next;
      changed();
    },
    again: changed,
    unmount: () => {
      gone = true;
      for (const s of slots) if (s.cleanup) s.cleanup();
    },
  };
}

/** The first element of this component in what a render returned, by its function's name; null when it isn't drawn. */
export function elementOf(node: unknown, name: string): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = elementOf(n, name);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement<Record<string, unknown>>(node)) return null;
  if ((node.type as { name?: string }).name === name) return node;
  return elementOf(node.props.children, name);
}

/** The first element a test accepts in what a render returned; null when none is drawn. */
export function elementWhere(node: unknown, test: (e: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = elementWhere(n, test);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement<Record<string, unknown>>(node)) return null;
  return test(node) ? node : elementWhere(node.props.children, test);
}

/** Runs `work` with a stand-in window and document: storage in memory (`store`), no events. Everything is put back after. */
export function onDevice<T extends void | Promise<void>>(work: (store: Map<string, string>) => T): T {
  const store = new Map<string, string>();
  const quiet = { addEventListener() {}, removeEventListener() {} };
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  const stand: Record<string, unknown> = {
    window: { ...quiet, localStorage, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: "", hash: "" }, setTimeout, clearTimeout },
    document: { ...quiet, visibilityState: "visible", activeElement: null, body: {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    localStorage,
  };
  const was = Object.keys(stand).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  for (const [k, value] of Object.entries(stand)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const putBack = () => {
    for (const [k, d] of was) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  };
  let out: T;
  try {
    out = work(store);
  } catch (e) {
    putBack();
    throw e;
  }
  if (out instanceof Promise) return out.finally(putBack) as T;
  putBack();
  return out;
}
