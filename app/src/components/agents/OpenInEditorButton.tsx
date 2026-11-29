import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { OpenInEditor } from "../../lib/agents/types";
import EditorIcon from "./EditorIcon";

const LABELS: Record<OpenInEditor, string> = {
  arc: "Open in Arc",
  vscode: "Open in VS Code",
  cursor: "Open in Cursor",
  zed: "Open in Zed",
};

export default function OpenInEditorButton({
  editor,
  editors,
  targetPath,
  onOpen,
  onChange,
}: {
  editor: OpenInEditor;
  editors: OpenInEditor[];
  targetPath: string;
  onOpen: (editor: OpenInEditor, path: string) => void;
  onChange: (editor: OpenInEditor) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as HTMLElement)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="agents-open-in" ref={rootRef}>
      <button
        type="button"
        className="agents-open-in-main"
        onClick={() => onOpen(editor, targetPath)}
      >
        <EditorIcon editor={editor} />
        {LABELS[editor]}
      </button>
      <button
        type="button"
        className="agents-open-in-toggle"
        aria-label="Choose editor"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown size={14} />
      </button>
      {open ? (
        <div className="agents-row-menu" role="menu">
          {editors.map((entry) => (
            <button
              key={entry}
              type="button"
              role="menuitem"
              onClick={() => {
                onChange(entry);
                setOpen(false);
                onOpen(entry, targetPath);
              }}
            >
              <EditorIcon editor={entry} />
              {LABELS[entry]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
