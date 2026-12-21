import { Button } from "../../ui";
import { useEffect, useRef, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { showArcDialog } from "../../lib/dialog";
import type { AgentApproval } from "../../lib/agents/types";

export default function AgentApprovalCard({
  approval,
  onRespond,
}: {
  approval: AgentApproval;
  onRespond: (decision: "once" | "always" | "reject") => void | Promise<void>;
}) {
  const resolved = Boolean(approval.decision);
  const [busy, setBusy] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!resolved) actionsRef.current?.querySelector("button")?.focus();
  }, [resolved]);
  const respond = async (decision: "once" | "always" | "reject") => {
    if (busy) return;
    setBusy(true);
    try {
      await onRespond(decision);
    } finally {
      setBusy(false);
    }
  };
  const confirmAlways = async () => {
    if (busy) return;
    const choice = await showArcDialog({
      title: "Allow this every time?",
      message:
        "The agent will run this kind of action without asking again for this chat.",
      buttons: [
        { label: "Cancel", value: "cancel" },
        { label: "Allow always", value: "always", primary: true, danger: true },
      ],
    });
    if (choice === "always") await respond("always");
  };
  return (
    <article className="agents-card agents-approval" aria-label="Approval request">
      <header>
        <ShieldAlert size={15} />
        <strong>{approval.title}</strong>
      </header>
      {approval.subagentId ? (
        <p className="agents-question-source">
          Subagent: {approval.sourceTitle ?? "Subagent"}
        </p>
      ) : null}
      <p className="agents-approval-detail">{approval.detail}</p>
      {approval.resources?.length ? (
        <ul className="agents-resource-list">
          {approval.resources.map((resource) => (
            <li key={resource}>{resource}</li>
          ))}
        </ul>
      ) : null}
      {resolved ? (
        <p className="agents-card-status">
          {approval.decision === "expired"
            ? "Expired. The provider restarted."
            : `Resolved: ${approval.decision}`}
        </p>
      ) : (
        <div
          ref={actionsRef}
          className="agents-card-actions"
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            const buttons = [
              ...(actionsRef.current?.querySelectorAll("button") ?? []),
            ];
            if (!buttons.length) return;
            event.preventDefault();
            const current = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const offset = event.key === "ArrowRight" ? 1 : -1;
            buttons[(current + offset + buttons.length) % buttons.length].focus();
          }}
        >
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void respond("once")}
          >
            Allow once
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void confirmAlways()}
          >
            Allow always
          </Button>
          <Button
            variant="secondary" className="agents-danger"
            disabled={busy}
            onClick={() => void respond("reject")}
          >
            Deny
          </Button>
        </div>
      )}
    </article>
  );
}
