import type { Transport } from "../lib/transport";
import { websocketUrl } from "../connection";

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
};

const DEFAULT_TIMEOUT_MS = 60_000;
const LONG_TIMEOUT_MS = 10 * 60_000;
const LONG_COMMANDS = new Set(["github_clone_repo", "agent_provider_start", "stt_transcribe"]);

function requestTimeout(command: string): number {
  return LONG_COMMANDS.has(command) ? LONG_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
}

export type ConnectionStatus = "open" | "closed";

export function createWebSocketTransport(
  onStatus?: (status: ConnectionStatus) => void,
): Transport {
  const pending = new Map<number, Pending>();
  const handlers = new Map<string, Set<(payload: unknown) => void>>();
  let socket: WebSocket | null = null;
  let opening: Promise<WebSocket> | null = null;
  let nextId = 1;
  let attempts = 0;
  let reconnectTimer: number | null = null;
  let closedByUser = false;

  const failPending = (message: string) => {
    for (const entry of pending.values()) {
      window.clearTimeout(entry.timer);
      entry.reject(new Error(message));
    }
    pending.clear();
  };

  const scheduleReconnect = () => {
    if (closedByUser || reconnectTimer !== null) return;
    const delay = Math.min(8000, 400 * 2 ** attempts) + Math.random() * 300;
    attempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      void connect().catch(() => scheduleReconnect());
    }, delay);
  };

  const connect = (): Promise<WebSocket> => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      return Promise.resolve(socket);
    }
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const ws = new WebSocket(websocketUrl());
      socket = ws;
      ws.onopen = () => {
        opening = null;
        attempts = 0;
        onStatus?.("open");
        resolve(ws);
      };
      ws.onerror = () => {
        opening = null;
        reject(new Error("Could not connect to Arc."));
      };
      ws.onclose = () => {
        opening = null;
        socket = null;
        failPending("Connection to Arc was lost.");
        onStatus?.("closed");
        scheduleReconnect();
      };
      ws.onmessage = (event) => {
        let message: {
          id?: number;
          result?: unknown;
          error?: string;
          event?: string;
          payload?: unknown;
        };
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (typeof message.id === "number") {
          const entry = pending.get(message.id);
          if (!entry) return;
          pending.delete(message.id);
          window.clearTimeout(entry.timer);
          if (message.error) entry.reject(new Error(message.error));
          else entry.resolve(message.result ?? null);
          return;
        }
        if (message.event) {
          for (const handler of handlers.get(message.event) ?? [])
            handler(message.payload);
          if (message.event === "remote://resync") {
            for (const handler of handlers.get("remote://reconnected") ?? [])
              handler(null);
          }
        }
      };
    });
    return opening;
  };

  void connect().catch(() => scheduleReconnect());

  const close = () => {
    closedByUser = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    failPending("Disconnected from Arc.");
    socket?.close();
    socket = null;
    opening = null;
  };

  const reconnect = () => {
    closedByUser = false;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    attempts = 0;
    const stale = socket;
    socket = null;
    opening = null;
    if (stale) {
      stale.onopen = null;
      stale.onerror = null;
      stale.onclose = null;
      stale.onmessage = null;
      failPending("Connection to Arc was lost.");
      stale.close();
    }
    void connect().catch(() => scheduleReconnect());
  };

  return {
    async invoke<T>(command: string, args?: Record<string, unknown>) {
      const ws = await connect();
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          if (!pending.delete(id)) return;
          reject(new Error(`Arc did not answer ${command} in time.`));
        }, requestTimeout(command));
        pending.set(id, {
          resolve: resolve as (value: unknown) => void,
          reject,
          timer,
        });
        ws.send(JSON.stringify({ id, method: command, params: args ?? {} }));
      });
    },
    async listen<T>(event: string, handler: (payload: T) => void) {
      const set = handlers.get(event) ?? new Set();
      const wrapped = handler as (payload: unknown) => void;
      set.add(wrapped);
      handlers.set(event, set);
      return () => {
        set.delete(wrapped);
      };
    },
    close,
    reconnect,
  };
}
