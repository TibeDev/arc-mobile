import { useSyncExternalStore } from "react";
import { store } from "./store";

export function useAgentsStore() {
  return useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );
}
