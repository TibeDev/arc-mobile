import { createPortal } from "react-dom";
import { FolderPlus, Github, X } from "lucide-react";

export default function AddProjectDialog({
  onLocal,
  onGithub,
  onClose,
}: {
  onLocal: () => void;
  onGithub: () => void;
  onClose: () => void;
}) {
  return createPortal(
    <div
      className="agents-modal-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="agents-modal agents-add-project-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Add project"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2>Add project</h2>
          <button
            type="button"
            className="agents-icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <button type="button" className="agents-add-project-choice" onClick={onLocal}>
          <FolderPlus size={20} />
          <span>
            <strong>Local project</strong>
            <small>Open a folder on this computer.</small>
          </span>
        </button>
        <button type="button" className="agents-add-project-choice" onClick={onGithub}>
          <Github size={20} />
          <span>
            <strong>Clone from GitHub</strong>
            <small>Choose a repository and clone it.</small>
          </span>
        </button>
      </section>
    </div>,
    document.querySelector(".app-shell") ?? document.body,
  );
}
