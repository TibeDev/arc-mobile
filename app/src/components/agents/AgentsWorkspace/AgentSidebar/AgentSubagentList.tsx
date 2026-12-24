import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "../../../../ui";
import type { AgentThreadSummary } from "../../../../lib/agents/types";
import AgentStatusDot from "../../common/AgentStatusDot";

export default function AgentSubagentList({
  threadId,
  subagents,
  activeSubagentId,
  onOpenSubagent,
}: {
  threadId: string;
  subagents: AgentThreadSummary["subagents"];
  activeSubagentId: string | null;
  onOpenSubagent: (subagentId: string) => void;
}) {
  const [showAll, setShowAll] = useState<Set<string>>(new Set());
  const rows: ReactNode[] = [];
  const renderSubagents = (
    parentId: string | undefined,
    depth: number,
  ) => {
    const children = subagents.filter(
      (subagent) => (subagent.parentSubagentId ?? undefined) === parentId,
    );
    if (!children.length) return;
    const showAllKey = `${threadId}:${parentId ?? "root"}`;
    const visible = showAll.has(showAllKey) ? children : children.slice(0, 20);
    for (const subagent of visible) {
      rows.push(
        <li
          key={subagent.id}
          className={`agents-subagent-row${subagent.id === activeSubagentId ? " active" : ""}`}
          style={
            {
              "--agents-subagent-depth": Math.min(depth, 2),
            } as CSSProperties
          }
        >
          <Button
            variant="ghost"
            className="agents-subagent-button"
            aria-current={subagent.id === activeSubagentId ? "true" : undefined}
            onClick={() => onOpenSubagent(subagent.id)}
          >
            <AgentStatusDot status={subagent.status} />
            <span className="agents-subagent-title">
              {subagent.title || subagent.agent || "Subagent"}
            </span>
            {subagent.lastActivity ? (
              <span className="agents-subagent-activity">
                {subagent.lastActivity}
              </span>
            ) : null}
          </Button>
        </li>,
      );
      renderSubagents(subagent.id, depth + 1);
    }
    if (children.length > visible.length) {
      rows.push(
        <li key={`${showAllKey}:more`} className="agents-subagent-more">
          <Button
            variant="ghost"
            size="sm"
            className="agents-subagent-showall"
            onClick={() => setShowAll((current) => new Set(current).add(showAllKey))}
          >
            Show all
          </Button>
        </li>,
      );
    }
  };
  renderSubagents(undefined, 0);
  return <>{rows}</>;
}
