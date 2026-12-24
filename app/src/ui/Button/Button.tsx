import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./Button.css";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  iconOnly?: boolean;
  loading?: boolean;
  children?: ReactNode;
};

export default function Button({
  variant = "secondary",
  size = "md",
  iconOnly = false,
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const classes = [
    "action-button",
    `action-button--${variant}`,
    size !== "md" ? `action-button--${size}` : "",
    iconOnly ? "action-button--compact" : "",
    loading ? "is-loading" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...props}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && <span className="ui-button-spinner" aria-hidden="true" />}
      <span className="ui-button-content">{children}</span>
    </button>
  );
}
