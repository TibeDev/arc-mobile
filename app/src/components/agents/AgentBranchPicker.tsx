import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "../../lib/transport";
import { errorMessage } from "../../lib/errors";
import { Check, GitBranch } from "lucide-react";
import { Button } from "../../ui";

type BranchStatus = {
  isRepo: boolean;
  branch?: string | null;
  branches: string[];
};

type PopoverBox = {
  left: number;
  bottom: number;
  width: number;
  maxHeight: number;
};

export default function AgentBranchPicker({ root }: { root: string }) {
  const [status, setStatus] = useState<BranchStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [box, setBox] = useState<PopoverBox | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const load = async () => {
    const request = ++requestRef.current;
    try {
      const next = await invoke<BranchStatus>("github_status", { root });
      if (request !== requestRef.current) return;
      setStatus(next);
      setError("");
    } catch (loadError) {
      if (request !== requestRef.current) return;
      setStatus(null);
      setError(errorMessage(loadError));
    }
  };

  useEffect(() => {
    setStatus(null);
    setOpen(false);
    setError("");
    void load();
  }, [root]);

  useLayoutEffect(() => {
    if (!open) {
      setBox(null);
      return;
    }
    const update = () => {
      const trigger = rootRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const margin = 12;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(280, Math.max(160, viewportWidth - margin * 2));
      const left = Math.max(
        margin,
        Math.min(rect.left, viewportWidth - width - margin),
      );
      const bottom = Math.max(margin, viewportHeight - rect.top + 8);
      const maxHeight = Math.max(
        120,
        Math.min(320, rect.top - margin - 8),
      );
      setBox({ left, bottom, width, maxHeight });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!status?.isRepo) return null;

  const choose = async (branch: string) => {
    if (branch === status.branch) {
      setOpen(false);
      return;
    }
    try {
      await invoke("github_switch_branch", { root, branch });
      setOpen(false);
      await load();
    } catch (switchError) {
      setError(errorMessage(switchError));
    }
  };

  return (
    <div className="agents-branch-picker" ref={rootRef}>
      <Button
        variant="ghost"
        size="sm"
        className="agents-model-trigger agents-branch-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Switch project branch${status.branch ? ` (${status.branch})` : ""}`}
        onClick={() => {
          if (!open) void load();
          setOpen((value) => !value);
        }}
      >
        <GitBranch size={15} />
        <span>{status.branch || "No branch"}</span>
      </Button>
      {open && box
        ? createPortal(
            <div
              ref={popoverRef}
              className="agents-branch-popover"
              role="menu"
              aria-label="Branches"
              style={{
                left: box.left,
                bottom: box.bottom,
                width: box.width,
                maxHeight: box.maxHeight,
              }}
            >
              {status.branches.map((branch) => (
                <button
                  type="button"
                  key={branch}
                  role="menuitemradio"
                  aria-checked={branch === status.branch}
                  className={branch === status.branch ? "selected" : ""}
                  onClick={() => void choose(branch)}
                >
                  <span>{branch}</span>
                  {branch === status.branch ? <Check size={15} /> : null}
                </button>
              ))}
              {status.branches.length === 0 ? (
                <p className="agents-model-empty">No branches found.</p>
              ) : null}
              {error ? <p className="agents-branch-error">{error}</p> : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
