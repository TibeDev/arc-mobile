import { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import {
  CapacitorBarcodeScanner,
  CapacitorBarcodeScannerCameraDirection,
  CapacitorBarcodeScannerScanOrientation,
  CapacitorBarcodeScannerTypeHint,
} from "@capacitor/barcode-scanner";
import { Network } from "@capacitor/network";
import RemoteApp from "./remote/RemoteApp";
import { showArcDialog } from "./lib/dialog";
import { store } from "./lib/agents/store";
import { reconnectTransport } from "./lib/transport";
import {
  clearEnvironment,
  environmentLabel,
  guidanceFor,
  loadActiveEnvironmentId,
  loadEnvironments,
  pairWithLink,
  resolveEnvironment,
  saveActiveEnvironmentId,
  type Bootstrap,
  type RemoteRoute,
  type SavedEnvironment,
} from "./connection";

type Screen =
  | { kind: "loading" }
  | { kind: "pair"; cancel: SavedEnvironment | null }
  | {
      kind: "connected";
      environment: SavedEnvironment;
      route: RemoteRoute;
      bootstrap: Bootstrap;
      refreshId: number;
    }
  | {
      kind: "offline";
      environment: SavedEnvironment | null;
      unauthorized: boolean;
    };

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;
  const [environments, setEnvironments] = useState<SavedEnvironment[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const environmentRef = useRef<SavedEnvironment | null>(null);
  const connectedIdRef = useRef("");
  const resolvingRef = useRef(false);
  const refreshRef = useRef(0);

  const connect = async (environment: SavedEnvironment) => {
    environmentRef.current = environment;
    if (resolvingRef.current) return;
    resolvingRef.current = true;
    try {
      const result = await resolveEnvironment(environment);
      if (!result.ok) {
        setError(result.reason);
        setScreen({
          kind: "offline",
          environment,
          unauthorized: result.unauthorized,
        });
        return;
      }
      if (
        connectedIdRef.current &&
        connectedIdRef.current !== result.environment.environmentId
      ) {
        store.reset();
      }
      connectedIdRef.current = result.environment.environmentId;
      environmentRef.current = result.environment;
      setEnvironments((previous) =>
        previous.some(
          (entry) => entry.environmentId === result.environment.environmentId,
        )
          ? previous.map((entry) =>
              entry.environmentId === result.environment.environmentId
                ? result.environment
                : entry,
            )
          : [...previous, result.environment],
      );
      setActiveId(result.environment.environmentId);
      await saveActiveEnvironmentId(result.environment.environmentId);
      const current = screenRef.current;
      if (
        current.kind === "connected" &&
        current.environment.environmentId === result.environment.environmentId &&
        current.route.url === result.route.url
      ) {
        reconnectTransport();
        void store.resync(true);
        setError("");
        return;
      }
      refreshRef.current += 1;
      setError("");
      setScreen({
        kind: "connected",
        environment: result.environment,
        route: result.route,
        bootstrap: result.bootstrap,
        refreshId: refreshRef.current,
      });
    } finally {
      resolvingRef.current = false;
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await loadEnvironments();
      if (cancelled) return;
      setEnvironments(saved);
      if (!saved.length) {
        setScreen({ kind: "pair", cancel: null });
        return;
      }
      const lastId = await loadActiveEnvironmentId();
      if (cancelled) return;
      const target =
        saved.find((entry) => entry.environmentId === lastId) ?? saved[0];
      setActiveId(target.environmentId);
      await connect(target);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (screen.kind !== "loading") return;
    const timer = window.setTimeout(() => {
      setScreen({
        kind: "offline",
        environment: environmentRef.current,
        unauthorized: false,
      });
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [screen.kind]);

  useEffect(() => {
    let disposeApp: (() => void) | undefined;
    let disposeNetwork: (() => void) | undefined;
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive && environmentRef.current) void connect(environmentRef.current);
    }).then((handle) => {
      disposeApp = () => void handle.remove();
    });
    void Network.addListener("networkStatusChange", (status) => {
      if (status.connected && environmentRef.current) {
        void connect(environmentRef.current);
      }
    }).then((handle) => {
      disposeNetwork = () => void handle.remove();
    });
    return () => {
      disposeApp?.();
      disposeNetwork?.();
    };
  }, []);

  const pair = async (input: string) => {
    if (!input.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const environment = await pairWithLink(input);
      setEnvironments(await loadEnvironments());
      await connect(environment);
      setLink("");
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  const scan = async () => {
    if (busy) return;
    setError("");
    try {
      const result = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
        scanInstructions: "Scan the Arc pairing code",
        scanButton: false,
        scanText: "Scan",
        cameraDirection: CapacitorBarcodeScannerCameraDirection.BACK,
        scanOrientation: CapacitorBarcodeScannerScanOrientation.ADAPTIVE,
        cancelButtonAccessibilityLabel: "Cancel scan",
      });
      if (result.ScanResult) await pair(result.ScanResult);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const forget = async (environmentId: string) => {
    await clearEnvironment(environmentId);
    const remaining = await loadEnvironments();
    setEnvironments(remaining);
    environmentRef.current = null;
    connectedIdRef.current = "";
    store.reset();
    setError("");
    const next = remaining[0];
    if (next) {
      setActiveId(next.environmentId);
      await connect(next);
    } else {
      setActiveId(null);
      setScreen({ kind: "pair", cancel: null });
    }
  };

  const confirmForget = async (environmentId?: string) => {
    const choice = await showArcDialog({
      title: "Forget this Arc host?",
      message: "This device will forget its pairing with this host.",
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Forget host", value: "unpair", primary: true, danger: true },
      ],
    });
    if (choice === "unpair") await forget(environmentId ?? activeId ?? "");
  };

  if (screen.kind === "loading") {
    return (
      <main className="onboarding">
        <div className="onboarding-card onboarding-loading" role="status">
          <div className="onboarding-spinner" aria-hidden="true" />
          <h1>Arc</h1>
          <p className="onboarding-note">Connecting to Arc…</p>
        </div>
      </main>
    );
  }

  if (screen.kind === "connected") {
    return (
      <RemoteApp
        key={`${screen.environment.environmentId}:${screen.route.url}:${screen.refreshId}`}
        initialSession={screen.bootstrap}
        hosts={environments.map((environment) => ({
          id: environment.environmentId,
          label: environmentLabel(environment),
          active: environment.environmentId === screen.environment.environmentId,
        }))}
        onSwitchHost={(environmentId) => {
          const target = environments.find(
            (environment) => environment.environmentId === environmentId,
          );
          if (target) void connect(target);
        }}
        onAddHost={() => {
          store.reset();
          setScreen({ kind: "pair", cancel: screen.environment });
        }}
        onConnectionLost={() => {
          const environment = environmentRef.current;
          if (environment) void connect(environment);
        }}
        onDisconnect={() => {
          void forget(screen.environment.environmentId);
        }}
      />
    );
  }

  if (screen.kind === "offline") {
    const guidance = guidanceFor(screen.environment);
    const otherHosts = environments.filter(
      (environment) =>
        environment.environmentId !== screen.environment?.environmentId,
    );
    const pickHost = async () => {
      const choice = await showArcDialog({
        title: "Switch host",
        message: "Choose another Arc host to connect to.",
        buttons: [
          ...otherHosts.map((environment) => ({
            label: environmentLabel(environment),
            value: environment.environmentId,
          })),
          { label: "Cancel", value: "cancel" },
        ],
      });
      const target = otherHosts.find(
        (environment) => environment.environmentId === choice,
      );
      if (target) void connect(target);
    };
    return (
      <main className="onboarding">
        <div className="onboarding-card">
          {guidance.title ? <h2>{guidance.title}</h2> : null}
          <p className="onboarding-note" role="alert">
            {error || guidance.body}
          </p>
          <div className="onboarding-actions">
            {screen.unauthorized ? (
              <button
                type="button"
                className="onboarding-button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setScreen({ kind: "pair", cancel: screen.environment });
                }}
              >
                Scan new QR code
              </button>
            ) : (
              <button
                type="button"
                className="onboarding-button"
                disabled={busy}
                onClick={() => {
                  const environment = screen.environment;
                  if (environment) void connect(environment);
                  else setScreen({ kind: "pair", cancel: null });
                }}
              >
                Retry
              </button>
            )}
            <button
              type="button"
              className="onboarding-button onboarding-button--secondary"
              onClick={() =>
                void confirmForget(screen.environment?.environmentId)
              }
            >
              Forget host
            </button>
            {otherHosts.length === 1 ? (
              <button
                type="button"
                className="onboarding-button onboarding-button--secondary"
                disabled={busy}
                onClick={() => void connect(otherHosts[0])}
              >
                Switch to {environmentLabel(otherHosts[0])}
              </button>
            ) : otherHosts.length > 1 ? (
              <button
                type="button"
                className="onboarding-button onboarding-button--secondary"
                disabled={busy}
                onClick={() => void pickHost()}
              >
                Switch to other host
              </button>
            ) : null}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="onboarding onboarding--pair">
      <p className="onboarding-hint">
        In Arc on your desktop, open Settings → Remote and scan the QR code or
        copy the access link.
      </p>
      <button
        type="button"
        className="onboarding-button"
        disabled={busy}
        onClick={() => void scan()}
      >
        {busy ? "Connecting…" : "Scan QR code"}
      </button>
      <div className="onboarding-divider">
        <span>or</span>
      </div>
      <input
        className="onboarding-input"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        placeholder="Paste Arc access link"
        aria-label="Arc access link"
        value={link}
        onChange={(event) => setLink(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") void pair(link);
        }}
      />
      <button
        type="button"
        className="onboarding-button onboarding-button--secondary"
        disabled={busy || !link.trim()}
        onClick={() => void pair(link)}
      >
        Connect
      </button>
      {screen.cancel ? (
        <button
          type="button"
          className="onboarding-button onboarding-button--secondary"
          disabled={busy}
          onClick={() => void connect(screen.cancel as SavedEnvironment)}
        >
          Cancel
        </button>
      ) : null}
      {error && (
        <p className="onboarding-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );

}
