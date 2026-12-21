import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeRoutes,
  orderedRoutes,
  resolveEnvironmentWith,
  routeForBase,
  UnauthorizedRouteError,
} from "../src/routeResolver.ts";
import type {
  ProbeBootstrap,
  RemoteRoute,
  SavedEnvironment,
} from "../src/routeResolver.ts";

const lanRoute: RemoteRoute = {
  id: "lan:192.168.1.20",
  kind: "lan",
  url: "http://192.168.1.20:4780",
  host: "192.168.1.20",
  secure: false,
  label: "Home network (192.168.1.20)",
};

const otherLanRoute: RemoteRoute = {
  id: "lan:192.168.1.21",
  kind: "lan",
  url: "http://192.168.1.21:4780",
  host: "192.168.1.21",
  secure: false,
  label: "Home network (192.168.1.21)",
};

const tailscaleRoute: RemoteRoute = {
  id: "tailscale:arc-box.tailnet.ts.net",
  kind: "tailscale",
  url: "https://arc-box.tailnet.ts.net",
  host: "arc-box.tailnet.ts.net",
  secure: true,
  label: "Tailscale",
};

function environment(routes: RemoteRoute[]): SavedEnvironment {
  return {
    environmentId: "env-1",
    credential: "secret",
    routes,
    lastRouteUrl: routes[0]?.url,
  };
}

function bootstrap(routes: RemoteRoute[]): ProbeBootstrap {
  return { environmentId: "env-1", workspace: "/work", routes };
}

test("parallel probes choose the fast reachable route and persist all bootstrap routes", async () => {
  let releaseSlow: (() => void) | undefined;
  const slow = new Promise<ProbeBootstrap>((resolve) => {
    releaseSlow = () =>
      resolve(bootstrap([lanRoute, otherLanRoute, tailscaleRoute]));
  });
  let slowStarted = false;
  let saved: SavedEnvironment | null = null;
  let activated = "";
  const result = await resolveEnvironmentWith(
    environment([lanRoute, otherLanRoute]),
    (route) => {
      if (route.url === lanRoute.url) {
        slowStarted = true;
        return slow;
      }
      return Promise.resolve(
        bootstrap([otherLanRoute, lanRoute, tailscaleRoute]),
      );
    },
    (next, route) => {
      saved = next;
      activated = route.url;
    },
  );
  releaseSlow?.();
  assert.equal(slowStarted, true);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.route.url, otherLanRoute.url);
  assert.equal(activated, otherLanRoute.url);
  assert.equal(saved?.lastRouteUrl, otherLanRoute.url);
  assert.deepEqual(
    saved?.routes.map((route) => route.id),
    [
      "lan:192.168.1.21",
      "lan:192.168.1.20",
      "tailscale:arc-box.tailnet.ts.net",
    ],
  );
});

test("mismatched environment responses are skipped", async () => {
  const result = await resolveEnvironmentWith<ProbeBootstrap>(
    environment([lanRoute, tailscaleRoute]),
    async (route) => {
      if (route.url === tailscaleRoute.url) {
        return { environmentId: "env-1", workspace: "/work", routes: [] };
      }
      return { environmentId: "other-env", workspace: "/other" };
    },
    () => undefined,
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.route.url, tailscaleRoute.url);
});

test("all unauthorized routes report an auth failure with a QR prompt", async () => {
  const result = await resolveEnvironmentWith(
    environment([lanRoute, tailscaleRoute]),
    async () => {
      throw new UnauthorizedRouteError();
    },
    () => undefined,
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.unauthorized, true);
  assert.match(result.reason, /QR/i);
});

test("network failures are not reported as an expired session", async () => {
  const result = await resolveEnvironmentWith(
    environment([lanRoute, tailscaleRoute]),
    async () => {
      throw new Error("offline");
    },
    () => undefined,
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.unauthorized, false);
  assert.doesNotMatch(result.reason, /session expired/i);
});

test("route ordering prefers secure Tailscale and merge keeps legacy routes", () => {
  const legacy: RemoteRoute = {
    kind: "lan",
    url: "http://192.168.1.20:4780/",
    host: "192.168.1.20",
    secure: false,
    label: "Home network",
  };
  const ordered = orderedRoutes({
    environmentId: "env-1",
    credential: "secret",
    routes: [legacy, tailscaleRoute, otherLanRoute],
    lastRouteUrl: legacy.url,
  });
  assert.equal(ordered[0].url, tailscaleRoute.url);
  assert.equal(ordered[1].url, legacy.url);

  const merged = mergeRoutes(tailscaleRoute, [
    legacy,
    { ...otherLanRoute, url: `${otherLanRoute.url}/` },
    tailscaleRoute,
  ]);
  assert.deepEqual(
    merged.map((route) => route.url),
    [
      tailscaleRoute.url,
      "http://192.168.1.20:4780",
      "http://192.168.1.21:4780",
    ],
  );
});

test("routeForBase preserves ids and falls back for unknown bases", () => {
  const matched = routeForBase("https://arc-box.tailnet.ts.net/", [
    tailscaleRoute,
  ]);
  assert.equal(matched.id, tailscaleRoute.id);
  const unknown = routeForBase("http://192.168.1.99:4780/", [
    tailscaleRoute,
  ]);
  assert.equal(unknown.host, "192.168.1.99:4780");
  assert.equal(unknown.id, undefined);
});
