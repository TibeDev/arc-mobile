import { useCallback, useEffect, useSyncExternalStore } from "react";
import { invoke } from "../../../lib/transport";
import { errorMessage } from "../../../lib/errors";

export type GitBranchInfo = {
  isRepo: boolean;
  branch?: string | null;
  branches: string[];
};

export type GitBranchEntry = {
  status: GitBranchInfo | null;
  error: string;
  loading: boolean;
};

const entries = new Map<string, GitBranchEntry>();
const requests = new Map<string, Promise<void>>();
const listeners = new Map<string, Set<() => void>>();

function emit(root: string) {
  for (const listener of listeners.get(root) ?? []) listener();
}

function load(root: string): Promise<void> {
  const pending = requests.get(root);
  if (pending) return pending;
  const current = entries.get(root);
  entries.set(root, {
    status: current?.status ?? null,
    error: "",
    loading: true,
  });
  emit(root);
  const request = Promise.resolve()
    .then(() => invoke<GitBranchInfo>("github_status", { root }))
    .then((status) => {
      if (requests.get(root) !== request) return;
      entries.set(root, { status, error: "", loading: false });
    })
    .catch((error: unknown) => {
      if (requests.get(root) !== request) return;
      entries.set(root, {
        status: entries.get(root)?.status ?? null,
        error: errorMessage(error),
        loading: false,
      });
    })
    .finally(() => {
      if (requests.get(root) === request) requests.delete(root);
      emit(root);
    });
  requests.set(root, request);
  return request;
}

export function invalidateGitBranch(root: string) {
  requests.delete(root);
  entries.delete(root);
  emit(root);
  void load(root);
}

export function describeGitBranch(
  entry: GitBranchEntry | null,
  worktreePath?: string,
): { label: string; title: string; worktree: boolean } | null {
  if (!entry?.status) return null;
  const branch = entry.status.branch;
  if (branch) return { label: branch, title: branch, worktree: false };
  if (worktreePath) {
    return { label: "worktree", title: worktreePath, worktree: true };
  }
  if (!entry.status.isRepo) return null;
  return { label: "no branch", title: "No branch", worktree: false };
}

export function useGitBranch(root?: string): GitBranchEntry | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!root) return () => undefined;
      const set = listeners.get(root) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(root, set);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(root);
      };
    },
    [root],
  );
  useEffect(() => {
    if (root) void load(root);
  }, [root]);
  return useSyncExternalStore(subscribe, () =>
    root ? (entries.get(root) ?? null) : null,
  );
}
