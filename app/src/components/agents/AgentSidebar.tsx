import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Github,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { showArcDialog } from "../../lib/dialog";
import type {
  AgentProject,
  AgentThreadSummary,
  OpenInEditor,
} from "../../lib/agents/types";
import AgentStatusDot from "./AgentStatusDot";

const EDITOR_LABELS: Record<OpenInEditor, string> = {
  arc: "Open in Arc",
  vscode: "Open in VS Code",
  cursor: "Open in Cursor",
  zed: "Open in Zed",
};

export default function AgentSidebar({
  projects,
  threads,
  activeProjectId,
  activeThreadId,
  onAddProject,
  onSelectProject,
  onRemoveProject,
  onOpenProjectInEditor,
  onNewThread,
  onOpenThread,
  onDeleteThread,
  onRenameThread,
  onArchiveThread,
  onHide,
  editors = ["arc", "vscode", "cursor", "zed"],
  showHide = true,
  openInEditor = "arc",
  onClose,
}: {
  projects: AgentProject[];
  threads: AgentThreadSummary[];
  activeProjectId: string | null;
  activeThreadId: string | null;
  onAddProject: (kind: "local" | "github") => void;
  onSelectProject: (projectId: string) => void;
  onRemoveProject: (projectId: string) => void;
  onOpenProjectInEditor: (path: string, editor: OpenInEditor) => void;
  onNewThread: (projectId: string) => void;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onRenameThread: (threadId: string, title: string) => void;
  onArchiveThread: (threadId: string, archived: boolean) => void;
  onHide?: () => void;
  editors?: OpenInEditor[];
  showHide?: boolean;
  openInEditor?: OpenInEditor;
  onClose?: () => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(activeProjectId ? [activeProjectId] : []),
  );
  const [archivedOpen, setArchivedOpen] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const search = query.trim().toLowerCase();

  useEffect(() => {
    if (activeProjectId) {
      setExpanded((current) =>
        current.has(activeProjectId)
          ? current
          : new Set(current).add(activeProjectId),
      );
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (!menuId && !addMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (menuRef.current?.contains(target)) return;
      if (target.closest("[data-row-menu]")) return;
      if (addMenuRef.current?.contains(target)) return;
      if (target.closest("[data-add-project-menu]")) return;
      setMenuId(null);
      setAddMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      menuTrigger.current?.focus();
      setMenuId(null);
      setAddMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuId, addMenuOpen]);

  const grouped = useMemo(() => {
    const map = new Map<string, AgentThreadSummary[]>();
    for (const thread of threads) {
      const list = map.get(thread.projectId) ?? [];
      list.push(thread);
      map.set(thread.projectId, list);
    }
    return map;
  }, [threads]);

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
    setMenuId(null);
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
          aria-current={thread.id === activeThreadId ? "true" : undefined}
        >
          <AgentStatusDot status={thread.uiStatus} />
          <span>{thread.title}</span>
        </button>
        <button
          type="button"
          className="agents-icon-button"
          data-row-menu
          aria-label="Chat actions"
          aria-haspopup="menu"
          aria-expanded={menuId === thread.id}
          onClick={(event) => {
            menuTrigger.current = event.currentTarget;
            setMenuId((current) => (current === thread.id ? null : thread.id));
          }}
        >
          <MoreHorizontal size={16} />
        </button>
        {menuId === thread.id ? (
          <div className="agents-row-menu" role="menu" ref={menuRef}>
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
            {thread.worktreePath ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuId(null);
                  onOpenProjectInEditor(thread.worktreePath!, openInEditor);
                }}
              >
                <FolderPlus size={15} /> Open worktree
              </button>
            ) : null}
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

  const visibleProjects = projects.filter((project) => {
    if (!search) return true;
    if (project.name.toLowerCase().includes(search)) return true;
    return (grouped.get(project.id) ?? []).some((thread) =>
      thread.title.toLowerCase().includes(search),
    );
  });

  return (
    <aside className="agents-sidebar" aria-label="Agent projects and chats">
      <div className="agents-sidebar-top">
        <span>Workspace</span>
        {onClose ? (
          <button
            type="button"
            className="agents-icon-button"
            aria-label="Close projects and chats"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        ) : showHide && onHide ? (
          <button
            type="button"
            className="agents-icon-button"
            title="Hide projects and chats"
            aria-label="Hide projects and chats"
            onClick={onHide}
          >
            <PanelLeftClose size={18} />
          </button>
        ) : null}
      </div>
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
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            data-add-project-menu
            onClick={() => setAddMenuOpen((open) => !open)}
          >
            <Plus size={17} />
          </button>
          {addMenuOpen ? (
            <div className="agents-row-menu agents-add-project-menu" role="menu" ref={addMenuRef}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAddMenuOpen(false);
                  onAddProject("local");
                }}
              >
                <FolderPlus size={15} /> Local project
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAddMenuOpen(false);
                  onAddProject("github");
                }}
              >
                <Github size={15} /> Clone from GitHub
              </button>
            </div>
          ) : null}
        </header>
        <ul className="agents-project-list">
          {visibleProjects.map((project) => {
            const projectThreads = grouped.get(project.id) ?? [];
            const projectChats = projectThreads.filter(
              (thread) =>
                (!thread.archivedAt || Boolean(search)) &&
                (!search || thread.title.toLowerCase().includes(search)),
            );
            const archivedChats = projectThreads.filter(
              (thread) =>
                thread.archivedAt &&
                (!search || thread.title.toLowerCase().includes(search)),
            );
            const isExpanded = search ? true : expanded.has(project.id);
            const hasEmptyChat = projectThreads.some(
              (thread) => !thread.archivedAt && !thread.hasMessages,
            );
            const showArchived =
              !search && archivedOpen.has(project.id);
            return (
              <li
                key={project.id}
                className={`agents-project-item${project.id === activeProjectId ? " active" : ""}`}
              >
                <div className="agents-project-row">
                  <button
                    type="button"
                    className="agents-icon-button agents-project-chevron"
                    aria-label={isExpanded ? "Collapse chats" : "Expand chats"}
                    aria-expanded={isExpanded}
                    onClick={() => toggleProject(project.id)}
                  >
                    {isExpanded ? (
                      <ChevronDown size={15} />
                    ) : (
                      <ChevronRight size={15} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="agents-project-button"
                    onClick={() => {
                      setExpanded((current) => new Set(current).add(project.id));
                      onSelectProject(project.id);
                    }}
                    title={project.path}
                    aria-current={
                      project.id === activeProjectId ? "true" : undefined
                    }
                  >
                    <span>{project.name}</span>
                    {!project.trusted ? (
                      <span className="agents-untrusted-pill">Untrusted</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="agents-icon-button"
                    aria-label={`New chat in ${project.name}`}
                    title={
                      hasEmptyChat
                        ? "Send a message in your empty chat first."
                        : "New chat"
                    }
                    disabled={hasEmptyChat}
                    onClick={() => onNewThread(project.id)}
                  >
                    <Plus size={16} />
                  </button>
                  <button
                    type="button"
                    className="agents-icon-button"
                    data-row-menu
                    aria-label={`Project actions for ${project.name}`}
                    aria-haspopup="menu"
                    aria-expanded={menuId === project.id}
                    onClick={(event) => {
                      menuTrigger.current = event.currentTarget;
                      setMenuId((current) =>
                        current === project.id ? null : project.id,
                      );
                    }}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {menuId === project.id ? (
                    <div className="agents-row-menu" role="menu" ref={menuRef}>
                      {editors.map((editor) => (
                        <button
                          key={editor}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuId(null);
                            onOpenProjectInEditor(project.path, editor);
                          }}
                        >
                          {EDITOR_LABELS[editor]}
                        </button>
                      ))}
                      <button
                        type="button"
                        role="menuitem"
                        className="agents-danger"
                        onClick={() => void confirmRemoveProject(project)}
                      >
                        <Trash2 size={15} /> Remove project
                      </button>
                    </div>
                  ) : null}
                </div>
                {isExpanded ? (
                  <>
                    <ul className="agents-thread-list agents-thread-sublist">
                      {projectChats.length ? (
                        projectChats.map(renderThread)
                      ) : (
                        <li className="agents-empty-hint">
                          {search ? "No matches." : "No chats yet."}
                        </li>
                      )}
                    </ul>
                    {!search ? (
                      <>
                        <button
                          type="button"
                          className="agents-archived-toggle"
                          onClick={() =>
                            setArchivedOpen((current) => {
                              const next = new Set(current);
                              if (next.has(project.id)) next.delete(project.id);
                              else next.add(project.id);
                              return next;
                            })
                          }
                          aria-expanded={showArchived}
                        >
                          {showArchived ? (
                            <ChevronDown size={15} />
                          ) : (
                            <ChevronRight size={15} />
                          )}
                          Archived ({archivedChats.length})
                        </button>
                        {showArchived ? (
                          <ul className="agents-thread-list agents-thread-sublist">
                            {archivedChats.length ? (
                              archivedChats.map(renderThread)
                            ) : (
                              <li className="agents-empty-hint">
                                No archived chats.
                              </li>
                            )}
                          </ul>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : null}
              </li>
            );
          })}
          {visibleProjects.length === 0 ? (
            <li className="agents-empty-hint">
              {projects.length === 0 ? "Add a project to begin." : "No matches."}
            </li>
          ) : null}
        </ul>
      </section>
    </aside>
  );
}
