import { useRef, useSyncExternalStore } from "react";
import { store } from "./store";
import type { AgentsState } from "./store";

export function shallowEqual<T extends Record<string, unknown>>(
  left: T,
  right: T,
): boolean {
  if (Object.is(left, right)) return true;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) => Object.is(left[key], right[key]) && key in right,
  );
}

const subscribeAgentsStore = (listener: () => void) => store.subscribe(listener);

export function useAgentsSelector<S>(
  selector: (state: AgentsState) => S,
  isEqual: (left: S, right: S) => boolean = Object.is,
): S {
  const cache = useRef<{ state: AgentsState; value: S } | null>(null);
  const getSnapshot = () => {
    const state = store.getSnapshot();
    if (cache.current?.state === state) return cache.current.value;
    const value = selector(state);
    if (cache.current && isEqual(cache.current.value, value)) {
      cache.current = { state, value: cache.current.value };
      return cache.current.value;
    }
    cache.current = { state, value };
    return value;
  };
  return useSyncExternalStore(
    subscribeAgentsStore,
    getSnapshot,
    getSnapshot,
  );
}

export function useAgentsStore(): AgentsState {
  return useAgentsSelector((state) => state);
}
