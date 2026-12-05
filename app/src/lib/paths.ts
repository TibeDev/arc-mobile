export function extensionOf(path: string): string {
  const index = path.lastIndexOf(".");
  if (index < 0) return "";
  const extension = path.slice(index + 1);
  return extension.includes("/") || extension.includes("\\")
    ? ""
    : extension.toLowerCase();
}

export function basename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return index < 0 ? trimmed : trimmed.slice(index + 1);
}

export function parentPath(path: string): string {
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return index < 1 ? "" : path.slice(0, index);
}
