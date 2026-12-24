import { Check, ChevronDown, FolderGit2 } from "lucide-react";
import type { AgentProject } from "../../../../lib/agents/types";
import { Button, Dialog } from "../../../../ui";

export default function AgentProjectSwitcher({
  projects,
  projectId,
  projectName,
  open,
  onOpenChange,
  onSwitchProject,
}: {
  projects: AgentProject[];
  projectId: string;
  projectName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSwitchProject: (projectId: string) => void;
}) {
  return (
    <>
      <Button
        variant="ghost"
        className="agents-start-project-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Switch project"
        onClick={() => onOpenChange(true)}
      >
        {projectName}
        <ChevronDown size={14} />
      </Button>
      <Dialog
        open={open}
        title="Switch project"
        className="agents-action-sheet agents-project-sheet"
        closeButton
        onClose={() => onOpenChange(false)}
      >
        <div
          className="agents-project-sheet-list"
          role="radiogroup"
          aria-label="Projects"
        >
          {projects.map((project) => {
            const selected = project.id === projectId;
            return (
              <Button
                key={project.id}
                variant="ghost"
                role="radio"
                aria-checked={selected}
                className={`agents-project-sheet-option${selected ? " selected" : ""}`}
                onClick={() => {
                  if (project.id !== projectId) onSwitchProject(project.id);
                }}
              >
                <FolderGit2 size={16} className="agents-project-sheet-icon" />
                <span className="agents-project-sheet-text">
                  <strong>{project.name}</strong>
                  <small>{project.path}</small>
                </span>
                {selected ? <Check size={16} className="agents-project-sheet-check" /> : null}
              </Button>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
