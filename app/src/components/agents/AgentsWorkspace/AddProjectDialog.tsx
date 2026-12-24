import { FolderPlus, Github } from "lucide-react";
import { Button, Dialog } from "../../../ui";

export default function AddProjectDialog({
  onLocal,
  onGithub,
  onClose,
}: {
  onLocal: () => void;
  onGithub: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      title="Add project"
      size="sm"
      className="agents-add-project-dialog"
      closeButton
      onClose={onClose}
    >
      <div className="agents-add-project-choices">
        <Button variant="ghost" className="agents-add-project-choice" onClick={onLocal}>
          <FolderPlus size={20} />
          <span>
            <strong>Local project</strong>
            <small>Open a folder on this computer.</small>
          </span>
        </Button>
        <Button variant="ghost" className="agents-add-project-choice" onClick={onGithub}>
          <Github size={20} />
          <span>
            <strong>Clone from GitHub</strong>
            <small>Choose a repository and clone it.</small>
          </span>
        </Button>
      </div>
    </Dialog>
  );
}
