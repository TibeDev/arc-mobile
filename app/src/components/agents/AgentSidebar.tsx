import { useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Code2,
  GitBranch,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { showArcDialog } from "../../lib/dialog";
import type {
  AgentProject,
  AgentThreadSummary,
} from "../../lib/agents/types";
import AgentStatusDot from "./AgentStatusDot";

export default function AgentSidebar({
  projects,
  threads,
  activeProjectId,
  activeThreadId,
  onAddProject,
  onSelectProject,
  onRemoveProject,
  onSetTrust,
  onOpenProjectInEditor,
  onNewThread,
  onOpenThread,
  onDeleteThread,
  onRenameThread,
  onArchiveThread,
  showOpenInEditor = true,
  onClose,
}: {
  projects: AgentProject[];
  threads: AgentThreadSummary[];
  activeProjectId: string | null;
  activeThreadId: string | null;
  onAddProject: () => void;
  onSelectProject: (projectId: string) => void;
  onRemoveProject: (projectId: string) => void;
  onSetTrust: (projectId: string, trusted: boolean) => void;
  onOpenProjectInEditor: (path: string) => void;
  onNewThread: () => void;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onRenameThread: (threadId: string, title: string) => void;
  onArchiveThread: (threadId: string, archived: boolean) => void;
  showOpenInEditor?: boolean;
  onClose?: () => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const [renamingId, setRenamingId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const activeProject = projects.find((project) => project.id === activeProjectId);
  const chats = threads.filter((thread) => !thread.archivedAt);
  const archived = threads.filter((thread) => thread.archivedAt);
  const hasEmptyChat = chats.some((thread) => !thread.hasMessages);
  const search = query.trim().toLowerCase();
  const visibleProjects = search
    ? projects.filter((project) => project.name.toLowerCase().includes(search))
    : projects;
  const visibleChats = search
    ? chats.filter((thread) => thread.title.toLowerCase().includes(search))
    : chats;

  const startRename = (thread: AgentThreadSummary) => {
    setMenuId(null);
    setRenamingId(thread.id);
    setRenameValue(thread.title);
  };

  const commitRename = (thread: AgentThreadSummary) => {
    const title = renameValue.trim();
    setRenamingId("");
    setRenameValue("");
    if (title && title !== thread.title) onRenameThread(thread.id, title);
  };

  const confirmDeleteThread = async (thread: AgentThreadSummary) => {
    setMenuId(null);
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
    if (choice === "delete") onDeleteThread(thread.id);
  };

  const confirmRemoveProject = async (project: AgentProject) => {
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

  const renderThread = (thread: AgentThreadSummary) => {
    if (renamingId === thread.id) {
      return (
        <li key={thread.id} className="active">
          <input
            className="agents-thread-rename-input"
            autoFocus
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
    return (
      <li
        key={thread.id}
        className={thread.id === activeThreadId ? "active" : ""}
      >
        <button
          type="button"
          className="agents-thread-button"
          onClick={() => onOpenThread(thread.id)}
          title={thread.worktreePath}
        >
          <AgentStatusDot status={thread.uiStatus} />
          <span>{thread.title}</span>
        </button>
        {showOpenInEditor && thread.worktreePath ? (
          <button
            type="button"
            className="agents-icon-button"
            title={`Open worktree\n${thread.worktreePath}`}
            aria-label="Open worktree in editor"
            onClick={() => onOpenProjectInEditor(thread.worktreePath!)}
          >
            <GitBranch size={15} />
          </button>
        ) : null}
        <button
          type="button"
          className="agents-icon-button"
          aria-label="Chat actions"
          aria-haspopup="menu"
          aria-expanded={menuId === thread.id}
          onClick={() =>
            setMenuId((current) => (current === thread.id ? null : thread.id))
          }
        >
          <MoreHorizontal size={16} />
        </button>
        {menuId === thread.id ? (
          <div className="agents-row-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => startRename(thread)}
            >
              <Pencil size={15} /> Rename
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuId(null);
                onArchiveThread(thread.id, !thread.archivedAt);
              }}
            >
              <Archive size={15} />
              {thread.archivedAt ? "Unarchive" : "Archive"}
            </button>
            <button
              type="button"
              role="menuitem"
              className="agents-danger"
              onClick={() => void confirmDeleteThread(thread)}
            >
              <Trash2 size={15} /> Delete
            </button>
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <aside className="agents-sidebar" aria-label="Agent projects and chats">
      {onClose ? (
        <div className="agents-sidebar-top">
          <span>Workspace</span>
          <button
            type="button"
            className="agents-icon-button"
            aria-label="Close projects and chats"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
      ) : null}
      <label className="agents-sidebar-search">
        <Search size={16} />
        <input
          type="search"
          value={query}
          placeholder="Search projects and chats"
          aria-label="Search projects and chats"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
          >
            <X size={15} />
          </button>
        ) : null}
      </label>
      <section className="agents-sidebar-section">
        <header>
          <h2>Projects</h2>
          <button
            type="button"
            className="agents-icon-button"
            title="Add project"
            aria-label="Add project"
            onClick={onAddProject}
          >
            <Plus size={17} />
          </button>
        </header>
        <ul className="agents-project-list">
          {visibleProjects.map((project) => (
            <li
              key={project.id}
              className={project.id === activeProjectId ? "active" : ""}
            >
              <button
                type="button"
                className="agents-project-button"
                onClick={() => onSelectProject(project.id)}
                title={project.path}
              >
                <span>{project.name}</span>
              </button>
              {showOpenInEditor ? (
                <button
                  type="button"
                  className="agents-icon-button"
                  title="Open in editor"
                  aria-label={`Open ${project.name} in editor`}
                  onClick={() => onOpenProjectInEditor(project.path)}
                >
                  <Code2 size={15} />
                </button>
              ) : null}
              {!project.trusted ? (
                <button
                  type="button"
                  className="agents-icon-button"
                  title="Trust project"
                  aria-label={`Trust ${project.name}`}
                  onClick={() => onSetTrust(project.id, true)}
                >
                  <ShieldCheck size={15} />
                </button>
              ) : null}
              <button
                type="button"
                className="agents-icon-button"
                title="Remove project"
                aria-label={`Remove ${project.name}`}
                onClick={() => void confirmRemoveProject(project)}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
          {visibleProjects.length === 0 ? (
            <li className="agents-empty-hint">
              {projects.length === 0 ? "Add a project to begin." : "No matches."}
            </li>
          ) : null}
        </ul>
      </section>

      {activeProject ? (
        <section className="agents-sidebar-section agents-thread-section">
          <header>
            <h2>Chats</h2>
            <button
              type="button"
              className="agents-icon-button"
              aria-label="New chat"
              onClick={onNewThread}
              disabled={hasEmptyChat}
              title={
                hasEmptyChat
                  ? "Send a message in your empty chat first."
                  : "New chat"
              }
            >
              <Plus size={17} />
            </button>
          </header>
          {hasEmptyChat ? (
            <p className="agents-empty-hint">
              Send a message in your empty chat to start another.
            </p>
          ) : null}
          <ul className="agents-thread-list">
            {visibleChats.length ? (
              visibleChats.map(renderThread)
            ) : (
              <li className="agents-empty-hint">
                {search
                  ? "No matches."
                  : threads.length === 0
                    ? "No chats yet."
                    : "No chats here."}
              </li>
            )}
          </ul>

          <header className="agents-archived-header">
            <button
              type="button"
              className="agents-archived-toggle"
              onClick={() => setShowArchived((value) => !value)}
              aria-expanded={showArchived}
            >
              {showArchived ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
              Archived ({archived.length})
            </button>
          </header>
          {showArchived ? (
            <ul className="agents-thread-list">
              {archived.length ? (
                archived.map(renderThread)
              ) : (
                <li className="agents-empty-hint">No archived chats.</li>
              )}
            </ul>
          ) : null}
        </section>
      ) : null}
    </aside>
  );
}
