const LAST_FOLDER_KEY = "arc.agentLastFolder";

function readLastFolders() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LAST_FOLDER_KEY) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const record: Record<string, string> = {};
    for (const [projectId, folderId] of Object.entries(value)) {
      if (projectId !== "__proto__" && typeof folderId === "string") {
        record[projectId] = folderId;
      }
    }
    return record;
  } catch {
    return {};
  }
}

function writeLastFolders(record: Record<string, string>): void {
  try {
    localStorage.setItem(LAST_FOLDER_KEY, JSON.stringify(record));
  } catch {
    // Storage can be unavailable; the folder hint is best effort.
  }
}

export function lastFolderFor(projectId: string): string | undefined {
  return readLastFolders()[projectId];
}

export function rememberFolder(projectId: string, folderId: string): void {
  const record = readLastFolders();
  if (record[projectId] === folderId) return;
  record[projectId] = folderId;
  writeLastFolders(record);
}

export function forgetFolder(projectId: string, folderId?: string): void {
  const record = readLastFolders();
  if (!(projectId in record)) return;
  if (folderId && record[projectId] !== folderId) return;
  delete record[projectId];
  writeLastFolders(record);
}
