import { useEffect, useEffectEvent, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { MessagesSquare, Plus, X } from "lucide-react";
import { agentsApi } from "../../../lib/agents/api";
import { store } from "../../../lib/agents/store";
import { ensureProjectTrusted } from "../../../lib/agents/trust";
import type {
  AgentProject,
  IssueChatSeed,
  OpenInEditor,
} from "../../../lib/agents/types";
import type { AgentsState } from "../../../lib/agents/store";
import {
  shallowEqual,
  useAgentsSelector,
} from "../../../lib/agents/useAgentsStore";
import { showArcPrompt } from "../../../lib/dialog";
import { errorMessage } from "../../../lib/errors";
import { Button, IconButton } from "../../../ui";
import AddProjectDialog from "./AddProjectDialog";
import AgentConversation from "./AgentConversation/AgentConversation";
import AgentSidebar from "./AgentSidebar/AgentSidebar";
import GithubCloneDialog from "./GithubCloneDialog";
import "./AgentsWorkspace.css";

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 520;

const selectAgentsWorkspace = (state: AgentsState) => ({
  activeProjectId: state.activeProjectId,
  activeSubagentId: state.activeSubagentId,
  activeThreadId: state.activeThreadId,
  chatSeed: state.chatSeed,
  detailThreadId: state.detail?.thread.id ?? null,
  error: state.error,
  folders: state.folders,
  projects: state.projects,
  providers: state.providers,
  threads: state.threads,
});

function AgentPane({
  threadId,
  activeProject,
  projects,
  enabledProviderIds,
  freshDraft,
  onDraftChange,
  onSwitchProject,
  sidebarOpen,
  onToggleSidebar,
  projectSwitcherOpen,
  onProjectSwitcherOpenChange,
  openInEditor,
  onOpenInEditorChange,
  openInEditorPath,
  allowWorktreeOpen,
  allowOpenInEditor,
  editorWorkspace,
  dirtyPaths,
  confirmDirtyFiles,
  onSaveAllDirty,
}: {
  threadId: string;
  activeProject: AgentProject;
  projects: AgentProject[];
  enabledProviderIds: string[];
  freshDraft: string;
  onDraftChange: (text: string) => void;
  onSwitchProject: (projectId: string) => void;
  sidebarOpen: boolean;
  onToggleSidebar?: () => void;
  projectSwitcherOpen: boolean;
  onProjectSwitcherOpenChange: (open: boolean) => void;
  openInEditor: OpenInEditor;
  onOpenInEditorChange: (editor: OpenInEditor) => void;
  openInEditorPath: (path: string, editor: OpenInEditor) => void;
  allowWorktreeOpen: boolean;
  allowOpenInEditor: boolean;
  editorWorkspace: string;
  dirtyPaths: string[];
  confirmDirtyFiles: boolean;
  onSaveAllDirty: () => Promise<boolean>;
}) {
  const state = useAgentsSelector((snapshot) => ({
    detail: snapshot.detail,
    subagentDetail: snapshot.subagentDetail,
    modelsByProvider: snapshot.modelsByProvider,
    providers: snapshot.providers,
    commands: snapshot.commands,
    skills: snapshot.skills,
    composerSeed: snapshot.composerSeed,
    status: snapshot.status,
  }), shallowEqual);
  const detail = state.detail?.thread.id === threadId ? state.detail : null;
  if (!detail) return null;
  const enabledProviders = state.providers.filter((provider) =>
    enabledProviderIds.includes(provider.id),
  );
  const baseProviders = enabledProviders.length
    ? enabledProviders
    : state.providers;
  const conversationProviderId = detail.thread.providerInstanceId;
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
  return (
    <AgentConversation
      key={threadId}
      detail={detail}
      subagentDetail={state.subagentDetail}
      onCloseSubagent={() => store.closeSubagent()}
      project={activeProject}
      projectName={activeProject.name}
      projectPath={activeProject.path}
      projects={projects}
      onSwitchProject={onSwitchProject}
      initialDraft={freshDraft}
      onDraftChange={onDraftChange}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={onToggleSidebar}
      projectSwitcherOpen={projectSwitcherOpen}
      onProjectSwitcherOpenChange={onProjectSwitcherOpenChange}
      openInEditor={openInEditor}
      onOpenInEditorChange={onOpenInEditorChange}
      onOpenInEditor={(editor, path) => openInEditorPath(path, editor)}
      allowWorktreeOpen={allowWorktreeOpen}
      editors={
        allowOpenInEditor
          ? ["arc", "vscode", "cursor", "zed"]
          : ["vscode", "cursor", "zed"]
      }
      providers={conversationProviders}
      status={state.status}
      modelsByProvider={state.modelsByProvider}
      commands={state.commands}
      skills={state.skills}
      editorWorkspace={editorWorkspace}
      dirtyPaths={dirtyPaths}
      confirmDirtyFiles={confirmDirtyFiles}
      onSaveAllDirty={onSaveAllDirty}
      seed={state.composerSeed}
    />
  );
}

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
  const state = useAgentsSelector(selectAgentsWorkspace, shallowEqual);
  const pageRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [addProjectDialogOpen, setAddProjectDialogOpen] = useState(false);
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const [projectSwitcherOpen, setProjectSwitcherOpen] = useState(false);
  const [freshDrafts, setFreshDrafts] = useState<Record<string, string>>({});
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
  const sidebarPresent = sidebarOpen && !collapsedDuringDrag;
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
  useEffect(() => {
    if (!narrow || !sidebarOpen) return;
    const body = bodyRef.current;
    if (!body) return;
    const others = Array.from(body.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.classList.contains("agents-sidebar"),
    );
    for (const child of others) {
      child.inert = true;
      child.setAttribute("aria-hidden", "true");
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeNarrowSidebar();
    };
    document.addEventListener("keydown", onKey, true);
    window.requestAnimationFrame(() => {
      const sidebar = body.querySelector<HTMLElement>(".agents-sidebar");
      const target =
        sidebar?.querySelector<HTMLElement>(
          ".agents-sidebar-top button, .agents-sidebar-search input, .agents-project-button",
        ) ?? sidebar?.querySelector<HTMLElement>("button, input");
      target?.focus();
    });
    return () => {
      for (const child of others) {
        child.inert = false;
        child.removeAttribute("aria-hidden");
      }
      document.removeEventListener("keydown", onKey, true);
    };
  }, [narrow, sidebarOpen]);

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
          state.detailThreadId === draft.id
        )
      ) {
        await store.openThreadForProject(projectId, draft.id);
      }
    } else {
      threadId = await store.createThreadFor(projectId, defaultProviderId);
    }
    if (narrow) closeNarrowSidebar();
    return threadId;
  };

  const openFreshChat = async (projectId: string): Promise<string | null> => {
    const from = store.getSnapshot().activeProjectId;
    const moving = Boolean(from && from !== projectId);
    const draft = moving && from ? freshDrafts[from] : undefined;
    if (moving && from && draft) {
      setFreshDrafts((current) => {
        const { [from]: _moved, ...rest } = current;
        return { ...rest, [projectId]: draft };
      });
    }
    const threadId = await createThreadFor(projectId);
    if (!threadId && moving && from && draft) {
      setFreshDrafts((current) => {
        const { [projectId]: _moved, ...rest } = current;
        return { ...rest, [from]: draft };
      });
    }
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
        ref={bodyRef}
        className={`agents-workspace-body ${sidebarOpen ? "" : "agents-workspace-body-sidebar-hidden"}`}
        style={{ "--agents-sidebar-width": `${currentSidebarWidth}px` } as CSSProperties}
      >
        {sidebarPresent ? (
          <AgentSidebar
            projects={state.projects}
            folders={state.folders}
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
            onRemoveProject={(projectId) => void store.removeProject(projectId)}
            onOpenProjectInEditor={(path, editor) =>
              void openInEditorPath(path, editor)
            }
            onRevealProject={onRevealProject}
            allowWorktreeOpen={allowWorktreeOpen}
            onNewThread={(projectId) => void openFreshChat(projectId)}
            openInEditor={openInEditor}
            onOpenThread={(threadId) => {
              void store.openThread(threadId);
              closeNarrowSidebar();
            }}
            onDeleteThread={(threadId) => store.deleteThread(threadId)}
            onRenameThread={(threadId, title) =>
              void store.renameThread(threadId, title)
            }
            onArchiveThread={(threadId, archived) =>
              void store.archiveThread(threadId, archived)
            }
            onCreateFolder={async (projectId) =>
              (await store.createFolder(projectId))?.id ?? null
            }
            onRenameFolder={(folderId, name) =>
              void store.renameFolder(folderId, name)
            }
            onDeleteFolder={(folderId) => void store.deleteFolder(folderId)}
            onApplyOrder={(projectId, entries) =>
              void store.applySidebarOrder(projectId, entries)
            }
            onClose={narrow ? closeNarrowSidebar : undefined}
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
        {state.detailThreadId && activeThread && activeProject ? (
          <AgentPane
            threadId={state.detailThreadId}
            activeProject={activeProject}
            projects={state.projects}
            enabledProviderIds={enabledProviderIds}
            freshDraft={freshDrafts[activeProject.id] ?? ""}
            onDraftChange={(text) =>
              setFreshDrafts((current) => {
                if (text) return { ...current, [activeProject.id]: text };
                const { [activeProject.id]: _removed, ...rest } = current;
                return rest;
              })
            }
            onSwitchProject={(projectId) => void openFreshChat(projectId)}
            sidebarOpen={sidebarOpen}
            projectSwitcherOpen={projectSwitcherOpen}
            onProjectSwitcherOpenChange={setProjectSwitcherOpen}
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
            openInEditorPath={(path, editor) => {
              void openInEditorPath(path, editor);
            }}
            allowWorktreeOpen={allowWorktreeOpen}
            allowOpenInEditor={allowOpenInEditor}
            editorWorkspace={editorWorkspace}
            dirtyPaths={editorDirtyPaths}
            confirmDirtyFiles={confirmDirtyFiles}
            onSaveAllDirty={onSaveAllDirty}
          />
        ) : !enabledProviders.length ? (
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
