import type { ReactNode } from "react";
import "./EmptyState.css";

export type EmptyStateProps = {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  error?: boolean;
  className?: string;
};

export default function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  error = false,
  className = "",
}: EmptyStateProps) {
  const classes = [
    "ui-empty-state",
    compact ? "ui-empty-state--compact" : "",
    error ? "ui-empty-state--error" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes} role={error ? "alert" : undefined}>
      {icon && <div className="ui-empty-state-icon">{icon}</div>}
      <div className="ui-empty-state-title">{title}</div>
      {description && <div className="ui-empty-state-description">{description}</div>}
      {action && <div className="ui-empty-state-action">{action}</div>}
    </div>
  );
}
