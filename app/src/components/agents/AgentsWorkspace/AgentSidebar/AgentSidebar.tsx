import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  GitBranch,
  GitFork,
  PanelLeftClose,
  Plus,
  Search,
  X,
} from "lucide-react";
import { showArcDialog, showArcDialogWithCheckbox } from "../../../../lib/dialog";
import type {
  AgentFolder,
  AgentProject,
  AgentProviderInstance,
  AgentSidebarEntry,
  AgentThreadSummary,
  OpenInEditor,
} from "../../../../lib/agents/types";
import { rememberFolder } from "../../../../lib/agents/folders";
import { formatRelativeTime } from "../../../../lib/relativeTime";
import { Button, IconButton, Input } from "../../../../ui";
import AgentStatusDot from "../../common/AgentStatusDot";
import AgentSubagentList from "./AgentSubagentList";
import ProviderIcon from "../../../common/ProviderIcon";
import { describeGitBranch, useGitBranch } from "../../common/useGitBranch";
import { useSidebarThreadMotion } from "./useSidebarThreadMotion";
import {
  FolderActionSheet,
  MoveThreadSheet,
  ProjectActionSheet,
  ThreadActionSheet,
} from "./AgentSidebarSheets";
import {
  activeWorkingThreads,
  buildProjectTree,
  filterProjectTree,
  flattenOrder,
  moveFolderOrder,
  moveThread,
  moveThreadOrder,
} from "./agentSidebarTree";

const focusOnMount = (node: HTMLInputElement | null) => node?.focus();

const STATUS_TEXT: Partial<Record<AgentThreadSummary["uiStatus"], string>> = {
  "needs-input": "Needs input",
  done: "Done",
  error: "Error",
};

function formatElapsedShort(iso: string): string {
  const seconds = Math.max(1, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h`;
}

function ThreadBranch({
  root,
  worktreePath,
}: {
  root: string;
  worktreePath?: string;
}) {
  const entry = useGitBranch(root);
  const branch = describeGitBranch(entry, worktreePath);
  if (!branch) return null;
  return (
    <span
      className={`agents-thread-branch${branch.worktree ? " is-worktree" : ""}`}
      title={branch.title}
    >
      {branch.worktree ? <GitFork size={14} /> : <GitBranch size={14} />}
      <span className="agents-thread-branch-name">{branch.label}</span>
    </span>
  );
}

type SidebarSheet =
  | { kind: "project"; id: string }
  | { kind: "folder"; id: string }
  | { kind: "thread"; id: string }
  | { kind: "move"; id: string };

export default function AgentSidebar({
  projects,
  folders = [],
  threads,
  providers,
  activeProjectId,
  activeThreadId,
  activeSubagentId,
  onOpenSubagent,
  onAddProject,
  onRemoveProject,
  onOpenProjectInEditor,
  onRevealProject,
  onNewThread,
  onOpenThread,
  onDeleteThread,
  onRenameThread,
  onArchiveThread,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onApplyOrder,
  onHide,
  showHide = true,
  openInEditor = "arc",
  allowWorktreeOpen = true,
  onClose,
}: {
  projects: AgentProject[];
  folders?: AgentFolder[];
  threads: AgentThreadSummary[];
  providers: AgentProviderInstance[];
  activeProjectId: string | null;
  activeThreadId: string | null;
  activeSubagentId: string | null;
  onOpenSubagent: (subagentId: string) => void;
  onAddProject: () => void;
  onRemoveProject: (projectId: string) => void;
  onOpenProjectInEditor: (path: string, editor: OpenInEditor) => void;
  onRevealProject?: (path: string) => void;
  onNewThread: (projectId: string) => void;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void | Promise<void>;
  onRenameThread: (threadId: string, title: string) => void;
  onArchiveThread: (threadId: string, archived: boolean) => void;
  onCreateFolder: (projectId: string) => Promise<string | null>;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onApplyOrder: (projectId: string, entries: AgentSidebarEntry[]) => void;
  onHide?: () => void;
  showHide?: boolean;
  openInEditor?: OpenInEditor;
  allowWorktreeOpen?: boolean;
  onClose?: () => void;
}) {
  const [expansion, setExpansion] = useState<{
    activeProjectId: string | null;
    expanded: Set<string>;
  }>(() => ({
    activeProjectId,
    expanded: new Set(activeProjectId ? [activeProjectId] : []),
  }));
  const expanded =
    expansion.activeProjectId === activeProjectId
      ? expansion.expanded
      : new Set(activeProjectId ? [activeProjectId] : []);
  const setExpanded = (
    update: Set<string> | ((current: Set<string>) => Set<string>),
  ) => {
    setExpansion({
      activeProjectId,
      expanded: typeof update === "function" ? update(expanded) : update,
    });
  };
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    new Set(),
  );
  const [workingOpen, setWorkingOpen] = useState(true);
  const [expandedSubagentThreads, setExpandedSubagentThreads] = useState<Set<string>>(
    new Set(),
  );
  const [renamingId, setRenamingId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState("");
  const [folderRenameValue, setFolderRenameValue] = useState("");
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<SidebarSheet | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  useSidebarThreadMotion(sidebarRef);
  const search = query.trim().toLowerCase();

  const grouped = useMemo(() => {
    const map = new Map<string, AgentThreadSummary[]>();
    for (const thread of threads) {
      const list = map.get(thread.projectId) ?? [];
      list.push(thread);
      map.set(thread.projectId, list);
    }
    return map;
  }, [threads]);

  const activeWorking = useMemo(
    () => activeWorkingThreads(threads),
    [threads],
  );

  const archivedChats = useMemo(
    () =>
      threads.filter(
        (thread) =>
          thread.archivedAt &&
          (!search || thread.title.toLowerCase().includes(search)),
      ),
    [threads, search],
  );

  const projectForThread = (thread: AgentThreadSummary) =>
    projects.find((project) => project.id === thread.projectId);

  const projectTree = (projectId: string) =>
    buildProjectTree(projectId, grouped.get(projectId) ?? [], folders);

  const applyTree = (projectId: string, entries: ReturnType<typeof buildProjectTree>) => {
    onApplyOrder(projectId, flattenOrder(entries));
  };

  const startRename = (thread: AgentThreadSummary) => {
    setSheet(null);
    setRenamingId(thread.id);
    setRenameValue(thread.title);
  };

  const commitRename = (thread: AgentThreadSummary) => {
    const title = renameValue.trim();
    setRenamingId("");
    setRenameValue("");
    if (title && title !== thread.title) onRenameThread(thread.id, title);
  };

  const startRenameFolder = (folder: AgentFolder) => {
    setSheet(null);
    setRenamingFolderId(folder.id);
    setFolderRenameValue(folder.name);
  };

  const commitFolderRename = (folder: AgentFolder) => {
    const name = folderRenameValue.trim();
    setRenamingFolderId("");
    setFolderRenameValue("");
    if (name && name !== folder.name) onRenameFolder(folder.id, name);
  };

  const createFolder = async (projectId: string) => {
    setExpanded((current) => new Set(current).add(projectId));
    const folderId = await onCreateFolder(projectId);
    if (!folderId) return;
    setCollapsedFolders((current) => {
      const next = new Set(current);
      next.delete(folderId);
      return next;
    });
    setRenamingFolderId(folderId);
    setFolderRenameValue("New folder");
  };

  const confirmDeleteThread = async (thread: AgentThreadSummary) => {
    setSheet(null);
    const choice = await showArcDialog({
      title: "Delete chat?",
      message: thread.worktreePath
        ? `Delete "${thread.title}"? Its worktree changes will be discarded.`
        : `Delete "${thread.title}"?`,
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Delete", value: "delete", primary: true, danger: true },
      ],
    });
    if (choice === "delete") await onDeleteThread(thread.id);
  };

  const confirmDeleteFolder = async (folder: AgentFolder) => {
    setSheet(null);
    const result = await showArcDialogWithCheckbox({
      title: "Delete folder?",
      message: `Delete "${folder.name}"? Its chats move to the project root unless you delete them too.`,
      checkboxLabel: "Also delete the chats",
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Delete", value: "delete", primary: true, danger: true },
      ],
    });
    if (result?.value !== "delete") return;
    if (result.checked) {
      for (const thread of threads.filter(
        (thread) => thread.folderId === folder.id,
      )) {
        await onDeleteThread(thread.id);
      }
    }
    onDeleteFolder(folder.id);
  };

  const confirmRemoveProject = async (project: AgentProject) => {
    setSheet(null);
    const choice = await showArcDialog({
      title: "Remove project?",
      message: `Remove ${project.name} from Arc? Its chats, transcripts, and worktree changes will be deleted.`,
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Remove", value: "remove", primary: true, danger: true },
      ],
    });
    if (choice === "remove") onRemoveProject(project.id);
  };

  const toggleProject = (projectId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const toggleFolder = (folder: AgentFolder) => {
    setCollapsedFolders((current) => {
      const next = new Set(current);
      if (next.has(folder.id)) {
        next.delete(folder.id);
        rememberFolder(folder.projectId, folder.id);
      } else {
        next.add(folder.id);
      }
      return next;
    });
  };

  const toggleSubagents = (threadId: string) => {
    setExpandedSubagentThreads((current) => {
      const next = new Set(current);
      if (next.has(threadId)) next.delete(threadId);
      else next.add(threadId);
      return next;
    });
  };

  const reorderThread = (
    projectId: string,
    threadId: string,
    target: Parameters<typeof moveThread>[2],
  ) => {
    const tree = projectTree(projectId);
    applyTree(projectId, moveThread(tree, threadId, target));
  };

  const reorderThreadBy = (
    projectId: string,
    threadId: string,
    direction: "up" | "down",
  ) => {
    const tree = projectTree(projectId);
    const next = moveThreadOrder(tree, threadId, direction);
    if (next !== tree) applyTree(projectId, next);
  };

  const reorderFolderBy = (
    projectId: string,
    folderId: string,
    direction: "up" | "down",
  ) => {
    const tree = projectTree(projectId);
    const next = moveFolderOrder(tree, folderId, direction);
    if (next !== tree) applyTree(projectId, next);
  };

  const openThread = (thread: AgentThreadSummary) => {
    if (thread.folderId) rememberFolder(thread.projectId, thread.folderId);
    onOpenThread(thread.id);
  };

  const renderThread = (
    thread: AgentThreadSummary,
    options: { inSection?: boolean; rootLevel?: boolean } = {},
  ) => {
    if (renamingId === thread.id) {
      return (
        <li key={thread.id} className="agents-thread-item active">
          <input
            ref={focusOnMount}
            className="agents-thread-rename-input"
            aria-label={`Rename ${thread.title}`}
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            onBlur={() => {
              setRenamingId("");
              setRenameValue("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitRename(thread);
              } else if (event.key === "Escape") {
                setRenamingId("");
                setRenameValue("");
              }
            }}
          />
        </li>
      );
    }
    const provider = providers.find(
      (entry) => entry.id === thread.providerInstanceId,
    );
    const project = projectForThread(thread);
    const subagents = thread.subagents.filter(
      (subagent) =>
        subagent.status === "starting" ||
        subagent.status === "running" ||
        subagent.status === "waiting" ||
        subagent.status === "unknown",
    );
    const inSection = options.inSection ?? false;
    const rootLevel = options.rootLevel ?? false;
    const statusText =
      thread.uiStatus === "working"
        ? `Working for ${formatElapsedShort(thread.updatedAt)}`
        : STATUS_TEXT[thread.uiStatus];
    return (
      <li
        key={thread.id}
        data-thread-id={thread.id}
        className={`agents-thread-item${thread.id === activeThreadId ? " active" : ""}${subagents.length ? " agents-thread-item-has-subagents" : ""}`}
      >
        <div className="agents-thread-row">
          {subagents.length ? (
            <IconButton
              label={`${expandedSubagentThreads.has(thread.id) ? "Hide" : "Show"} subagents for ${thread.title}`}
              className="agents-thread-chevron"
              aria-expanded={expandedSubagentThreads.has(thread.id)}
              aria-controls={`agents-subagents-${thread.id}`}
              onClick={() => toggleSubagents(thread.id)}
            >
              {expandedSubagentThreads.has(thread.id) ? (
                <ChevronDown size={14} />
              ) : (
                <ChevronRight size={14} />
              )}
            </IconButton>
          ) : rootLevel || inSection ? null : (
            <span className="agents-thread-chevron-spacer" aria-hidden="true" />
          )}
          <button
            type="button"
            className={`agents-thread-button${statusText ? " has-status" : ""}${rootLevel ? " agents-thread-button-root" : ""}`}
            onClick={() => openThread(thread)}
            aria-current={thread.id === activeThreadId ? "true" : undefined}
          >
            <AgentStatusDot status={thread.uiStatus} />
            <span className="agents-thread-content">
              <span className="agents-thread-title">{thread.title}</span>
              {statusText ? (
                <span className={`agents-thread-status agents-thread-status-${thread.uiStatus}`}>
                  {statusText}
                </span>
              ) : (
                <time
                  className="agents-thread-time"
                  dateTime={thread.updatedAt}
                  title={new Date(thread.updatedAt).toLocaleString()}
                >
                  {formatRelativeTime(thread.updatedAt)}
                </time>
              )}
            </span>
            <span className="agents-thread-provider-stack">
              <span className="agents-thread-provider" title={provider?.label}>
                <ProviderIcon
                  driver={provider?.driver ?? "opencode"}
                  size={15}
                />
              </span>
              {project ? (
                <ThreadBranch
                  root={thread.worktreePath ?? project.path}
                  worktreePath={thread.worktreePath}
                />
              ) : null}
            </span>
          </button>
          <IconButton
            label={`Chat actions for ${thread.title}`}
            className="agents-thread-menu-button"
            aria-haspopup="dialog"
            aria-expanded={sheet?.kind === "thread" && sheet.id === thread.id}
            onClick={() => setSheet({ kind: "thread", id: thread.id })}
          >
            <Ellipsis size={16} />
          </IconButton>
        </div>
        {expandedSubagentThreads.has(thread.id) ? (
          <ul
            id={`agents-subagents-${thread.id}`}
            className="agents-subagent-list"
          >
            <AgentSubagentList
              threadId={thread.id}
              subagents={subagents}
              activeSubagentId={activeSubagentId}
              onOpenSubagent={onOpenSubagent}
            />
          </ul>
        ) : null}
      </li>
    );
  };

  const renderFolder = (
    folder: AgentFolder,
    folderThreads: AgentThreadSummary[],
  ) => {
    const collapsed = collapsedFolders.has(folder.id);
    return (
      <li
        key={folder.id}
        className={`agents-folder-item${collapsed ? "" : " is-open"}`}
      >
        <div className="agents-folder-row">
          <IconButton
            label={collapsed ? `Expand ${folder.name}` : `Collapse ${folder.name}`}
            className="agents-folder-chevron"
            aria-expanded={!collapsed}
            onClick={() => toggleFolder(folder)}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </IconButton>
          {collapsed ? (
            <Folder size={15} className="agents-folder-icon" />
          ) : (
            <FolderOpen size={15} className="agents-folder-icon" />
          )}
          {renamingFolderId === folder.id ? (
            <Input
              ref={focusOnMount}
              className="agents-thread-rename-input"
              aria-label="Folder name"
              value={folderRenameValue}
              onChange={(event) => setFolderRenameValue(event.target.value)}
              onBlur={() => {
                setRenamingFolderId("");
                setFolderRenameValue("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitFolderRename(folder);
                } else if (event.key === "Escape") {
                  setRenamingFolderId("");
                  setFolderRenameValue("");
                }
              }}
            />
          ) : (
            <Button
              variant="ghost"
              className="agents-folder-button"
              aria-expanded={!collapsed}
              onClick={() => toggleFolder(folder)}
            >
              <span>{folder.name}</span>
            </Button>
          )}
          <span className="agents-folder-actions">
            <IconButton
              label={`${folder.name} actions`}
              className="agents-folder-menu-button"
              aria-haspopup="dialog"
              aria-expanded={sheet?.kind === "folder" && sheet.id === folder.id}
              onClick={() => setSheet({ kind: "folder", id: folder.id })}
            >
              <Ellipsis size={16} />
            </IconButton>
          </span>
        </div>
        {!collapsed && folderThreads.length ? (
          <ul className="agents-thread-list agents-thread-sublist agents-folder-children">
            {folderThreads.map((thread) => renderThread(thread))}
          </ul>
        ) : null}
      </li>
    );
  };

  const visibleProjects = projects.filter((project) => {
    if (!search) return true;
    if (project.name.toLowerCase().includes(search)) return true;
    if (
      folders.some(
        (folder) =>
          folder.projectId === project.id &&
          folder.name.toLowerCase().includes(search),
      )
    ) {
      return true;
    }
    return (grouped.get(project.id) ?? []).some(
      (thread) =>
        !thread.archivedAt &&
        thread.hasMessages &&
        thread.title.toLowerCase().includes(search),
    );
  });

  const renderProject = (project: AgentProject) => {
    const tree = filterProjectTree(projectTree(project.id), search);
    const isExpanded = search ? true : expanded.has(project.id);
    return (
      <li
        key={project.id}
        className={`agents-project-item${project.id === activeProjectId ? " active" : ""}`}
      >
        <div className="agents-project-row">
          <IconButton
            label={isExpanded ? "Collapse chats" : "Expand chats"}
            className="agents-project-chevron"
            aria-expanded={isExpanded}
            onClick={() => toggleProject(project.id)}
          >
            {isExpanded ? (
              <ChevronDown size={15} />
            ) : (
              <ChevronRight size={15} />
            )}
          </IconButton>
          <button
            type="button"
            className="agents-project-button"
            onClick={() => toggleProject(project.id)}
            aria-expanded={isExpanded}
            aria-current={project.id === activeProjectId ? "true" : undefined}
            title={project.path}
          >
            <span>{project.name}</span>
            {!project.trusted ? (
              <span className="agents-untrusted-pill">Untrusted</span>
            ) : null}
          </button>
          <span className="agents-project-actions">
            <IconButton
              label={`New chat in ${project.name}`}
              className="agents-project-action"
              onClick={() => onNewThread(project.id)}
            >
              <Plus size={16} />
            </IconButton>
            <IconButton
              label={`${project.name} actions`}
              className="agents-project-menu-button"
              aria-haspopup="dialog"
              aria-expanded={
                sheet?.kind === "project" && sheet.id === project.id
              }
              onClick={() => setSheet({ kind: "project", id: project.id })}
            >
              <Ellipsis size={16} />
            </IconButton>
          </span>
        </div>
        {isExpanded ? (
          <ul
            className={`agents-thread-list agents-thread-sublist${tree.length ? "" : " agents-sublist-empty"}`}
          >
            {tree.length ? (
              tree.map((entry) =>
                entry.kind === "folder"
                  ? renderFolder(entry.folder, entry.threads)
                  : renderThread(entry.thread, { rootLevel: true }),
              )
            ) : (
              <li className="agents-empty-hint">
                {search ? "No matches." : "No chats yet."}
              </li>
            )}
          </ul>
        ) : null}
      </li>
    );
  };

  const sectionMatches = (thread: AgentThreadSummary) => {
    if (!search) return true;
    if (thread.title.toLowerCase().includes(search)) return true;
    return (
      projectForThread(thread)?.name.toLowerCase().includes(search) ?? false
    );
  };

  const renderWorkingSection = () => {
    const visible = activeWorking.filter(sectionMatches);
    if (!visible.length) return null;
    return (
      <section
        className="agents-active-section agents-active-working"
        aria-label="Working chats"
      >
        <Button
          variant="ghost"
          className="agents-active-header"
          aria-expanded={workingOpen}
          onClick={() => setWorkingOpen((open) => !open)}
        >
          {workingOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          Working
          <span className="agents-active-count">{visible.length}</span>
        </Button>
        {workingOpen ? (
          <ul className="agents-thread-list agents-active-list">
            {visible.map((thread) => renderThread(thread, { inSection: true }))}
          </ul>
        ) : null}
      </section>
    );
  };

  const renderSheet = () => {
    if (!sheet) return null;
    if (sheet.kind === "project") {
      const project = projects.find((entry) => entry.id === sheet.id);
      if (!project) return null;
      return (
        <ProjectActionSheet
          key={`project-${project.id}`}
          project={project}
          onClose={() => setSheet(null)}
          onNewThread={() => onNewThread(project.id)}
          onNewFolder={() => void createFolder(project.id)}
          onRevealProject={
            onRevealProject ? () => onRevealProject(project.path) : undefined
          }
          onRemoveProject={() => void confirmRemoveProject(project)}
        />
      );
    }
    if (sheet.kind === "folder") {
      const folder = folders.find((entry) => entry.id === sheet.id);
      if (!folder) return null;
      const tree = projectTree(folder.projectId);
      return (
        <FolderActionSheet
          key={`folder-${folder.id}`}
          folder={folder}
          canMoveUp={moveFolderOrder(tree, folder.id, "up") !== tree}
          canMoveDown={moveFolderOrder(tree, folder.id, "down") !== tree}
          onClose={() => setSheet(null)}
          onRename={() => startRenameFolder(folder)}
          onMoveUp={() => reorderFolderBy(folder.projectId, folder.id, "up")}
          onMoveDown={() => reorderFolderBy(folder.projectId, folder.id, "down")}
          onDelete={() => void confirmDeleteFolder(folder)}
        />
      );
    }
    const thread = threads.find((entry) => entry.id === sheet.id);
    if (!thread) return null;
    if (sheet.kind === "thread") {
      const canMove =
        !thread.archivedAt &&
        thread.uiStatus !== "working" &&
        thread.hasMessages &&
        projects.some((project) => project.id === thread.projectId);
      return (
        <ThreadActionSheet
          key={`thread-${thread.id}`}
          thread={thread}
          canMove={canMove}
          allowWorktreeOpen={allowWorktreeOpen}
          onClose={() => setSheet(null)}
          onRename={() => startRename(thread)}
          onMove={() => setSheet({ kind: "move", id: thread.id })}
          onToggleArchive={() => onArchiveThread(thread.id, !thread.archivedAt)}
          onOpenWorktree={
            thread.worktreePath && allowWorktreeOpen
              ? () => {
                  if (thread.worktreePath) {
                    onOpenProjectInEditor(thread.worktreePath, openInEditor);
                  }
                }
              : undefined
          }
          onDelete={() => void confirmDeleteThread(thread)}
        />
      );
    }
    const project = projects.find((entry) => entry.id === thread.projectId);
    if (!project) return null;
    const entries = projectTree(project.id);
    return (
      <MoveThreadSheet
        key={`move-${thread.id}`}
        thread={thread}
        folders={folders}
        entries={entries}
        onClose={() => setSheet(null)}
        onMoveToRoot={() => {
          reorderThread(project.id, thread.id, { kind: "root-end" });
          setSheet(null);
        }}
        onMoveToFolder={(folderId) => {
          reorderThread(project.id, thread.id, { kind: "folder", folderId });
          setSheet(null);
        }}
        onReorder={(direction) =>
          reorderThreadBy(project.id, thread.id, direction)
        }
      />
    );
  };

  return (
    <aside
      ref={sidebarRef}
      className="agents-sidebar"
      aria-label="Agent projects and chats"
    >
      <div className="agents-sidebar-top">
        <span>Workspace</span>
        {onClose ? (
          <IconButton label="Close projects and chats" onClick={onClose}>
            <X size={20} />
          </IconButton>
        ) : showHide && onHide ? (
          <IconButton label="Hide projects and chats" onClick={onHide}>
            <PanelLeftClose size={20} />
          </IconButton>
        ) : null}
      </div>
      <div className="agents-sidebar-scroll">
        <label className="agents-sidebar-search">
          <Search size={16} />
          <Input
            type="search"
            value={query}
            placeholder="Search projects and chats"
            aria-label="Search projects and chats"
            enterKeyHint="search"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <IconButton label="Clear search" onClick={() => setQuery("")}>
              <X size={15} />
            </IconButton>
          ) : null}
        </label>
        <section className="agents-sidebar-section">
          <header>
            <h2>Projects</h2>
            <IconButton label="Add project" onClick={onAddProject}>
              <Plus size={18} />
            </IconButton>
          </header>
          <ul className="agents-project-list">
            {visibleProjects.map(renderProject)}
            {visibleProjects.length === 0 ? (
              <li className="agents-empty-hint">
                {projects.length === 0 ? "Add a project to begin." : "No matches."}
              </li>
            ) : null}
          </ul>
        </section>
        {archivedChats.length > 0 || (!search && projects.length > 0) ? (
          <section
            className="agents-sidebar-section agents-archived-section"
            aria-label="Archived chats"
          >
            <button
              type="button"
              className="agents-archived-toggle"
              onClick={() => setArchivedOpen((open) => !open)}
              aria-expanded={
                archivedOpen || Boolean(search && archivedChats.length)
              }
            >
              {archivedOpen || (search && archivedChats.length) ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
              Archived ({archivedChats.length})
            </button>
            {archivedOpen || (search && archivedChats.length) ? (
              <ul className="agents-thread-list agents-thread-sublist agents-archived-list">
                {archivedChats.length ? (
                  archivedChats.map((thread) => renderThread(thread))
                ) : (
                  <li className="agents-empty-hint">No archived chats.</li>
                )}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>
      {renderWorkingSection()}
      {renderSheet()}
    </aside>
  );
}
