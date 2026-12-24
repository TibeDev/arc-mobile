import type { ReactNode } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MessageSquarePlus,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button, Dialog } from "../../../../ui";
import type {
  AgentFolder,
  AgentProject,
  AgentThreadSummary,
} from "../../../../lib/agents/types";
import { moveThreadOrder } from "./agentSidebarTree";
import type { ProjectTreeEntry } from "./agentSidebarTree";

function SheetAction({
  icon,
  label,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      className={`agents-sheet-action${danger ? " is-danger" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
}

export function ProjectActionSheet({
  project,
  onClose,
  onNewThread,
  onNewFolder,
  onRevealProject,
  onRemoveProject,
}: {
  project: AgentProject;
  onClose: () => void;
  onNewThread: () => void;
  onNewFolder: () => void;
  onRevealProject?: () => void;
  onRemoveProject: () => void;
}) {
  return (
    <Dialog
      open
      title="Project actions"
      description={project.name}
      closeButton
      className="agents-action-sheet"
      onClose={onClose}
    >
      <div className="agents-sheet-actions">
        <SheetAction
          icon={<MessageSquarePlus size={18} />}
          label="New chat"
          onClick={() => {
            onClose();
            onNewThread();
          }}
        />
        <SheetAction
          icon={<FolderPlus size={18} />}
          label="New folder"
          onClick={() => {
            onClose();
            onNewFolder();
          }}
        />
        {onRevealProject ? (
          <SheetAction
            icon={<FolderOpen size={18} />}
            label="Open in file explorer"
            onClick={() => {
              onClose();
              onRevealProject();
            }}
          />
        ) : null}
        <div className="agents-sheet-divider" role="separator" />
        <SheetAction
          icon={<Trash2 size={18} />}
          label="Remove project"
          danger
          onClick={() => {
            onClose();
            onRemoveProject();
          }}
        />
      </div>
    </Dialog>
  );
}

export function FolderActionSheet({
  folder,
  canMoveUp,
  canMoveDown,
  onClose,
  onRename,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  folder: AgentFolder;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onClose: () => void;
  onRename: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}) {
  return (
    <Dialog
      open
      title="Folder actions"
      description={folder.name}
      closeButton
      className="agents-action-sheet"
      onClose={onClose}
    >
      <div className="agents-sheet-actions">
        <SheetAction
          icon={<Pencil size={18} />}
          label="Rename"
          onClick={() => {
            onClose();
            onRename();
          }}
        />
        <SheetAction
          icon={<ArrowUp size={18} />}
          label="Move up"
          disabled={!canMoveUp}
          onClick={onMoveUp}
        />
        <SheetAction
          icon={<ArrowDown size={18} />}
          label="Move down"
          disabled={!canMoveDown}
          onClick={onMoveDown}
        />
        <div className="agents-sheet-divider" role="separator" />
        <SheetAction
          icon={<Trash2 size={18} />}
          label="Delete folder"
          danger
          onClick={() => {
            onClose();
            onDelete();
          }}
        />
      </div>
    </Dialog>
  );
}

export function ThreadActionSheet({
  thread,
  canMove,
  allowWorktreeOpen,
  onClose,
  onRename,
  onMove,
  onToggleArchive,
  onOpenWorktree,
  onDelete,
}: {
  thread: AgentThreadSummary;
  canMove: boolean;
  allowWorktreeOpen: boolean;
  onClose: () => void;
  onRename: () => void;
  onMove: () => void;
  onToggleArchive: () => void;
  onOpenWorktree?: () => void;
  onDelete: () => void;
}) {
  return (
    <Dialog
      open
      title="Chat actions"
      description={thread.title}
      closeButton
      className="agents-action-sheet"
      onClose={onClose}
    >
      <div className="agents-sheet-actions">
        <SheetAction
          icon={<Pencil size={18} />}
          label="Rename"
          onClick={() => {
            onClose();
            onRename();
          }}
        />
        {canMove ? (
          <SheetAction
            icon={<FolderInput size={18} />}
            label="Move or reorder"
            onClick={() => {
              onClose();
              onMove();
            }}
          />
        ) : null}
        <SheetAction
          icon={<Archive size={18} />}
          label={thread.archivedAt ? "Unarchive" : "Archive"}
          onClick={() => {
            onClose();
            onToggleArchive();
          }}
        />
        {thread.worktreePath && allowWorktreeOpen && onOpenWorktree ? (
          <SheetAction
            icon={<FolderOpen size={18} />}
            label="Open worktree"
            onClick={() => {
              onClose();
              onOpenWorktree();
            }}
          />
        ) : null}
        <div className="agents-sheet-divider" role="separator" />
        <SheetAction
          icon={<Trash2 size={18} />}
          label="Delete chat"
          danger
          onClick={() => {
            onClose();
            onDelete();
          }}
        />
      </div>
    </Dialog>
  );
}

export function MoveThreadSheet({
  thread,
  folders,
  entries,
  onClose,
  onMoveToRoot,
  onMoveToFolder,
  onReorder,
}: {
  thread: AgentThreadSummary;
  folders: AgentFolder[];
  entries: ProjectTreeEntry[];
  onClose: () => void;
  onMoveToRoot: () => void;
  onMoveToFolder: (folderId: string) => void;
  onReorder: (direction: "up" | "down") => void;
}) {
  const projectFolders = folders.filter(
    (folder) => folder.projectId === thread.projectId,
  );
  const folderIds = new Set(projectFolders.map((folder) => folder.id));
  const currentFolderId =
    thread.folderId && folderIds.has(thread.folderId)
      ? thread.folderId
      : undefined;
  const canMoveUp = moveThreadOrder(entries, thread.id, "up") !== entries;
  const canMoveDown = moveThreadOrder(entries, thread.id, "down") !== entries;
  return (
    <Dialog
      open
      title="Move or reorder"
      description={thread.title}
      closeButton
      className="agents-action-sheet"
      onClose={onClose}
    >
      <div className="agents-sheet-groups">
        <section className="agents-sheet-group" aria-label="Move to">
          <h3 className="agents-sheet-label">Move to</h3>
          <div
            className="agents-sheet-options"
            role="radiogroup"
            aria-label="Move to"
          >
            <Button
              variant="ghost"
              role="radio"
              aria-checked={!currentFolderId}
              className={`agents-sheet-option${!currentFolderId ? " selected" : ""}`}
              onClick={() => {
                if (!currentFolderId) onClose();
                else onMoveToRoot();
              }}
            >
              <FolderOpen size={18} />
              <span className="agents-sheet-option-text">
                <strong>Project root</strong>
                <small>Top level of this project</small>
              </span>
              {!currentFolderId ? <Check size={16} /> : null}
            </Button>
            {projectFolders.map((folder) => {
              const selected = folder.id === currentFolderId;
              return (
                <Button
                  key={folder.id}
                  variant="ghost"
                  role="radio"
                  aria-checked={selected}
                  className={`agents-sheet-option${selected ? " selected" : ""}`}
                  onClick={() => {
                    if (selected) onClose();
                    else onMoveToFolder(folder.id);
                  }}
                >
                  <Folder size={18} />
                  <span className="agents-sheet-option-text">
                    <strong>{folder.name}</strong>
                  </span>
                  {selected ? <Check size={16} /> : null}
                </Button>
              );
            })}
          </div>
        </section>
        <section className="agents-sheet-group" aria-label="Order">
          <h3 className="agents-sheet-label">Order</h3>
          <div className="agents-sheet-actions agents-sheet-order">
            <SheetAction
              icon={<ArrowUp size={18} />}
              label="Move up"
              disabled={!canMoveUp}
              onClick={() => onReorder("up")}
            />
            <SheetAction
              icon={<ArrowDown size={18} />}
              label="Move down"
              disabled={!canMoveDown}
              onClick={() => onReorder("down")}
            />
          </div>
        </section>
      </div>
    </Dialog>
  );
}
