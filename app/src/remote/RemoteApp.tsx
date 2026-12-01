import { useEffect, useMemo, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { FolderTree, MessagesSquare, PanelLeft, Pencil, Settings } from "lucide-react";
import AgentsWorkspace from "../components/agents/AgentsWorkspace";
import { showArcDialog } from "../lib/dialog";
import { registerBackHandler } from "../lib/back";
import { store } from "../lib/agents/store";
import { useAgentsStore } from "../lib/agents/useAgentsStore";
import type { OpenInEditor } from "../lib/agents/types";
import { closeTransport, listen, setTransport } from "../lib/transport";
import { createWebSocketTransport } from "./transport";
import type { Bootstrap } from "./session";
import { activeBase, activeCredential, apiUrl, authHeaders } from "../connection";
import {
  AgentNotifications,
  agentNotificationsSupported,
  type AgentNotificationStatus,
} from "../lib/agentNotifications";
import FileBrowser from "./files/FileBrowser";

export default function RemoteApp({
  initialSession,
  hosts,
  onSwitchHost,
  onAddHost,
  onConnectionLost,
  onDisconnect,
}: {
  initialSession: Bootstrap;
  hosts: { id: string; label: string; active: boolean }[];
  onSwitchHost: (environmentId: string) => void;
  onAddHost: () => void;
  onConnectionLost?: () => void;
  onDisconnect: () => void;
}) {
  const session = initialSession;
  const [tab, setTab] = useState<"files" | "agents" | "settings">("agents");
  const [connection, setConnection] = useState<"open" | "closed">("open");
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [sidebarHidden, setSidebarHidden] = useState(true);
  const [openInEditor, setOpenInEditor] = useState<OpenInEditor>(() => {
    const saved = localStorage.getItem("arc.remote.agentOpenInEditor");
    return saved === "vscode" || saved === "cursor" || saved === "zed"
      ? saved
      : "vscode";
  });
  const [disconnecting, setDisconnecting] = useState(false);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationStatus, setNotificationStatus] =
    useState<AgentNotificationStatus | null>(null);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const [appActive, setAppActive] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const renameCancelRef = useRef(false);
  const wasClosed = useRef(false);
  const transportRef = useRef<ReturnType<typeof createWebSocketTransport> | null>(
    null,
  );
  const state = useAgentsStore();

  if (!transportRef.current) {
    transportRef.current = createWebSocketTransport(setConnection);
    setTransport(transportRef.current);
  }

  useEffect(() => {
    localStorage.setItem("arc.remote.agentOpenInEditor", openInEditor);
  }, [openInEditor]);

  useEffect(() => {
    const transport = transportRef.current;
    return () => transport?.close?.();
  }, []);

  useEffect(() => {
    const update = () => {
      const viewport = window.visualViewport;
      // Ignore pinch-zoom changes; only the keyboard should shrink the shell.
      const height =
        viewport && viewport.scale <= 1.01
          ? viewport.height
          : window.innerHeight;
      document.documentElement.style.setProperty(
        "--app-vh",
        `${Math.round(height)}px`,
      );
    };
    update();
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    return registerBackHandler(() => {
      if (state.activeSubagentId) {
        store.closeSubagent();
        return true;
      }
      if (tab === "settings") {
        setTab("agents");
        return true;
      }
      if (tab === "agents" && !sidebarHidden) {
        setSidebarHidden(true);
        return true;
      }
      return false;
    });
  }, [tab, sidebarHidden, state.activeSubagentId]);

  useEffect(() => {
    if (connection !== "closed") return;
    const timer = window.setTimeout(() => onConnectionLost?.(), 4000);
    return () => window.clearTimeout(timer);
  }, [connection, onConnectionLost]);

  useEffect(() => {
    if (connection === "closed") wasClosed.current = true;
    if (connection === "open" && wasClosed.current) {
      wasClosed.current = false;
      void store.refreshProjects();
      void store.refreshThreads();
      const active = store.getSnapshot().activeThreadId;
      if (active) void store.openThread(active);
    }
  }, [connection]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    void listen("remote://reconnected", () => {
      void store.refreshProjects();
      void store.refreshThreads();
      const active = store.getSnapshot().activeThreadId;
      if (active) void store.openThread(active);
    }).then((next) => {
      dispose = next;
    });
    return () => dispose?.();
  }, [session]);

  const enabledProviderIds = useMemo(() => {
    const providers = state.providers.length
      ? state.providers
      : session.providers;
    return providers.map((provider) => provider.id);
  }, [state.providers, session]);

  const currentRoute = useMemo(() => {
    const base = activeBase();
    return (
      session.routes.find((route) => {
        try {
          return new URL(route.url).host === new URL(base).host;
        } catch {
          return false;
        }
      }) ?? null
    );
  }, [session]);

  const insecureTailscale = Boolean(
    currentRoute && currentRoute.kind === "tailscale" && !currentRoute.secure,
  );

  const notificationRoutes = useMemo(() => {
    const seen = new Set<string>();
    return [activeBase(), ...session.routes.map((route) => route.url)]
      .map((route) => route.trim().replace(/\/+$/, ""))
      .filter((route) => {
        if (!route || seen.has(route.toLowerCase())) return false;
        seen.add(route.toLowerCase());
        return true;
      });
  }, [session]);

  const openNotificationThread = (threadId: string) => {
    if (!threadId) return;
    setTab("agents");
    setSidebarHidden(true);
    void store.openThread(threadId);
  };

  const startAgentNotifications = async () => {
    const credential = activeCredential();
    if (!credential) throw new Error("Connect to an Arc host first.");
    await AgentNotifications.start({
      environmentId: session.environmentId,
      environmentLabel: currentRoute?.host ?? "Arc host",
      routes: notificationRoutes,
      credential,
    });
  };

  const enableAgentNotifications = async () => {
    if (notificationBusy) return;
    setNotificationError("");
    setNotificationBusy(true);
    try {
      const permission = await AgentNotifications.requestNotifications();
      if (!permission.granted) {
        setNotificationError(
          "Android notification permission was not granted. Enable notifications for Arc in system settings.",
        );
        return;
      }
      const status = await AgentNotifications.status();
      if (status.batteryOptimized) {
        const choice = await showArcDialog({
          title: "Run Arc in the background?",
          message:
            "Android may pause the connection. Allow Arc to run in the background?",
          buttons: [
            { label: "Not now", value: "later" },
            { label: "Open settings", value: "settings", primary: true },
          ],
        });
        if (choice === "settings") await AgentNotifications.openBatterySettings();
      }
      await startAgentNotifications();
      setNotificationStatus(await AgentNotifications.status());
      setNotificationEnabled(true);
    } catch (cause) {
      setNotificationError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setNotificationBusy(false);
    }
  };

  const disableAgentNotifications = async () => {
    if (notificationBusy) return;
    setNotificationError("");
    setNotificationBusy(true);
    try {
      await AgentNotifications.stop();
      setNotificationEnabled(false);
      setNotificationStatus(await AgentNotifications.status());
    } catch (cause) {
      setNotificationError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setNotificationBusy(false);
    }
  };

  useEffect(() => {
    if (!agentNotificationsSupported()) return;
    let disposed = false;
    const handles: { remove: () => Promise<void> }[] = [];
    void (async () => {
      const status = await AgentNotifications.status();
      if (disposed) return;
      setNotificationStatus(status);
      setNotificationEnabled(status.enabled);
      const launchThread = await AgentNotifications.consumeLaunchThread();
      if (!disposed) openNotificationThread(launchThread ?? "");
      if (
        status.enabled &&
        status.environmentId &&
        status.environmentId !== session.environmentId
      ) {
        const choice = await showArcDialog({
          title: "Move notifications?",
          message:
            "Agent notifications are on for another Arc host. Move the background connection to this one?",
          buttons: [
            { label: "Turn off", value: "off" },
            { label: "Move here", value: "move", primary: true },
          ],
        });
        if (disposed) return;
        if (choice === "move") {
          try {
            await AgentNotifications.stop();
            await startAgentNotifications();
            setNotificationEnabled(true);
            setNotificationStatus(await AgentNotifications.status());
          } catch (cause) {
            setNotificationError(
              cause instanceof Error ? cause.message : String(cause),
            );
          }
        } else {
          await AgentNotifications.stop();
          setNotificationEnabled(false);
        }
      } else if (status.enabled && !status.connected) {
        try {
          await startAgentNotifications();
          setNotificationStatus(await AgentNotifications.status());
        } catch (cause) {
          setNotificationError(
            cause instanceof Error ? cause.message : String(cause),
          );
        }
      }
    })().catch((cause: unknown) => {
      if (!disposed) {
        setNotificationError(
          cause instanceof Error ? cause.message : String(cause),
        );
      }
    });
    void AgentNotifications.onNotificationAction(openNotificationThread).then(
      (handle) => handles.push(handle),
    );
    void AgentNotifications.onConnection((next) =>
      setNotificationStatus((previous) =>
        previous
          ? { ...previous, connected: next.connected, route: next.route }
          : previous,
      ),
    ).then((handle) => handles.push(handle));
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      setAppActive(isActive);
      if (isActive) {
        void AgentNotifications.consumeLaunchThread().then((threadId) =>
          openNotificationThread(threadId ?? ""),
        );
      }
    }).then((handle) => handles.push(handle));
    return () => {
      disposed = true;
      for (const handle of handles) void handle.remove();
    };
  }, [session.environmentId]);

  useEffect(() => {
    if (!agentNotificationsSupported()) return;
    void AgentNotifications.setForeground({
      foreground: appActive,
      activeThreadId:
        appActive && tab === "agents" ? (state.activeThreadId ?? null) : null,
    }).catch(() => undefined);
  }, [appActive, tab, state.activeThreadId]);

  const pending =
    (state.detail?.approvals.filter((approval) => !approval.decision).length ??
      0) +
    (state.detail?.questions.filter((question) => question.status === "pending")
      .length ?? 0);

  const panelOpen = tab === "agents" && !sidebarHidden;
  const chatActive = tab === "agents" && sidebarHidden;

  const activeProject = state.projects.find(
    (project) => project.id === state.activeProjectId,
  );
  const activeThread = state.threads.find(
    (thread) => thread.id === state.activeThreadId,
  );
  const workspaceName =
    session.workspace?.split(/[\\/]/).filter(Boolean).pop() ?? "";
  const title =
    tab === "settings"
      ? "Settings"
      : tab === "files"
        ? workspaceName || "Files"
        : activeThread?.title || activeProject?.name || "Arc";
  const subtitle =
    tab === "settings"
      ? "Settings"
      : tab === "files"
        ? "Files"
        : activeThread
          ? activeProject?.name || "Chat"
          : "Chat";

  const notificationStatusText = !agentNotificationsSupported()
    ? "Available in the Android app."
    : !notificationEnabled
      ? "Off"
      : notificationStatus?.lastError
        ? `${notificationStatus.lastError}. Open Arc to reconnect.`
        : notificationStatus?.connected
          ? `Connected${notificationStatus.route ? ` · ${notificationStatus.route}` : ""}`
          : "Waiting for Arc";

  const showAgents = () => {
    setTab("agents");
    setSidebarHidden(true);
  };

  const showFiles = () => {
    setTab("files");
    setSidebarHidden(true);
  };

  const showSettings = () => {
    setTab("settings");
    setSidebarHidden(true);
  };

  const toggleChats = () => {
    if (tab !== "agents") {
      setTab("agents");
      setSidebarHidden(false);
      return;
    }
    setSidebarHidden((hidden) => !hidden);
  };

  const disconnect = async () => {
    if (disconnecting) return;
    setDisconnecting(true);
    try {
      await fetch(apiUrl("/api/logout"), {
        method: "POST",
        headers: { ...authHeaders(), "x-arc-csrf": session.csrfToken },
        signal: AbortSignal.timeout(2500),
      });
    } catch {
      // Leave the local credential cleared even when the desktop is offline.
    } finally {
      if (notificationEnabled) {
        try {
          await AgentNotifications.stop();
        } catch {
          // The host is already being forgotten.
        }
      }
      closeTransport();
      onDisconnect();
    }
  };

  const confirmDisconnect = async () => {
    const choice = await showArcDialog({
      title: "Forget this Arc host?",
      message: "This device will forget its pairing with this host.",
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Forget host", value: "disconnect", primary: true, danger: true },
      ],
    });
    if (choice === "disconnect") void disconnect();
  };

  const startRenameThread = () => {
    if (!activeThread) return;
    renameCancelRef.current = false;
    setRenameValue(activeThread.title);
    setRenaming(true);
  };

  const commitRenameThread = () => {
    if (renameCancelRef.current) {
      renameCancelRef.current = false;
      setRenaming(false);
      return;
    }
    const title = renameValue.trim();
    const thread = activeThread;
    setRenaming(false);
    if (thread && title && title !== thread.title) {
      void store.renameThread(thread.id, title);
    }
  };

  const cancelRenameThread = () => {
    renameCancelRef.current = true;
    setRenaming(false);
  };

  useEffect(() => {
    setRenaming(false);
    renameCancelRef.current = false;
  }, [activeThread?.id]);

  return (
    <div className="remote-shell">
      <p className="remote-sr-only" aria-live="polite">
        {title}, {subtitle}
      </p>
      <header className="remote-topbar">
        <div className="remote-topbar-text">
          {renaming && activeThread ? (
            <input
              className="remote-topbar-rename"
              autoFocus
              value={renameValue}
              aria-label="Chat name"
              enterKeyHint="done"
              onChange={(event) => setRenameValue(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={commitRenameThread}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  cancelRenameThread();
                }
              }}
            />
          ) : (
            <h1 className="remote-topbar-title">{title}</h1>
          )}
        </div>
        {tab === "agents" && activeThread && !renaming ? (
          <button
            type="button"
            className="remote-topbar-action"
            aria-label="Rename chat"
            title="Rename chat"
            onClick={startRenameThread}
          >
            <Pencil size={18} />
          </button>
        ) : null}
      </header>
      {connection === "closed" && (
        <div className="remote-banner" role="status">
          Reconnecting to Arc…
        </div>
      )}
      {insecureTailscale && (
        <div className="remote-banner" role="status">
          HTTPS is recommended for full browser features on Tailscale.
        </div>
      )}
      <main className="remote-main">
        {tab === "files" ? (
          <FileBrowser workspace={session.workspace} />
        ) : tab === "settings" ? (
          <section className="remote-settings remote-settings-page">
            <div className="remote-settings-section">
              <h2>Hosts</h2>
              <div className="remote-settings-hosts">
                {hosts.map((host) => (
                  <button
                    key={host.id}
                    type="button"
                    className={`remote-host-row ${host.active ? "active" : ""}`}
                    disabled={host.active}
                    onClick={() => onSwitchHost(host.id)}
                  >
                    <span>{host.label}</span>
                    <span>{host.active ? "Current" : "Switch"}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="remote-host-row remote-host-add"
                  onClick={onAddHost}
                >
                  <span>Add another Arc host</span>
                  <span>Pair</span>
                </button>
              </div>
            </div>
            <div className="remote-settings-section">
              <h2>Connection</h2>
              <dl className="remote-settings-list">
                <div className="remote-settings-row">
                  <dt>Device</dt>
                  <dd>Paired with Arc {session.version}</dd>
                </div>
                <div className="remote-settings-row">
                  <dt>Connection</dt>
                  <dd>
                    {currentRoute?.label ?? "Unknown route"} ·{" "}
                    {activeBase() || "Not connected"}
                  </dd>
                </div>
                <div className="remote-settings-row">
                  <dt>Workspace</dt>
                  <dd>{session.workspace ?? "No folder open"}</dd>
                </div>
                <div className="remote-settings-row">
                  <dt>Provider</dt>
                  <dd>
                    {state.status
                      ? `${state.status.driver} · ${state.status.running ? "running" : "stopped"}`
                      : "Not started"}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="remote-settings-section">
              <h2>Agent notifications</h2>
              {agentNotificationsSupported() ? (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationEnabled}
                    className={`remote-host-row ${notificationEnabled ? "active" : ""}`}
                    disabled={notificationBusy}
                    onClick={() =>
                      notificationEnabled
                        ? void disableAgentNotifications()
                        : void enableAgentNotifications()
                    }
                  >
                    <span>Notify when a chat finishes</span>
                    <span>
                      {notificationBusy
                        ? "Working…"
                        : notificationEnabled
                          ? "On"
                          : "Off"}
                    </span>
                  </button>
                  <p className="remote-note">{notificationStatusText}</p>
                  <p className="remote-note">
                    Keeps a background connection to Arc on your computer.
                    Android shows a permanent notification. Requires Arc to be
                    running and reachable (same Wi-Fi or Tailscale).
                  </p>
                  {notificationEnabled && notificationStatus?.batteryOptimized ? (
                    <button
                      type="button"
                      className="remote-host-row"
                      onClick={() => void AgentNotifications.openBatterySettings()}
                    >
                      <span>Allow background running</span>
                      <span>Open settings</span>
                    </button>
                  ) : null}
                  {notificationError && (
                    <p className="remote-error">{notificationError}</p>
                  )}
                </>
              ) : (
                <p className="remote-note">
                  Agent notifications are available in the Android app.
                </p>
              )}
            </div>
            <button
              type="button"
              className="remote-settings-danger"
              disabled={disconnecting}
              onClick={() => void confirmDisconnect()}
            >
              Forget this Arc host
            </button>
          </section>
        ) : (
          <AgentsWorkspace
            editorWorkspace={session.workspace ?? ""}
            editorDirtyPaths={[]}
            confirmDirtyFiles={false}
            onSaveAllDirty={async () => true}
            enabledProviderIds={enabledProviderIds}
            sidebarWidth={sidebarWidth}
            sidebarHidden={sidebarHidden}
            onSidebarWidthChange={setSidebarWidth}
            onSidebarHiddenChange={setSidebarHidden}
            onOpenProjectInEditor={() => undefined}
            openInEditor={openInEditor}
            onOpenInEditorChange={setOpenInEditor}
            allowOpenInEditor={false}
            allowWorktreeOpen={false}
            showSidebarToggle={false}
            stopProviderOnUnmount={false}
            addProjectMode="path"
          />
        )}
      </main>
      <nav className="remote-bottom-nav" aria-label="Arc navigation">
        <button
          type="button"
          className={`remote-nav-item ${panelOpen ? "active" : ""}`}
          onClick={toggleChats}
          aria-label="Projects"
          aria-expanded={panelOpen}
          aria-current={panelOpen ? "page" : undefined}
        >
          <PanelLeft size={20} />
          <span>Projects</span>
        </button>
        <button
          type="button"
          className={`remote-nav-item ${chatActive ? "active" : ""}`}
          onClick={showAgents}
          aria-label={pending ? `Chat, ${pending} pending` : "Chat"}
          aria-current={chatActive ? "page" : undefined}
        >
          <MessagesSquare size={20} />
          <span>Chat</span>
          {pending > 0 && (
            <span className="remote-nav-badge" aria-hidden="true">
              {pending}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`remote-nav-item ${tab === "files" ? "active" : ""}`}
          onClick={showFiles}
          aria-current={tab === "files" ? "page" : undefined}
        >
          <FolderTree size={20} />
          <span>Files</span>
        </button>
        <button
          type="button"
          className={`remote-nav-item ${tab === "settings" ? "active" : ""}`}
          onClick={showSettings}
          aria-label="Settings"
          aria-current={tab === "settings" ? "page" : undefined}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}
