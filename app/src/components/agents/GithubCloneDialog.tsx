import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Github, LoaderCircle, X } from "lucide-react";
import { agentsApi } from "../../lib/agents/api";
import { store } from "../../lib/agents/store";
import { ensureProjectTrusted } from "../../lib/agents/trust";
import type { GithubCliStatus, GithubRepo } from "../../lib/agents/types";

export default function GithubCloneDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const [status, setStatus] = useState<GithubCliStatus | null>(null);
  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      const next = await agentsApi.githubCliStatus();
      setStatus(next);
      if (next.ghInstalled && next.authenticated) {
        setRepos(await agentsApi.githubListRepos());
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const clone = async (repo: GithubRepo) => {
    setBusy(true);
    setError("");
    try {
      const path = await agentsApi.githubCloneRepo(repo.nameWithOwner);
      const project = await store.addProject(path);
      if (project) await ensureProjectTrusted(project);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const search = query.trim().toLowerCase();
  const visible = search
    ? repos.filter((repo) => repo.nameWithOwner.toLowerCase().includes(search))
    : repos;

  return createPortal(
    <div
      className="agents-modal-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="agents-modal agents-clone-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Clone from GitHub"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <Github size={18} />
          <h2>Clone from GitHub</h2>
          <button
            type="button"
            className="agents-icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        {loading ? (
          <p className="agents-dialog-hint">
            <LoaderCircle size={15} className="github-spin" /> Checking GitHub
            setup…
          </p>
        ) : !status?.ghInstalled || !status.authenticated ? (
          <div className="agents-dialog-hint">
            <p>
              Connect GitHub in Arc on your computer, then check again.
            </p>
            <div className="agents-dialog-actions">
              <button
                type="button"
                className="action-button"
                disabled={busy}
                onClick={() => void refresh()}
              >
                Check again
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="agents-clone-search">
              <input
                type="search"
                value={query}
                placeholder="Search repositories"
                aria-label="Search repositories"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <ul className="agents-repo-list">
              {visible.map((repo) => (
                <li key={repo.nameWithOwner}>
                  <div>
                    <strong>{repo.nameWithOwner}</strong>
                    <span className="agents-repo-badge">
                      {repo.isPrivate ? "Private" : "Public"}
                    </span>
                    {repo.description ? <p>{repo.description}</p> : null}
                    <p>{new Date(repo.updatedAt).toLocaleDateString()}</p>
                  </div>
                  <button
                    type="button"
                    className="action-button"
                    disabled={busy}
                    onClick={() => void clone(repo)}
                  >
                    Clone
                  </button>
                </li>
              ))}
              {visible.length === 0 ? (
                <li className="agents-empty-hint">No repositories found.</li>
              ) : null}
            </ul>
            {repos.length >= 200 ? (
              <p className="agents-dialog-hint">
                Showing the 200 most recently updated repositories.
              </p>
            ) : null}
          </>
        )}
        {error ? <div className="agents-dialog-error">{error}</div> : null}
      </section>
    </div>,
    document.querySelector(".app-shell") ?? document.body,
  );
}
