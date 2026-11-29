import { useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { MessagesSquare, Plus, X } from "lucide-react";
import { store } from "../../lib/agents/store";
import { ensureProjectTrusted } from "../../lib/agents/trust";
import type { OpenInEditor } from "../../lib/agents/types";
import { useAgentsStore } from "../../lib/agents/useAgentsStore";
import { showArcPrompt } from "../../lib/dialog";
import "../../styles/controls.css";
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
  onSaveAllDirty,
  enabledProviderIds,
  sidebarWidth,
  sidebarHidden,
  onSidebarWidthChange,
  onSidebarHiddenChange,
  stopProviderOnUnmount = true,
  addProjectMode = "pick",
}: {
  editorWorkspace: string;
  editorDirtyPaths: string[];
  confirmDirtyFiles: boolean;
  onOpenProjectInEditor: (path: string, editor: OpenInEditor) => Promise<void>;
  onSaveAllDirty: () => Promise<boolean>;
  enabledProviderIds: string[];
  sidebarWidth: number;
  sidebarHidden: boolean;
  onSidebarWidthChange: (width: number) => void;
  onSidebarHiddenChange: (hidden: boolean) => void;
  stopProviderOnUnmount?: boolean;
  addProjectMode?: "pick" | "path";
}) {
  const state = useAgentsStore();
  const pageRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const [openInEditor, setOpenInEditor] = useState<OpenInEditor>("vscode");
  const [addProjectDialogOpen, setAddProjectDialogOpen] = useState(false);
  const drag = useRef({
    startX: 0,
    startWidth: 0,
    pending: 0,
    collapsed: false,
  });
  const currentSidebarWidth = dragWidth ?? sidebarWidth;
  const collapsedDuringDrag = dragWidth === 0;
  const sidebarOpen = !sidebarHidden;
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
  const enabledProviders = state.providers.filter((provider) =>
    enabledProviderIds.includes(provider.id),
  );
  const defaultProviderId = enabledProviders[0]?.id || "";

  const activeProject = state.projects.find(
    (project) => project.id === state.activeProjectId,
  );
  const activeThread = state.threads.find(
    (thread) => thread.id === state.activeThreadId,
  );
  const activeProviderId =
    activeThread?.providerInstanceId || defaultProviderId;
  const conversationProviderId = state.detail?.thread.providerInstanceId;
  const baseProviders = enabledProviders.length
    ? enabledProviders
    : state.providers;
  const conversationProviders =
    conversationProviderId &&
    !baseProviders.some((provider) => provider.id === conversationProviderId)
      ? [
          ...baseProviders,
          ...state.providers.filter(
            (provider) => provider.id === conversationProviderId,
          ),
        ]
      : baseProviders;

  useEffect(() => {
    if (!state.loaded || !activeProviderId) return;
    if (state.status?.running && state.status.instanceId === activeProviderId) {
      void store.ensureModels(activeProviderId);
      return;
    }
    void store.startProvider(activeProviderId);
  }, [
    state.loaded,
    activeProviderId,
    state.status?.instanceId,
    state.status?.running,
  ]);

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
    try {
      await onOpenProjectInEditor(path, editor);
    } catch (cause) {
      store.setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const createThreadFor = async (projectId: string) => {
    const project = state.projects.find((entry) => entry.id === projectId);
    if (project && !(await ensureProjectTrusted(project))) return;
    const draft = state.threads.find(
      (thread) =>
        thread.projectId === projectId &&
        !thread.archivedAt &&
        !thread.hasMessages,
    );
    if (draft) {
      if (
        !(
          state.activeProjectId === projectId &&
          state.activeThreadId === draft.id &&
          state.detail
        )
      ) {
        await store.openThreadForProject(projectId, draft.id);
      }
    } else {
      await store.createThreadFor(projectId, defaultProviderId);
    }
    if (narrow) onSidebarHiddenChange(true);
  };

  return (
    <main ref={pageRef} className="agents-workspace-page agents-workspace-embedded">
      {state.error ? (
        <div className="agents-error" role="alert">
          <span>{state.error}</span>
          <button
            type="button"
            className="agents-icon-button"
            aria-label="Dismiss error"
            onClick={() => store.clearError()}
          >
            <X size={16} />
          </button>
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
            onClick={() => onSidebarHiddenChange(true)}
          />
        ) : null}
        {sidebarOpen && !collapsedDuringDrag ? (
          <AgentSidebar
            projects={state.projects}
            threads={state.threads}
            providers={state.providers}
            activeProjectId={state.activeProjectId}
            activeThreadId={state.activeThreadId}
            onAddProject={openAddProjectDialog}
            onSelectProject={(projectId) => {
              void store.selectProject(projectId);
              if (narrow) onSidebarHiddenChange(true);
            }}
            onRemoveProject={(projectId) => void store.removeProject(projectId)}
            onOpenProjectInEditor={(path, editor) => {
              void openInEditorPath(path, editor);
            }}
            onNewThread={(projectId) => void createThreadFor(projectId)}
            openInEditor={openInEditor}
            showHide={false}
            onHide={() => onSidebarHiddenChange(true)}
            onOpenThread={(threadId) => {
              void store.openThread(threadId);
              if (narrow) onSidebarHiddenChange(true);
            }}
            onDeleteThread={(threadId) => void store.deleteThread(threadId)}
            onRenameThread={(threadId, title) =>
              void store.renameThread(threadId, title)
            }
            onArchiveThread={(threadId, archived) =>
              void store.archiveThread(threadId, archived)
            }
            onClose={narrow ? () => onSidebarHiddenChange(true) : undefined}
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
            project={activeProject}
            projectName={activeProject.name}
            projectPath={activeProject.path}
            openInEditor={openInEditor}
            onOpenInEditorChange={setOpenInEditor}
            onOpenInEditor={(editor, path) => void openInEditorPath(path, editor)}
            editors={["vscode", "cursor", "zed"]}
            providers={conversationProviders}
            status={state.status}
            models={
              state.modelsByProvider[state.detail.thread.providerInstanceId] ?? []
            }
            commands={state.commands}
            skills={state.skills}
            editorWorkspace={editorWorkspace}
            dirtyPaths={editorDirtyPaths}
            confirmDirtyFiles={confirmDirtyFiles}
            onSaveAllDirty={onSaveAllDirty}
            onProviderChange={(providerId) =>
              void store.setThreadProvider(
                state.detail!.thread.id,
                providerId,
              )
            }
          />
        ) : (
          <section className="agents-empty-conversation">
            <MessagesSquare size={32} />
            <h2>
              {!enabledProviders.length
                ? "Enable a provider"
                : activeProject
                  ? "Start a chat"
                  : "Add a project to begin"}
            </h2>
            <p>
              {!enabledProviders.length
                ? "Enable an AI provider in Settings before starting a chat."
                : "Chats are stored by Arc in app data. Skills and MCP configuration stay provider-native. Arc does not sandbox the agent."}
            </p>
            {enabledProviders.length ? (
              <button
                type="button"
                className="action-button"
                onClick={() => {
                  if (activeProject) {
                    void createThreadFor(activeProject.id);
                  } else {
                    openAddProjectDialog();
                  }
                }}
              >
                <Plus size={16} />
                {activeProject ? "Start a chat" : "Add a project"}
              </button>
            ) : null}
          </section>
        )}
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
