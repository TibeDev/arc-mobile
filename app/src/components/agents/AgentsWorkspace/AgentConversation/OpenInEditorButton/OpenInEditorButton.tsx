import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { OpenInEditor } from "../../../../../lib/agents/types";
import EditorIcon from "./EditorIcon";
import { Button, IconButton } from "../../../../../ui";

const LABELS: Record<OpenInEditor, string> = {
  arc: "Arc",
  vscode: "VS Code",
  cursor: "Cursor",
  zed: "Zed",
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
      <Button
        variant="ghost"
        size="sm"
        className="agents-open-in-main"
        onClick={() => onOpen(editor, targetPath)}
      >
        <EditorIcon editor={editor} size={15} />
        Open in {LABELS[editor]}
      </Button>
      <IconButton
        label="Choose editor"
        size="sm"
        className="agents-open-in-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown size={14} />
      </IconButton>
      {open ? (
        <div className="agents-row-menu agents-open-in-menu" role="menu">
          {editors.map((entry) => (
            <button
              key={entry}
              type="button"
              role="menuitem"
              className="agents-open-in-option"
              onClick={() => {
                onChange(entry);
                setOpen(false);
                onOpen(entry, targetPath);
              }}
            >
              <EditorIcon editor={entry} size={16} />
              <span>{LABELS[entry]}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
