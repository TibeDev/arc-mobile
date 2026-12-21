import { useEffect, useMemo, useRef, useState } from "react";
import { CircleDot, FolderTree, MessagesSquare, PanelLeft, Pencil, Settings } from "lucide-react";
import AgentsWorkspace from "../components/agents/AgentsWorkspace";
import { createMobileSpeechAdapter, SpeechToTextProvider } from "../components/agents/speech";
import IssuesPanel from "../components/IssuesPanel";
import type { IssuesHost } from "../components/IssuesPanel";
import { showArcDialog } from "../lib/dialog";
import { errorMessage } from "../lib/errors";
import { basename } from "../lib/paths";
import { registerBackHandler } from "../lib/back";
import { agentsApi } from "../lib/agents/api";
import { store } from "../lib/agents/store";
import { useAgentsStore } from "../lib/agents/useAgentsStore";
import type { IssueChatSeed, OpenInEditor } from "../lib/agents/types";
import { closeTransport, listen, setTransport } from "../lib/transport";
import { createWebSocketTransport } from "./transport";
import type { Bootstrap } from "./session";
import { activeBase, apiUrl, authHeaders } from "../connection";
import {
  agentNotificationsEnabled,
  agentNotificationsSupported,
  disableAgentNotifications,
  enableAgentNotifications,
  watchAgentNotifications,
} from "../lib/agentNotifications";
import FileBrowser from "./files/FileBrowser";

const focusOnMount = (node: HTMLInputElement | null) => node?.focus();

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
  const speechEnabled = session.speechToText?.enabled === true;
  const speechAdapter = useMemo(
    () => (speechEnabled ? createMobileSpeechAdapter() : undefined),
    [speechEnabled],
  );
  const [tab, setTab] = useState<"files" | "agents" | "issues" | "settings">(
    "agents",
  );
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
  const [notificationEnabled, setNotificationEnabled] = useState(
    agentNotificationsEnabled,
  );
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationError, setNotificationError] = useState("");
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
    if (store.getSnapshot().loaded) void store.resync(true);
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
      void store.resync(true);
    }
  }, [connection]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    void listen("remote://reconnected", () => {
      void store.resync(true);
    }).then((next) => {
      dispose = next;
    });
    return () => dispose?.();
  }, [session]);

  useEffect(() => {
    const resync = () => {
      if (document.visibilityState === "visible") void store.resync(true);
    };
    window.addEventListener("focus", resync);
    document.addEventListener("visibilitychange", resync);
    return () => {
      window.removeEventListener("focus", resync);
      document.removeEventListener("visibilitychange", resync);
    };
  }, []);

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

  const toggleAgentNotifications = async () => {
    if (notificationBusy) return;
    setNotificationError("");
    if (notificationEnabled) {
      disableAgentNotifications();
      setNotificationEnabled(false);
      return;
    }
    setNotificationBusy(true);
    try {
      await enableAgentNotifications();
      setNotificationEnabled(true);
    } catch (cause) {
      setNotificationError(errorMessage(cause));
    } finally {
      setNotificationBusy(false);
    }
  };

  useEffect(() => {
    let disposed = false;
    let dispose: (() => void) | undefined;
    void watchAgentNotifications({
      threadTitle: (threadId) =>
        store.getSnapshot().threads.find((thread) => thread.id === threadId)
          ?.title,
      onOpen: (threadId) => {
        setTab("agents");
        setSidebarHidden(true);
        void store.openThread(threadId);
      },
    }).then((next) => {
      if (disposed) next();
      else dispose = next;
    });
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [session]);

  const pending = state.threads.reduce(
    (total, thread) =>
      total + (thread.pendingApprovals ?? 0) + (thread.pendingQuestions ?? 0),
    0,
  );

  const panelOpen = tab === "agents" && !sidebarHidden;
  const chatActive = tab === "agents" && sidebarHidden;

  const activeProject = state.projects.find(
    (project) => project.id === state.activeProjectId,
  );
  const activeThread = state.threads.find(
    (thread) => thread.id === state.activeThreadId,
  );
  const workspaceName = basename(session.workspace ?? "");
  const title =
    tab === "settings"
      ? "Settings"
      : tab === "issues"
        ? "Issues"
        : tab === "files"
          ? workspaceName || "Files"
          : activeThread?.title || activeProject?.name || "Arc";
  const subtitle =
    tab === "settings"
      ? "Settings"
      : tab === "issues"
        ? "Issues"
        : tab === "files"
          ? "Files"
          : activeThread
            ? activeProject?.name || "Chat"
            : "Chat";

  const showAgents = () => {
    setTab("agents");
    setSidebarHidden(true);
  };

  const showFiles = () => {
    setTab("files");
    setSidebarHidden(true);
  };

  const agentsHost: IssuesHost = {
    openExternalUrl: (url: string) => {
      window.open(url, "_blank", "noopener,noreferrer");
    },
    cloneProject: async (repo: string) => {
      const project = await agentsApi.githubCloneProject(repo);
      await store.refreshProjects();
      await store.selectProject(project.id);
      return project;
    },
  };

  const showIssues = () => {
    setTab("issues");
    setSidebarHidden(true);
  };

  const startIssueChat = (seed: IssueChatSeed) => {
    store.queueChatSeed(seed);
    showAgents();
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
              ref={focusOnMount}
              className="remote-topbar-rename"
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
      <main className="remote-main">
        {tab === "files" ? (
          <FileBrowser workspace={session.workspace} />
        ) : tab === "issues" ? (
          <IssuesPanel
            workspace={session.workspace ?? ""}
            onStartChat={startIssueChat}
            host={agentsHost}
          />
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
                    onClick={() => void toggleAgentNotifications()}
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
                  {notificationError && (
                    <p className="remote-error">{notificationError}</p>
                  )}
                </>
              ) : (
                <p className="remote-note">
                  Agent notifications are available in the mobile app.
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
          <SpeechToTextProvider value={speechAdapter}>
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
          </SpeechToTextProvider>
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
          className={`remote-nav-item ${tab === "issues" ? "active" : ""}`}
          onClick={showIssues}
          aria-label="Issues"
          aria-current={tab === "issues" ? "page" : undefined}
        >
          <CircleDot size={20} />
          <span>Issues</span>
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
