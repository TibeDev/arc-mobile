import type { ReactNode } from "react";
import "./Card.css";

export type CardProps = {
  header?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
  variant?: "flat" | "raised" | "danger";
};

export default function Card({
  header,
  actions,
  footer,
  children,
  className = "",
  variant = "raised",
}: CardProps) {
  return (
    <section className={`ui-card ui-card--${variant} ${className}`.trim()}>
      {(header || actions) && (
        <div className="ui-card-header">
          {header && <div className="ui-card-title">{header}</div>}
          {actions && <div className="ui-card-actions">{actions}</div>}
        </div>
      )}
      {children && <div className="ui-card-body">{children}</div>}
      {footer && <div className="ui-card-footer">{footer}</div>}
    </section>
  );
}
