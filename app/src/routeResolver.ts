export type RemoteRoute = {
  id?: string;
  kind: "lan" | "tailscale";
  url: string;
  host: string;
  secure: boolean;
  label: string;
};

export type SavedEnvironment = {
  environmentId: string;
  credential: string;
  routes: RemoteRoute[];
  lastRouteUrl?: string;
  workspace?: string | null;
  label?: string;
};

export type ProbeBootstrap = {
  environmentId: string;
  workspace?: string | null;
  routes?: RemoteRoute[];
};

export type ResolveResult<B extends ProbeBootstrap = ProbeBootstrap> =
  | {
      ok: true;
      environment: SavedEnvironment;
      route: RemoteRoute;
      bootstrap: B;
    }
  | { ok: false; unauthorized: boolean; reason: string };

export class UnauthorizedRouteError extends Error {
  constructor() {
    super("Arc session is not valid.");
    this.name = "UnauthorizedRouteError";
  }
}

export function normalizeRouteUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function routeKey(route: RemoteRoute): string {
  return normalizeRouteUrl(route.url).toLowerCase();
}

export function routeForBase(base: string, routes: RemoteRoute[]): RemoteRoute {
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
      url: normalizeRouteUrl(base),
      host,
      secure: base.startsWith("https://"),
      label: "Home network",
    }
  );
}

export function mergeRoutes(
  primary: RemoteRoute,
  routes: RemoteRoute[],
): RemoteRoute[] {
  const seen = new Set<string>();
  return [primary, ...routes]
    .map((route) => ({ ...route, url: normalizeRouteUrl(route.url) }))
    .filter((route) => {
      const key = routeKey(route);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function orderedRoutes(environment: SavedEnvironment): RemoteRoute[] {
  const routes = environment.routes;
  const preferred = routes.filter(
    (route) => route.kind === "tailscale" && route.secure,
  );
  const lastUrl = environment.lastRouteUrl
    ? normalizeRouteUrl(environment.lastRouteUrl).toLowerCase()
    : "";
  const last = routes.filter(
    (route) => !preferred.includes(route) && routeKey(route) === lastUrl,
  );
  return [
    ...preferred,
    ...last,
    ...routes.filter(
      (route) => !preferred.includes(route) && !last.includes(route),
    ),
  ];
}

export async function resolveEnvironmentWith<B extends ProbeBootstrap>(
  environment: SavedEnvironment,
  probe: (route: RemoteRoute) => Promise<B>,
  persist: (
    environment: SavedEnvironment,
    route: RemoteRoute,
  ) => Promise<void> | void,
): Promise<ResolveResult<B>> {
  const routes = orderedRoutes(environment);
  const failure = (unauthorized: boolean): ResolveResult<B> => ({
    ok: false,
    unauthorized,
    reason: unauthorized
      ? "This device was removed from Arc or its session expired. Scan a new QR code from Arc on your desktop to pair again."
      : "Could not reach Arc on any saved route.",
  });
  if (!routes.length) return failure(false);
  return new Promise((resolve) => {
    let settled = false;
    let remaining = routes.length;
    let unauthorized = false;
    const fail = () => {
      remaining -= 1;
      if (settled || remaining > 0) return;
      settled = true;
      resolve(failure(unauthorized));
    };
    for (const route of routes) {
      let request: Promise<B>;
      try {
        request = probe(route);
      } catch (error) {
        if (error instanceof UnauthorizedRouteError) unauthorized = true;
        fail();
        continue;
      }
      void request
        .then(async (bootstrap) => {
          if (settled) return;
          if (bootstrap.environmentId !== environment.environmentId) {
            fail();
            return;
          }
          settled = true;
          const next: SavedEnvironment = {
            ...environment,
            routes: mergeRoutes(
              route,
              bootstrap.routes ?? environment.routes,
            ),
            lastRouteUrl: route.url,
            workspace: bootstrap.workspace,
            label: environment.label ?? route.host,
          };
          await Promise.resolve(persist(next, route)).catch(() => undefined);
          resolve({ ok: true, environment: next, route, bootstrap });
        })
        .catch((error: unknown) => {
          if (error instanceof UnauthorizedRouteError) unauthorized = true;
          fail();
        });
    }
  });
}
