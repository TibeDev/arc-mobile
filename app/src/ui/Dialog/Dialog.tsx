import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { registerBackHandler } from "../../lib/back";
import IconButton from "../IconButton/IconButton";
import "./Dialog.css";

export type DialogProps = {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnBackdrop?: boolean;
  closeButton?: boolean;
  className?: string;
  children?: ReactNode;
};

function firstFocusable(dialog: HTMLDialogElement) {
  return dialog.querySelector<HTMLElement>(
    "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])",
  );
}

export default function Dialog({
  open,
  title,
  description,
  onClose,
  footer,
  size = "md",
  initialFocusRef,
  closeOnBackdrop = true,
  closeButton = false,
  className = "",
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      const target = initialFocusRef?.current ?? firstFocusable(dialog);
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
      triggerRef.current = null;
    }
  }, [open, initialFocusRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) dialog.close();
      const trigger = triggerRef.current;
      if (trigger?.isConnected) trigger.focus();
      triggerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [open, onClose]);

  return (
    <dialog
      ref={dialogRef}
      className={`ui-dialog ui-dialog--${size} ${className}`.trim()}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      {closeButton && (
        <IconButton
          label="Close dialog"
          className="ui-dialog-close"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      )}
      <div className="ui-dialog-header">
        <h2 className="ui-dialog-title" id={titleId}>
          {title}
        </h2>
        {description && (
          <p className="ui-dialog-description" id={descriptionId}>
            {description}
          </p>
        )}
      </div>
      {children && <div className="ui-dialog-body">{children}</div>}
      {footer && <div className="ui-dialog-footer">{footer}</div>}
    </dialog>
  );
}
