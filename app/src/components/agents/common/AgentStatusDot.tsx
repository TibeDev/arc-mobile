import {
  AlertTriangle,
  Check,
  CircleHelp,
  LoaderCircle,
  Minus,
} from "lucide-react";
import type { AgentSubagent, AgentUiStatus } from "../../../lib/agents/types";

type AgentStatus = AgentUiStatus | AgentSubagent["status"];

const LABELS: Record<AgentStatus, string> = {
  idle: "Idle",
  working: "Working",
  "needs-input": "Needs input",
  done: "Done",
  error: "Error",
  starting: "Starting",
  running: "Running",
  waiting: "Waiting",
  completed: "Done",
  failed: "Error",
  unknown: "Unknown",
};

export default function AgentStatusDot({ status }: { status: AgentStatus }) {
  const label = LABELS[status] ?? status;
  const visualStatus =
    status === "starting" || status === "running"
      ? "working"
      : status === "waiting"
        ? "needs-input"
        : status === "completed"
          ? "done"
          : status === "failed"
            ? "error"
            : status === "unknown"
              ? "idle"
              : status;
  const size = 12;
  const icon =
    status === "working" || status === "starting" || status === "running" ? (
      <LoaderCircle size={size} className="agents-status-spin" />
    ) : status === "needs-input" || status === "waiting" ? (
      <CircleHelp size={size} />
    ) : status === "done" || status === "completed" ? (
      <Check size={size} />
    ) : status === "error" || status === "failed" ? (
      <AlertTriangle size={size} />
    ) : (
      <Minus size={size} />
    );
  return (
    <span
      className={`agents-status-icon agents-status-${visualStatus}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {icon}
    </span>
  );
}
