import { useEffect, useEffectEvent, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { MessagesSquare, Plus, X } from "lucide-react";
import { agentsApi } from "../../lib/agents/api";
import { store, sourceOfId } from "../../lib/agents/store";
import { ensureProjectTrusted } from "../../lib/agents/trust";
import type { IssueChatSeed, OpenInEditor } from "../../lib/agents/types";
import { useAgentsStore } from "../../lib/agents/useAgentsStore";
import { showArcPrompt } from "../../lib/dialog";
import { errorMessage } from "../../lib/errors";
import { Button, IconButton } from "../../ui";
import AddProjectDialog from "./AddProjectDialog";
import AgentConversation from "./AgentConversation";
import AgentSidebar from "./AgentSidebar";
import GithubCloneDialog from "./GithubCloneDialog";
import "./AgentsWorkspace.css";

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 520;

export default function AgentsWorkspace({
  editorWorkspace,
  editorDirtyPaths,
  confirmDirtyFiles,
  onOpenProjectInEditor,
  onRevealProject,
  onSaveAllDirty,
  enabledProviderIds,
  sidebarWidth,
  sidebarHidden,
  onSidebarWidthChange,
  onSidebarHiddenChange,
  stopProviderOnUnmount = true,
  allowOpenInEditor = true,
  allowWorktreeOpen = true,
  addProjectMode = "pick",
  openInEditor = "arc",
  onOpenInEditorChange = () => undefined,
  showSidebarToggle = true,
}: {
  editorWorkspace: string;
  editorDirtyPaths: string[];
  confirmDirtyFiles: boolean;
  onOpenProjectInEditor: (path: string) => void;
  onRevealProject?: (path: string) => void;
  onSaveAllDirty: () => Promise<boolean>;
  enabledProviderIds: string[];
  sidebarWidth: number;
  sidebarHidden: boolean;
  onSidebarWidthChange: (width: number) => void;
  onSidebarHiddenChange: (hidden: boolean) => void;
  stopProviderOnUnmount?: boolean;
  allowOpenInEditor?: boolean;
  allowWorktreeOpen?: boolean;
  addProjectMode?: "pick" | "path";
  openInEditor?: OpenInEditor;
  onOpenInEditorChange?: (editor: OpenInEditor) => void;
  showSidebarToggle?: boolean;
}) {
  const state = useAgentsStore();
  const pageRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [addProjectDialogOpen, setAddProjectDialogOpen] = useState(false);
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const drag = useRef({
    startX: 0,
    startWidth: 0,
    pending: 0,
    collapsed: false,
  });
  const currentSidebarWidth = dragWidth ?? sidebarWidth;
  const collapsedDuringDrag = dragWidth === 0;
  const sidebarOpen = showSidebarToggle
    ? narrow
      ? narrowSidebarOpen
      : !sidebarHidden
    : !sidebarHidden;
  const hideSidebar = () => {
    if (narrow && showSidebarToggle) setNarrowSidebarOpen(false);
    else onSidebarHiddenChange(true);
  };
  const closeNarrowSidebar = () => {
    if (!narrow) return;
    if (showSidebarToggle) setNarrowSidebarOpen(false);
    else onSidebarHiddenChange(true);
  };
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarHidden ? MIN_SIDEBAR_WIDTH : currentSidebarWidth;
    drag.current = { startX, startWidth, pending: startWidth, collapsed: false };
    const onMove = (moveEvent: PointerEvent) => {
      const width = startWidth + moveEvent.clientX - startX;
      drag.current.collapsed = width < MIN_SIDEBAR_WIDTH;
      drag.current.pending = Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.max(MIN_SIDEBAR_WIDTH, width),
      );
      setDragWidth(drag.current.collapsed ? 0 : drag.current.pending);
    };
    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      const { collapsed, pending } = drag.current;
      setDragWidth(null);
      if (collapsed) {
        onSidebarHiddenChange(true);
      } else {
        onSidebarHiddenChange(false);
        onSidebarWidthChange(pending);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };
  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextWidth =
      (sidebarHidden ? MIN_SIDEBAR_WIDTH : currentSidebarWidth) +
      (event.key === "ArrowRight" ? 10 : -10);
    if (nextWidth < MIN_SIDEBAR_WIDTH) {
      onSidebarHiddenChange(true);
      return;
    }
    onSidebarHiddenChange(false);
    onSidebarWidthChange(Math.min(MAX_SIDEBAR_WIDTH, nextWidth));
  };
  useEffect(() => {
    const node = pageRef.current;
    if (!node) return;
    let wasNarrow = false;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      const next = width > 0 && width <= 760;
      if (next === wasNarrow) return;
      wasNarrow = next;
      setNarrow(next);
      if (next) setNarrowSidebarOpen(false);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    void store.ensureLoaded();
  }, []);
  useEffect(() => {
    if (!stopProviderOnUnmount) return;
    return () => {
      void store.stopProvider();
    };
  }, [stopProviderOnUnmount]);
  const localEnabled = state.providers.filter(
    (provider) =>
      !provider.sourceId &&
      !sourceOfId(provider.id) &&
      enabledProviderIds.includes(provider.id),
  );
  const peerProviders = state.providers.filter(
    (provider) => Boolean(provider.sourceId ?? sourceOfId(provider.id)),
  );
  const baseProviders = enabledProviderIds.length
    ? [...localEnabled, ...peerProviders]
    : state.providers;

  const activeProject = state.projects.find(
    (project) => project.id === state.activeProjectId,
  );
  const activeThread = state.threads.find(
    (thread) => thread.id === state.activeThreadId,
  );
  const sourceForDetail = (
    detail: typeof state.detail,
    project: typeof activeProject,
  ) =>
    detail?.sourceId ??
    detail?.thread.sourceId ??
    sourceOfId(detail?.thread.id) ??
    project?.sourceId ??
    sourceOfId(project?.id);
  const providersForSource = (source?: string, providerId?: string) => {
    const scoped = source
      ? state.providers.filter(
          (provider) =>
            provider.sourceId === source ||
            sourceOfId(provider.id) === source ||
            provider.id.startsWith(`peer:${source}:`),
        )
      : baseProviders.filter(
          (provider) =>
            !provider.sourceId &&
            !sourceOfId(provider.id) &&
            (enabledProviderIds.length === 0 ||
              enabledProviderIds.includes(provider.id)),
        );
    if (providerId && !scoped.some((provider) => provider.id === providerId)) {
      const provider = state.providers.find((entry) => entry.id === providerId);
      if (provider) return [...scoped, provider];
    }
    return scoped;
  };
  const statusForSource = (source?: string) => {
    if (!source) return state.status;
    const localId = state.computers.find((computer) => computer.local)?.id;
    if (localId && source === localId) {
      return state.statusBySource[source] ?? state.status;
    }
    return state.statusBySource[source] ?? null;
  };

  const openAddProjectDialog = () => {
    setCloneDialogOpen(false);
    setAddProjectDialogOpen(true);
  };

  const addLocalProject = async () => {
    setAddProjectDialogOpen(false);
    let path: string | undefined;
    if (addProjectMode === "path") {
      path =
        (await showArcPrompt({
          title: "Add project",
          placeholder: "/absolute/path/to/project",
          confirmLabel: "Add",
        })) ?? undefined;
      if (!path) return;
    }
    const project = await store.addProject(path);
    if (project) await ensureProjectTrusted(project);
  };

  const openGithubClone = () => {
    setAddProjectDialogOpen(false);
    window.setTimeout(() => setCloneDialogOpen(true), 0);
  };

  const openInEditorPath = async (path: string, editor: OpenInEditor) => {
    if (editor === "arc") {
      onOpenProjectInEditor(path);
      return;
    }
    try {
      await agentsApi.openProjectInEditor(path, editor);
    } catch (cause) {
      store.setError(errorMessage(cause));
    }
  };

  const createThreadFor = async (
    projectId: string,
  ): Promise<string | null> => {
    const project = state.projects.find((entry) => entry.id === projectId);
    if (project && !(await ensureProjectTrusted(project))) return null;
    const draft = state.threads.find(
      (thread) =>
        thread.projectId === projectId &&
        !thread.archivedAt &&
        !thread.hasMessages,
    );
    let threadId: string | null = null;
    if (draft) {
      threadId = draft.id;
      if (
        !(
          state.activeProjectId === projectId &&
          state.activeThreadId === draft.id &&
          state.detail?.thread.id === draft.id
        )
      ) {
        await store.openThreadForProject(projectId, draft.id);
      }
    } else {
      const source = project?.sourceId ?? sourceOfId(projectId);
      if (
        source &&
        !state.providers.some(
          (provider) => provider.sourceId === source || sourceOfId(provider.id) === source,
        )
      ) {
        await store.loadSourceProviders(source);
      }
      const latest = store.getSnapshot();
      const scoped = source
        ? latest.providers.filter(
            (provider) => provider.sourceId === source || sourceOfId(provider.id) === source,
          )
        : latest.providers.filter((provider) => {
            if (provider.sourceId || sourceOfId(provider.id)) return false;
            return enabledProviderIds.length === 0 || enabledProviderIds.includes(provider.id);
          });
      const provider =
        scoped.find((entry) => entry.id === latest.statusBySource[source ?? ""]?.instanceId) ??
        scoped[0];
      if (!provider) {
        store.setError("Enable a chat provider in Arc on that computer.");
        return null;
      }
      threadId = await store.createThreadFor(projectId, provider.id);
    }
    if (narrow) closeNarrowSidebar();
    return threadId;
  };

  const startSeededChat = useEffectEvent(async (seed: IssueChatSeed) => {
    await store.ensureLoaded();
    const threadId = await createThreadFor(seed.projectId);
    if (!threadId) return;
    store.setComposerSeed({
      threadId,
      text: seed.prompt,
      autoSend: seed.autoSend,
    });
  });

  useEffect(() => {
    if (!state.chatSeed) return;
    const seed = store.takeChatSeed();
    if (seed) void startSeededChat(seed);
  }, [state.chatSeed]);

  const conversationSource = state.detail
    ? sourceForDetail(state.detail, activeProject)
    : undefined;
  const conversationProviders = state.detail
    ? providersForSource(conversationSource, state.detail.thread.providerInstanceId)
    : [];
  const conversationStatus = statusForSource(conversationSource);

  return (
    <main ref={pageRef} className="agents-workspace-page agents-workspace-embedded">
      {state.error ? (
        <div className="agents-error" role="alert">
          <span>{state.error}</span>
          <IconButton
            label="Dismiss error"
            onClick={() => store.clearError()}
          >
            <X size={14} />
          </IconButton>
        </div>
      ) : null}

      <div
        className={`agents-workspace-body ${sidebarOpen ? "" : "agents-workspace-body-sidebar-hidden"}`}
        style={{ "--agents-sidebar-width": `${currentSidebarWidth}px` } as CSSProperties}
      >
        {narrow && sidebarOpen && !collapsedDuringDrag ? (
          <div
            className="agents-scrim"
            aria-hidden="true"
            onClick={hideSidebar}
          />
        ) : null}
        {sidebarOpen && !collapsedDuringDrag ? (
          <AgentSidebar
            computers={state.computers}
            projects={state.projects}
            threads={state.threads}
            providers={state.providers}
            activeProjectId={state.activeProjectId}
            activeThreadId={state.activeThreadId}
            activeSubagentId={state.activeSubagentId}
            onOpenSubagent={(subagentId) => {
              void store.openSubagent(subagentId);
              closeNarrowSidebar();
            }}
            onAddProject={openAddProjectDialog}
            onSelectProject={(projectId) => {
              void store.selectProject(projectId);
              closeNarrowSidebar();
            }}
            onRemoveProject={(projectId) => void store.removeProject(projectId)}
            onOpenProjectInEditor={(path, editor) =>
              void openInEditorPath(path, editor)
            }
            onRevealProject={onRevealProject}
            allowWorktreeOpen={allowWorktreeOpen}
            onNewThread={(projectId) => void createThreadFor(projectId)}
            openInEditor={openInEditor}
            onOpenThread={(threadId) => {
              void store.openThread(threadId);
              closeNarrowSidebar();
            }}
            onDeleteThread={(threadId) => void store.deleteThread(threadId)}
            onRenameThread={(threadId, title) =>
              void store.renameThread(threadId, title)
            }
            onArchiveThread={(threadId, archived) =>
              void store.archiveThread(threadId, archived)
            }
            showHide={false}
          />
        ) : null}
        {!narrow && (
          <div
            className={`agents-sidebar-resizer ${sidebarOpen ? "" : "collapsed"}`}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize projects and chats panel"
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={MAX_SIDEBAR_WIDTH}
            aria-valuenow={currentSidebarWidth}
            onPointerDown={beginResize}
            onKeyDown={resizeWithKeyboard}
          />
        )}
        {state.detail && activeThread && activeProject ? (
          <AgentConversation
            key={state.detail.thread.id}
            detail={state.detail}
            subagentDetail={state.subagentDetail}
            onCloseSubagent={() => store.closeSubagent()}
            project={activeProject}
            projectName={activeProject.name}
            projectPath={activeProject.path}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={
              showSidebarToggle
                ? () => {
                    if (narrow) {
                      setNarrowSidebarOpen(sidebarOpen ? false : true);
                    } else {
                      onSidebarHiddenChange(sidebarOpen);
                    }
                  }
                : undefined
            }
            openInEditor={openInEditor}
            onOpenInEditorChange={onOpenInEditorChange}
            onOpenInEditor={(editor, path) => void openInEditorPath(path, editor)}
            allowWorktreeOpen={allowWorktreeOpen}
            editors={
              allowOpenInEditor
                ? ["arc", "vscode", "cursor", "zed"]
                : ["vscode", "cursor", "zed"]
            }
            providers={conversationProviders}
            status={conversationStatus}
            modelsByProvider={state.modelsByProvider}
            catalogs={state.catalogs}
            editorWorkspace={editorWorkspace}
            dirtyPaths={editorDirtyPaths}
            confirmDirtyFiles={confirmDirtyFiles}
            onSaveAllDirty={onSaveAllDirty}
            seed={state.composerSeed}
          />
        ) : !baseProviders.length ? (
          <section className="agents-empty-conversation">
            <MessagesSquare size={32} />
            <h2>Enable a provider</h2>
            <p>Enable an AI provider in Settings before starting a chat.</p>
          </section>
        ) : !activeProject ? (
          <section className="agents-empty-conversation">
            <MessagesSquare size={32} />
            <h2>Add a project to begin</h2>
            <p>
              Chats are stored by Arc in app data. Skills and MCP configuration
              stay provider-native. Arc does not sandbox the agent.
            </p>
            <Button
              variant="primary"
              onClick={openAddProjectDialog}
            >
              <Plus size={16} />
              Add a project
            </Button>
          </section>
        ) : null}
      </div>
      {addProjectDialogOpen ? (
        <AddProjectDialog
          onLocal={() => void addLocalProject()}
          onGithub={openGithubClone}
          onClose={() => setAddProjectDialogOpen(false)}
        />
      ) : null}
      {cloneDialogOpen ? (
        <GithubCloneDialog onClose={() => setCloneDialogOpen(false)} />
      ) : null}
    </main>
  );
}
