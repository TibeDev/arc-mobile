import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import {
  BarcodeFormat,
  BarcodeScanner,
  GoogleBarcodeScannerModuleInstallState,
} from "@capacitor-mlkit/barcode-scanning";
import { Network } from "@capacitor/network";
import RemoteApp from "./remote/RemoteApp";
import { showArcDialog } from "./lib/dialog";
import { store } from "./lib/agents/store";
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
  | { kind: "offline"; environment: SavedEnvironment | null };

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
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
        setScreen({ kind: "offline", environment });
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
      setScreen({ kind: "offline", environment: environmentRef.current });
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [screen.kind]);

  useEffect(() => {
    let disposeApp: (() => void) | undefined;
    let disposeNetwork: (() => void) | undefined;
    let disposeRestored: (() => void) | undefined;
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive && environmentRef.current) void connect(environmentRef.current);
    }).then((handle) => {
      disposeApp = () => void handle.remove();
    });
    void CapacitorApp.addListener("appRestoredResult", (event) => {
      if (event.pluginId !== "BarcodeScanner" || event.methodName !== "scan") {
        return;
      }
      if (!event.success) {
        const message = event.error?.message ?? "";
        if (!/cancel/i.test(message)) setError(message || "Scan failed.");
        return;
      }
      const barcodes = (
        event.data as
          | { barcodes?: Array<{ rawValue?: string; displayValue?: string }> }
          | undefined
      )?.barcodes;
      const value = barcodes?.[0]?.rawValue ?? barcodes?.[0]?.displayValue;
      if (value) void pair(value);
    }).then((handle) => {
      disposeRestored = () => void handle.remove();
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
      disposeRestored?.();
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
      if (Capacitor.getPlatform() === "android") {
        const { available } =
          await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
        if (!available) {
          await new Promise<void>((resolve, reject) => {
            let handle: { remove: () => Promise<void> } | undefined;
            let settled = false;
            const finish = (cause?: unknown) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              void handle?.remove();
              if (cause) reject(cause);
              else resolve();
            };
            const timer = window.setTimeout(
              () =>
                finish(
                  new Error("Timed out installing the Google Barcode Scanner."),
                ),
              120000,
            );
            void BarcodeScanner.addListener(
              "googleBarcodeScannerModuleInstallProgress",
              (event) => {
                if (
                  event.state ===
                  GoogleBarcodeScannerModuleInstallState.COMPLETED
                ) {
                  finish();
                } else if (
                  event.state ===
                    GoogleBarcodeScannerModuleInstallState.FAILED ||
                  event.state ===
                    GoogleBarcodeScannerModuleInstallState.CANCELED
                ) {
                  finish(
                    new Error("Google Barcode Scanner module install failed."),
                  );
                }
              },
            ).then((listener) => {
              handle = listener;
              if (settled) {
                void listener.remove();
                return;
              }
              void BarcodeScanner.installGoogleBarcodeScannerModule().catch(
                finish,
              );
            }).catch(finish);
          });
        }
      }
      const result = await BarcodeScanner.scan({
        formats: [BarcodeFormat.QrCode],
        autoZoom: true,
      });
      const value =
        result.barcodes[0]?.rawValue ?? result.barcodes[0]?.displayValue;
      if (value) await pair(value);
    } catch (cause) {
      const message = messageOf(cause);
      if (!/cancel/i.test(message)) setError(message);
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
