export type Transport = {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<() => void>;
  close?: () => void;
  reconnect?: () => void;
};

let current: Transport | null = null;
const transportListeners = new Set<() => void>();

export function setTransport(next: Transport): void {
  current = next;
  for (const listener of transportListeners) listener();
}

export function onTransportChange(listener: () => void): () => void {
  transportListeners.add(listener);
  return () => transportListeners.delete(listener);
}

function transport(): Transport {
  if (!current) throw new Error("Transport is not configured.");
  return current;
}

export function invoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return transport().invoke<T>(command, args);
}

export function listen<T>(
  event: string,
  handler: (payload: T) => void,
): Promise<() => void> {
  return transport().listen<T>(event, handler);
}

export function closeTransport(): void {
  current?.close?.();
  current = null;
}

export function reconnectTransport(): void {
  current?.reconnect?.();
}
