import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./IconButton.css";

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md";
  active?: boolean;
  variant?: "ghost" | "secondary";
  children: ReactNode;
};

export default function IconButton({
  label,
  size = "md",
  active = false,
  variant = "ghost",
  className = "",
  children,
  type = "button",
  ...props
}: IconButtonProps) {
  const classes = [
    "icon-button",
    `icon-button--${variant}`,
    size !== "md" ? `icon-button--${size}` : "",
    active ? "is-active" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...props}
      type={type}
      className={classes}
      aria-label={label}
      title={props.title ?? label}
      aria-pressed={active || undefined}
    >
      {children}
    </button>
  );
}
