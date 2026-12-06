import { SecureStorage } from "@aparajita/capacitor-secure-storage";

export type RemoteRoute = {
  kind: "lan" | "tailscale";
  url: string;
  host: string;
  secure: boolean;
  label: string;
};

export type Bootstrap = {
  workspace: string | null;
  csrfToken: string;
  version: string;
  protocolVersion: number;
  environmentId: string;
  routes: RemoteRoute[];
  projects: unknown[];
  providers: { id: string }[];
  threads: unknown[];
  providerStatus: { instanceId: string; running: boolean } | null;
  speechToText?: {
    enabled: boolean;
    modelId: string;
    modelName: string;
    activation: "push-to-talk" | "toggle";
    live: boolean;
    installed: boolean;
  };
};

export type SavedEnvironment = {
  environmentId: string;
  credential: string;
  routes: RemoteRoute[];
  lastRouteUrl?: string;
  workspace?: string | null;
  label?: string;
};

type ActiveConnection = {
  base: string;
  credential: string;
  environmentId: string;
};

const STORE_KEY = "environment";
const STORE_KEY_LIST = "environments";
const STORE_KEY_ACTIVE = "environment-active";
// Never removed, so "Forget host" keeps it and Arc replaces this phone's old
// session on the next pairing instead of listing it again.
const STORE_KEY_DEVICE = "arc.device-id";
const PROBE_TIMEOUT_MS = 2500;
const ACCESS_TIMEOUT_MS = 8000;
const LOGOUT_TIMEOUT_MS = 4000;

let active: ActiveConnection | null = null;

function normalizeBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function apiUrl(path: string): string {
  if (!active) throw new Error("Arc is not connected.");
  return `${active.base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function websocketUrl(): string {
  if (!active) throw new Error("Arc is not connected.");
  const url = new URL(active.base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/api/ws";
  url.search = `?session=${encodeURIComponent(active.credential)}`;
  return url.toString();
}

export function authHeaders(): Record<string, string> {
  if (!active) return {};
  return { authorization: `Bearer ${active.credential}` };
}

export function activeBase(): string {
  return active?.base ?? "";
}

export function activeEnvironmentId(): string {
  return active?.environmentId ?? "";
}

function activate(environment: SavedEnvironment, route: RemoteRoute): void {
  active = {
    base: normalizeBase(route.url),
    credential: environment.credential,
    environmentId: environment.environmentId,
  };
}

function isValidEnvironment(value: unknown): value is SavedEnvironment {
  const environment = value as SavedEnvironment | null;
  return Boolean(environment?.environmentId && environment.credential);
}

export function environmentLabel(environment: SavedEnvironment): string {
  if (environment.label) return environment.label;
  try {
    return new URL(environment.lastRouteUrl ?? environment.routes[0]?.url ?? "")
      .host;
  } catch {
    return "Arc host";
  }
}

export async function loadEnvironments(): Promise<SavedEnvironment[]> {
  try {
    const stored = await SecureStorage.getItem(STORE_KEY_LIST);
    if (stored) {
      const parsed = JSON.parse(stored) as unknown;
      return Array.isArray(parsed) ? parsed.filter(isValidEnvironment) : [];
    }
    const legacy = await SecureStorage.getItem(STORE_KEY);
    if (!legacy) return [];
    const environment = JSON.parse(legacy) as unknown;
    if (!isValidEnvironment(environment)) return [];
    await saveEnvironments([environment]);
    await SecureStorage.removeItem(STORE_KEY);
    return [environment];
  } catch {
    return [];
  }
}

export async function saveEnvironments(
  environments: SavedEnvironment[],
): Promise<void> {
  await SecureStorage.setItem(STORE_KEY_LIST, JSON.stringify(environments));
}

export async function loadActiveEnvironmentId(): Promise<string | null> {
  try {
    return await SecureStorage.getItem(STORE_KEY_ACTIVE);
  } catch {
    return null;
  }
}

export async function saveActiveEnvironmentId(
  environmentId: string | null,
): Promise<void> {
  try {
    if (environmentId) {
      await SecureStorage.setItem(STORE_KEY_ACTIVE, environmentId);
    } else {
      await SecureStorage.removeItem(STORE_KEY_ACTIVE);
    }
  } catch {
    // Non-fatal: the app falls back to the first saved host.
  }
}

export async function saveEnvironment(
  environment: SavedEnvironment,
): Promise<void> {
  const environments = await loadEnvironments();
  const exists = environments.some(
    (entry) => entry.environmentId === environment.environmentId,
  );
  await saveEnvironments(
    exists
      ? environments.map((entry) =>
          entry.environmentId === environment.environmentId
            ? environment
            : entry,
        )
      : [...environments, environment],
  );
}

async function deviceId(): Promise<string | undefined> {
  try {
    const existing = await SecureStorage.getItem(STORE_KEY_DEVICE);
    if (existing) return existing;
    const created = Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    await SecureStorage.setItem(STORE_KEY_DEVICE, created);
    return created;
  } catch {
    return undefined;
  }
}

// Best effort: revoke this device's session on the host. Offline is fine.
async function logout(environment: SavedEnvironment): Promise<void> {
  const base = environment.lastRouteUrl ?? environment.routes[0]?.url;
  if (!base) return;
  try {
    await fetch(`${normalizeBase(base)}/api/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${environment.credential}` },
      signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS),
    });
  } catch {
    // Unreachable or already revoked.
  }
}

export async function clearEnvironment(
  environmentId?: string,
): Promise<void> {
  try {
    if (!environmentId) {
      await Promise.all((await loadEnvironments()).map(logout));
      active = null;
      await SecureStorage.removeItem(STORE_KEY_LIST);
      await SecureStorage.removeItem(STORE_KEY);
      return;
    }
    const environments = await loadEnvironments();
    const target = environments.find(
      (entry) => entry.environmentId === environmentId,
    );
    if (target) await logout(target);
    const remaining = environments.filter(
      (entry) => entry.environmentId !== environmentId,
    );
    await saveEnvironments(remaining);
    if (active?.environmentId === environmentId || !remaining.length) {
      active = null;
    }
    if ((await loadActiveEnvironmentId()) === environmentId) {
      await saveActiveEnvironmentId(remaining[0]?.environmentId ?? null);
    }
  } catch {
    // Already gone.
  }
}

export function parseAccessLink(input: string): {
  base: string;
  accessToken: string;
} {
  const trimmed = input.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Enter the full Arc link, including http:// or https://.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The Arc link must use http:// or https://.");
  }
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
  const accessToken = fragment.get("access") ?? fragment.get("pair") ?? "";
  if (!accessToken) {
    throw new Error("This link has no pairing token. Copy it again from Arc.");
  }
  url.hash = "";
  url.search = "";
  url.pathname = "/";
  return { base: normalizeBase(url.origin), accessToken };
}

function routeForBase(base: string, routes: RemoteRoute[]): RemoteRoute {
  const host = new URL(base).host;
  return (
    routes.find((route) => {
      try {
        return new URL(route.url).host === host;
      } catch {
        return false;
      }
    }) ?? {
      kind: "lan",
      url: base,
      host,
      secure: base.startsWith("https://"),
      label: "Home network",
    }
  );
}

function mergeRoutes(primary: RemoteRoute, routes: RemoteRoute[]): RemoteRoute[] {
  const seen = new Set<string>();
  return [primary, ...routes].filter((route) => {
    const key = route.url.replace(/\/+$/, "").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function claimAccess(base: string, accessToken: string): Promise<string> {
  const response = await fetch(`${normalizeBase(base)}/api/access`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ token: accessToken, deviceId: await deviceId() }),
    signal: AbortSignal.timeout(ACCESS_TIMEOUT_MS),
  });
  if (response.status === 401) {
    throw new Error(
      "This Arc link is no longer valid. Copy the current link from Arc Settings.",
    );
  }
  if (response.status === 429) {
    throw new Error("Too many attempts. Wait a minute, then try again.");
  }
  if (!response.ok) {
    throw new Error(`Arc refused the connection (${response.status}).`);
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) {
    throw new Error("Arc did not return a device session.");
  }
  return body.token;
}

async function fetchBootstrap(
  base: string,
  credential: string,
): Promise<Response> {
  return fetch(`${normalizeBase(base)}/api/bootstrap`, {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${credential}`,
    },
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
}

export async function pairWithLink(input: string): Promise<SavedEnvironment> {
  const { base, accessToken } = parseAccessLink(input);
  const credential = await claimAccess(base, accessToken);
  const response = await fetchBootstrap(base, credential);
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "Arc rejected the session. Copy the link again."
        : `Arc returned ${response.status}.`,
    );
  }
  const bootstrap = (await response.json()) as Bootstrap;
  if (!bootstrap.environmentId) {
    throw new Error("This Arc build did not provide an environment ID.");
  }
  const primary = routeForBase(base, bootstrap.routes ?? []);
  const environment: SavedEnvironment = {
    environmentId: bootstrap.environmentId,
    credential,
    routes: mergeRoutes(primary, bootstrap.routes ?? []),
    lastRouteUrl: primary.url,
    workspace: bootstrap.workspace,
    label: primary.host,
  };
  await saveEnvironment(environment);
  activate(environment, primary);
  return environment;
}

export type ResolveResult =
  | {
      ok: true;
      environment: SavedEnvironment;
      route: RemoteRoute;
      bootstrap: Bootstrap;
    }
  | { ok: false; unauthorized: boolean; reason: string };

function orderedRoutes(environment: SavedEnvironment): RemoteRoute[] {
  const last = environment.routes.find(
    (route) => route.url === environment.lastRouteUrl,
  );
  return last
    ? [last, ...environment.routes.filter((route) => route !== last)]
    : environment.routes;
}

export async function resolveEnvironment(
  environment: SavedEnvironment,
): Promise<ResolveResult> {
  let unauthorized = false;
  for (const route of orderedRoutes(environment)) {
    let response: Response;
    try {
      response = await fetchBootstrap(route.url, environment.credential);
    } catch {
      continue;
    }
    if (response.status === 401) {
      unauthorized = true;
      continue;
    }
    if (!response.ok) continue;
    let bootstrap: Bootstrap;
    try {
      bootstrap = (await response.json()) as Bootstrap;
    } catch {
      continue;
    }
    if (bootstrap.environmentId !== environment.environmentId) continue;
    const next: SavedEnvironment = {
      ...environment,
      routes: mergeRoutes(route, bootstrap.routes ?? environment.routes),
      lastRouteUrl: route.url,
      workspace: bootstrap.workspace,
      label: environment.label ?? route.host,
    };
    await saveEnvironment(next);
    activate(next, route);
    return { ok: true, environment: next, route, bootstrap };
  }
  return {
    ok: false,
    unauthorized,
    reason: unauthorized
      ? "This device was removed from Arc. Pair it again."
      : "Could not reach Arc on any saved route.",
  };
}

export function guidanceFor(environment: SavedEnvironment | null): {
  title: string;
  body: string;
} {
  const tailscale = Boolean(
    environment?.routes.some((route) => route.kind === "tailscale"),
  );
  if (tailscale) {
    return {
      title: "",
      body: "Arc has a Tailscale route. Open Tailscale, turn on the VPN, then retry. If it is not installed, install it from your app store.",
    };
  }
  return {
    title: "Arc is out of reach",
    body: "Open Arc on your desktop and keep it running. On the same Wi-Fi, make sure Remote is enabled in Arc Settings.",
  };
}
