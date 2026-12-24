import type {
  AgentFolder,
  AgentSidebarEntry,
  AgentThreadSummary,
} from "../../../../lib/agents/types";

export type ProjectTreeEntry =
  | { kind: "folder"; folder: AgentFolder; threads: AgentThreadSummary[] }
  | { kind: "thread"; thread: AgentThreadSummary };

export type ThreadDropTarget =
  | { kind: "folder"; folderId: string }
  | { kind: "thread"; threadId: string; after: boolean }
  | { kind: "root-end" };

const byOrder = (a: AgentThreadSummary, b: AgentThreadSummary) =>
  (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
  b.updatedAt.localeCompare(a.updatedAt);

const byRecent = (a: AgentThreadSummary, b: AgentThreadSummary) =>
  b.updatedAt.localeCompare(a.updatedAt);

export function buildProjectTree(
  projectId: string,
  threads: AgentThreadSummary[],
  folders: AgentFolder[],
): ProjectTreeEntry[] {
  const projectFolders = folders.filter((folder) => folder.projectId === projectId);
  const folderIds = new Set(projectFolders.map((folder) => folder.id));
  const children = new Map<string, AgentThreadSummary[]>();
  const rootThreads: AgentThreadSummary[] = [];
  for (const thread of threads) {
    if (
      thread.projectId !== projectId ||
      !thread.hasMessages ||
      thread.archivedAt ||
      thread.uiStatus === "working"
    ) {
      continue;
    }
    const folderId =
      thread.folderId && folderIds.has(thread.folderId) ? thread.folderId : null;
    if (!folderId) {
      rootThreads.push(thread);
      continue;
    }
    const list = children.get(folderId) ?? [];
    list.push(thread);
    children.set(folderId, list);
  }
  const ordered: {
    sortOrder: number;
    updatedAt: string;
    entry: ProjectTreeEntry;
  }[] = [
    ...projectFolders.map((folder) => ({
      sortOrder: folder.sortOrder ?? 0,
      updatedAt: folder.updatedAt,
      entry: {
        kind: "folder" as const,
        folder,
        threads: (children.get(folder.id) ?? []).sort(byOrder),
      },
    })),
    ...rootThreads.map((thread) => ({
      sortOrder: thread.sortOrder ?? 0,
      updatedAt: thread.updatedAt,
      entry: { kind: "thread" as const, thread },
    })),
  ];
  return ordered
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || b.updatedAt.localeCompare(a.updatedAt),
    )
    .map(({ entry }) => entry);
}

export function activeWorkingThreads(threads: AgentThreadSummary[]) {
  return threads
    .filter(
      (thread) =>
        thread.hasMessages &&
        !thread.archivedAt &&
        thread.uiStatus === "working",
    )
    .sort(byRecent);
}

export function flattenOrder(entries: ProjectTreeEntry[]): AgentSidebarEntry[] {
  const order: AgentSidebarEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === "folder") {
      order.push({ kind: "folder", id: entry.folder.id });
      for (const thread of entry.threads) {
        order.push({
          kind: "thread",
          id: thread.id,
          folderId: entry.folder.id,
        });
      }
    } else {
      order.push({ kind: "thread", id: entry.thread.id });
    }
  }
  return order;
}

export function filterProjectTree(
  entries: ProjectTreeEntry[],
  search: string,
): ProjectTreeEntry[] {
  if (!search) return entries;
  return entries.flatMap((entry): ProjectTreeEntry[] => {
    if (entry.kind === "thread") {
      return entry.thread.title.toLowerCase().includes(search) ? [entry] : [];
    }
    if (entry.folder.name.toLowerCase().includes(search)) return [entry];
    const threads = entry.threads.filter((thread) =>
      thread.title.toLowerCase().includes(search),
    );
    return threads.length ? [{ ...entry, threads }] : [];
  });
}

export function moveThread(
  entries: ProjectTreeEntry[],
  threadId: string,
  target: ThreadDropTarget,
): ProjectTreeEntry[] {
  if (target.kind === "thread" && target.threadId === threadId) return entries;
  let moved: AgentThreadSummary | undefined;
  const without: ProjectTreeEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === "thread") {
      if (entry.thread.id === threadId) {
        moved = entry.thread;
        continue;
      }
      without.push(entry);
      continue;
    }
    const index = entry.threads.findIndex((thread) => thread.id === threadId);
    if (index < 0) {
      without.push(entry);
      continue;
    }
    moved = entry.threads[index];
    without.push({
      ...entry,
      threads: entry.threads.filter((_, position) => position !== index),
    });
  }
  if (!moved) return entries;
  const thread = moved;
  if (target.kind === "folder") {
    return without.map((entry) =>
      entry.kind === "folder" && entry.folder.id === target.folderId
        ? { ...entry, threads: [thread, ...entry.threads] }
        : entry,
    );
  }
  if (target.kind === "root-end") {
    return [...without, { kind: "thread", thread }];
  }
  const rootIndex = without.findIndex(
    (entry) => entry.kind === "thread" && entry.thread.id === target.threadId,
  );
  if (rootIndex >= 0) {
    const at = target.after ? rootIndex + 1 : rootIndex;
    return [
      ...without.slice(0, at),
      { kind: "thread", thread },
      ...without.slice(at),
    ];
  }
  return without.map((entry) => {
    if (entry.kind !== "folder") return entry;
    const index = entry.threads.findIndex(
      (thread) => thread.id === target.threadId,
    );
    if (index < 0) return entry;
    const threads = [...entry.threads];
    threads.splice(target.after ? index + 1 : index, 0, thread);
    return { ...entry, threads };
  });
}

export function moveFolder(
  entries: ProjectTreeEntry[],
  folderId: string,
  target: { kind: "folder"; folderId: string; after: boolean } | { kind: "thread"; threadId: string; after: boolean },
): ProjectTreeEntry[] {
  const from = entries.findIndex(
    (entry) => entry.kind === "folder" && entry.folder.id === folderId,
  );
  if (from < 0) return entries;
  const folder = entries[from];
  const without = entries.filter((_, index) => index !== from);
  const targetIndex = without.findIndex((entry) =>
    target.kind === "folder"
      ? entry.kind === "folder" && entry.folder.id === target.folderId
      : entry.kind === "thread" && entry.thread.id === target.threadId,
  );
  if (targetIndex < 0) return entries;
  without.splice(target.after ? targetIndex + 1 : targetIndex, 0, folder);
  return without;
}

function swap<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  if (from === to) return list;
  const next = [...list];
  const value = next[from];
  next[from] = next[to];
  next[to] = value;
  return next;
}

export function moveThreadOrder(
  entries: ProjectTreeEntry[],
  threadId: string,
  direction: "up" | "down",
): ProjectTreeEntry[] {
  const delta = direction === "up" ? -1 : 1;
  const rootIndex = entries.findIndex(
    (entry) => entry.kind === "thread" && entry.thread.id === threadId,
  );
  if (rootIndex >= 0) {
    return swap(entries, rootIndex, rootIndex + delta);
  }
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry.kind !== "folder") continue;
    const threadIndex = entry.threads.findIndex((thread) => thread.id === threadId);
    if (threadIndex < 0) continue;
    const threads = swap(entry.threads, threadIndex, threadIndex + delta);
    if (threads === entry.threads) return entries;
    const next = [...entries];
    next[index] = { ...entry, threads };
    return next;
  }
  return entries;
}

export function moveFolderOrder(
  entries: ProjectTreeEntry[],
  folderId: string,
  direction: "up" | "down",
): ProjectTreeEntry[] {
  const delta = direction === "up" ? -1 : 1;
  const index = entries.findIndex(
    (entry) => entry.kind === "folder" && entry.folder.id === folderId,
  );
  if (index < 0) return entries;
  return swap(entries, index, index + delta);
}
