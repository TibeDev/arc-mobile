import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { showArcDialog } from "../../lib/dialog";
import type {
  AgentComputer,
  AgentProject,
  AgentProviderInstance,
  AgentThreadSummary,
  OpenInEditor,
} from "../../lib/agents/types";
import { sourceOfId } from "../../lib/agents/store";
import { Button, IconButton, Input } from "../../ui";
import AgentStatusDot from "./AgentStatusDot";
import ProviderIcon from "./ProviderIcon";

const focusOnMount = (node: HTMLInputElement | null) => node?.focus();

export default function AgentSidebar({
  computers = [],
  projects,
  threads,
  providers,
  activeProjectId,
  activeThreadId,
  activeSubagentId,
  onOpenSubagent,
  onAddProject,
  onSelectProject,
  onRemoveProject,
  onOpenProjectInEditor,
  onRevealProject,
  onNewThread,
  onOpenThread,
  onDeleteThread,
  onRenameThread,
  onArchiveThread,
  onHide,
  showHide = true,
  openInEditor = "arc",
  allowWorktreeOpen = true,
  onClose,
}: {
  computers?: AgentComputer[];
  projects: AgentProject[];
  threads: AgentThreadSummary[];
  providers: AgentProviderInstance[];
  activeProjectId: string | null;
  activeThreadId: string | null;
  activeSubagentId: string | null;
  onOpenSubagent: (subagentId: string) => void;
  onAddProject: () => void;
  onSelectProject: (projectId: string) => void;
  onRemoveProject: (projectId: string) => void;
  onOpenProjectInEditor: (path: string, editor: OpenInEditor) => void;
  onRevealProject?: (path: string) => void;
  onNewThread: (projectId: string) => void;
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onRenameThread: (threadId: string, title: string) => void;
  onArchiveThread: (threadId: string, archived: boolean) => void;
  onHide?: () => void;
  showHide?: boolean;
  openInEditor?: OpenInEditor;
  allowWorktreeOpen?: boolean;
  onClose?: () => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(activeProjectId ? [activeProjectId] : []),
  );
  const [archivedOpen, setArchivedOpen] = useState<Set<string>>(new Set());
  const [expandedSubagentThreads, setExpandedSubagentThreads] = useState<Set<string>>(
    new Set(),
  );
  const [subagentShowAll, setSubagentShowAll] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [contextMenu, setContextMenu] = useState<{
    threadId: string;
    x: number;
    y: number;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [collapsedComputers, setCollapsedComputers] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem("arc.agentComputerCollapsed") ?? "[]",
      );
      return new Set(
        Array.isArray(saved)
          ? saved.filter((entry): entry is string => typeof entry === "string")
          : [],
      );
    } catch {
      return new Set();
    }
  });
  const menuRef = useRef<HTMLDivElement>(null);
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
    if (!contextMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (menuRef.current?.contains(target)) return;
      setContextMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setContextMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu]);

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
    setContextMenu(null);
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
    setContextMenu(null);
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

  const toggleProject = (projectId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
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

  const renderSubagents = (
    threadId: string,
    subagents: AgentThreadSummary["subagents"],
    parentId: string | undefined,
    depth: number,
    rows: ReactNode[],
  ) => {
    const children = subagents.filter(
      (subagent) => (subagent.parentSubagentId ?? undefined) === parentId,
    );
    if (!children.length) return;
    const showAllKey = `${threadId}:${parentId ?? "root"}`;
    const visible = subagentShowAll.has(showAllKey)
      ? children
      : children.slice(0, 20);
    for (const subagent of visible) {
      rows.push(
        <li
          key={subagent.id}
          className={`agents-subagent-row${subagent.id === activeSubagentId ? " active" : ""}`}
          style={
            {
              "--agents-subagent-depth": Math.min(depth, 2),
            } as CSSProperties
          }
        >
          <Button
            variant="ghost"
            className="agents-subagent-button"
            aria-current={
              subagent.id === activeSubagentId ? "true" : undefined
            }
            onClick={() => onOpenSubagent(subagent.id)}
          >
            <AgentStatusDot status={subagent.status} />
            <span className="agents-subagent-title">
              {subagent.title || subagent.agent || "Subagent"}
            </span>
            {subagent.lastActivity ? (
              <span className="agents-subagent-activity">
                {subagent.lastActivity}
              </span>
            ) : null}
          </Button>
        </li>,
      );
      renderSubagents(threadId, subagents, subagent.id, depth + 1, rows);
    }
    if (children.length > visible.length) {
      rows.push(
        <li key={`${showAllKey}:more`} className="agents-subagent-more">
          <Button
            variant="ghost"
            size="sm"
            className="agents-subagent-showall"
            onClick={() =>
              setSubagentShowAll((current) =>
                new Set(current).add(showAllKey),
              )
            }
          >
            Show all
          </Button>
        </li>,
      );
    }
  };

  const renderThread = (thread: AgentThreadSummary) => {
    if (renamingId === thread.id) {
      return (
        <li key={thread.id} className="active">
          <input
            ref={focusOnMount}
            className="agents-thread-rename-input"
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
    const subagents = thread.subagents.filter(
      (subagent) =>
        subagent.status === "starting" ||
        subagent.status === "running" ||
        subagent.status === "waiting" ||
        subagent.status === "unknown",
    );
    const subagentRows: ReactNode[] = [];
    if (expandedSubagentThreads.has(thread.id)) {
      renderSubagents(thread.id, subagents, undefined, 0, subagentRows);
    }
    return (
      <li
        key={thread.id}
        className={`${thread.id === activeThreadId ? "active" : ""}${subagents.length ? " agents-thread-item-has-subagents" : ""}`}
        onContextMenu={(event) => {
          event.preventDefault();
          setContextMenu({
            threadId: thread.id,
            x: Math.min(event.clientX, window.innerWidth - 200),
            y: Math.min(event.clientY, window.innerHeight - 170),
          });
        }}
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
        ) : (
          <span className="agents-thread-chevron-spacer" aria-hidden="true" />
        )}
        <button
          type="button"
          className="agents-thread-button"
          onClick={() => onOpenThread(thread.id)}
          title={thread.worktreePath}
          aria-current={thread.id === activeThreadId ? "true" : undefined}
        >
          <AgentStatusDot status={thread.uiStatus} />
          <span>{thread.title}</span>
          <span className="agents-thread-provider" title={provider?.label}>
            <ProviderIcon
              driver={provider?.driver ?? "opencode"}
              size={15}
            />
          </span>
        </button>
        {contextMenu?.threadId === thread.id ? (
          <div
            className="agents-row-menu agents-context-menu"
            role="menu"
            ref={menuRef}
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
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
                setContextMenu(null);
                onArchiveThread(thread.id, !thread.archivedAt);
              }}
            >
              <Archive size={15} />
              {thread.archivedAt ? "Unarchive" : "Archive"}
            </button>
            {thread.worktreePath && allowWorktreeOpen ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  if (!thread.worktreePath) return;
                  onOpenProjectInEditor(thread.worktreePath, openInEditor);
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
        </div>
        {expandedSubagentThreads.has(thread.id) ? (
          <ul
            id={`agents-subagents-${thread.id}`}
            className="agents-subagent-list"
          >
            {subagentRows}
          </ul>
        ) : null}
      </li>
    );
  };

  const visibleProjects = projects.filter((project) => {
    if (!search) return true;
    if (project.name.toLowerCase().includes(search)) return true;
    return (grouped.get(project.id) ?? []).some(
      (thread) =>
        thread.hasMessages && thread.title.toLowerCase().includes(search),
    );
  });

  const localComputerId = computers.find((computer) => computer.local)?.id;
  const computerForProject = (project: AgentProject) =>
    project.sourceId ?? sourceOfId(project.id) ?? localComputerId ?? "local";
  const toggleComputer = (computerId: string) => {
    setCollapsedComputers((current) => {
      const next = new Set(current);
      if (next.has(computerId)) next.delete(computerId);
      else next.add(computerId);
      try {
        localStorage.setItem("arc.agentComputerCollapsed", JSON.stringify([...next]));
      } catch {
        // Storage can be unavailable.
      }
      return next;
    });
  };
  const computerSections =
    computers.length > 0
      ? computers.map((computer) => ({
          id: computer.id,
          name: computer.name.trim() || "Arc computer",
          local: computer.local,
          direct: computer.direct,
          projects: visibleProjects.filter(
            (project) => computerForProject(project) === computer.id,
          ),
        }))
      : [
          {
            id: "local",
            name: "This computer",
            local: true,
            direct: false,
            projects: visibleProjects,
          },
        ];
  const shownSections = search
    ? computerSections.filter((section) => section.projects.length > 0)
    : computerSections;
  const renderProject = (project: AgentProject) => {
            const projectThreads = grouped.get(project.id) ?? [];
            const projectChats = projectThreads.filter(
              (thread) =>
                thread.hasMessages &&
                (!thread.archivedAt || Boolean(search)) &&
                (!search || thread.title.toLowerCase().includes(search)),
            );
            const archivedChats = projectThreads.filter(
              (thread) =>
                thread.archivedAt &&
                (!search || thread.title.toLowerCase().includes(search)),
            );
            const isExpanded = search ? true : expanded.has(project.id);
            const showArchived =
              !search && archivedOpen.has(project.id);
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
                    onClick={() => {
                      if (
                        project.id === activeProjectId &&
                        expanded.has(project.id)
                      ) {
                        toggleProject(project.id);
                        return;
                      }
                      setExpanded((current) =>
                        new Set(current).add(project.id),
                      );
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
                  <IconButton
                    label={`New chat in ${project.name}`}
                    title="New chat"
                    onClick={() => onNewThread(project.id)}
                  >
                    <Plus size={16} />
                  </IconButton>
                  {onRevealProject ? (
                    <IconButton
                      label={`Open ${project.name} in file explorer`}
                      title="Open in file explorer"
                      onClick={() => onRevealProject(project.path)}
                    >
                      <FolderOpen size={16} />
                    </IconButton>
                  ) : null}
                  <IconButton
                    label={`Remove ${project.name}`}
                    className="agents-project-menu-button"
                    title="Remove project"
                    onClick={() => void confirmRemoveProject(project)}
                  >
                    <Trash2 size={16} />
                  </IconButton>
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
  };

  return (
    <aside className="agents-sidebar" aria-label="Agent projects and chats">
      <div className="agents-sidebar-top">
        <span>Workspace</span>
        {onClose ? (
          <IconButton
            label="Close projects and chats"
            onClick={onClose}
          >
            <X size={18} />
          </IconButton>
        ) : showHide && onHide ? (
          <IconButton
            label="Hide projects and chats"
            title="Hide projects and chats"
            onClick={onHide}
          >
            <PanelLeftClose size={18} />
          </IconButton>
        ) : null}
      </div>
      <label className="agents-sidebar-search">
        <Search size={16} />
        <Input
          type="search"
          value={query}
          placeholder="Search projects and chats"
          aria-label="Search projects and chats"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <IconButton
            label="Clear search"
            onClick={() => setQuery("")}
          >
            <X size={15} />
          </IconButton>
        ) : null}
      </label>
      <section className="agents-sidebar-section">
        <header>
          <h2>Projects</h2>
          <IconButton
            label="Add project"
            title="Add project"
            onClick={() => {
              setContextMenu(null);
              onAddProject();
            }}
          >
            <Plus size={17} />
          </IconButton>
        </header>
        <ul className="agents-project-list agents-computer-list">
        {shownSections.map((section) => {
          const collapsed = collapsedComputers.has(section.id);
          return (
            <li className="agents-computer-section" key={section.id}>
              <div className="agents-computer-row">
                <IconButton
                  label={`${collapsed ? "Expand" : "Collapse"} ${section.name}`}
                  className="agents-computer-chevron"
                  aria-expanded={!collapsed}
                  onClick={() => toggleComputer(section.id)}
                >
                  {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                </IconButton>
                <span className="agents-computer-name">{section.name}</span>
                {section.local ? (
                  <span className="agents-computer-tag">This computer</span>
                ) : !section.direct ? (
                  <span className="agents-computer-tag">Indirect</span>
                ) : null}
              </div>
              {!collapsed ? (
                <ul className="agents-project-list">
                  {section.projects.length ? (
                    section.projects.map(renderProject)
                  ) : (
                    <li className="agents-empty-hint">
                      {search ? "No matches." : "No projects shared."}
                    </li>
                  )}
                </ul>
              ) : null}
            </li>
          );
        })}
        {shownSections.length === 0 ? (
          <li className="agents-empty-hint">
            {projects.length === 0 ? "Add a project to begin." : "No matches."}
          </li>
        ) : null}
        </ul>
      </section>
    </aside>
  );
}
