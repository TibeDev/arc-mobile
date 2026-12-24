import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Copy, Info, Wrench } from "lucide-react";
import { Button } from "../../../../ui";
import type {
  AgentItem,
  AgentQuestion,
  AgentUiStatus,
} from "../../../../lib/agents/types";
import AgentMarkdown from "./AgentMarkdown";
import AgentQuestionCard from "./AgentQuestionCard";
import AgentStatusDot from "../../common/AgentStatusDot";
import { copyText } from "../../../../lib/agents/sanitize";

function formatValue(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function ToolItem({ item }: { item: AgentItem }) {
  const status = item.status ?? "running";
  return (
    <article className={`agents-tool agents-tool-${status}`}>
      <header>
        <Wrench size={14} />
        <strong>{item.name ?? "tool"}</strong>
        <span>{status}</span>
      </header>
      {item.input !== undefined && item.input !== null ? (
        <details>
          <summary>
            <ChevronRight
              size={14}
              className="agents-disclosure-chevron"
              aria-hidden="true"
            />
            Input
          </summary>
          <pre>{formatValue(item.input)}</pre>
        </details>
      ) : null}
      {item.output !== undefined && item.output !== null ? (
        <details>
          <summary>
            <ChevronRight
              size={14}
              className="agents-disclosure-chevron"
              aria-hidden="true"
            />
            Output
          </summary>
          <pre>{formatValue(item.output)}</pre>
        </details>
      ) : null}
    </article>
  );
}

function formatElapsed(seconds: number): string {
  const safe = Math.max(1, Math.floor(seconds));
  if (safe < 60) return `${safe} second${safe === 1 ? "" : "s"}`;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  const parts: string[] = [];
  if (hours) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
  if (rest && !hours) parts.push(`${rest} second${rest === 1 ? "" : "s"}`);
  return parts.join(" ") || "1 minute";
}

function activityLabel(items: AgentItem[]): string {
  const tools = items.filter((item) => item.kind === "tool");
  const reasoning = items.some((item) => Boolean(item.reasoning));
  if (tools.some((item) => (item.status ?? "running") === "running")) {
    return "Working";
  }
  const toolText =
    tools.length === 0
      ? ""
      : `${tools.length} tool${tools.length === 1 ? "" : "s"}`;
  if (reasoning && toolText) return `Reasoning + ${toolText}`;
  if (reasoning) return "Reasoning";
  return toolText || "Activity";
}

function elapsedSecondsSince(startedAt: string): number {
  return Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
}

function ActivityStatus({
  status,
  startedAt,
  handoffActive,
  runningTool,
}: {
  status: AgentUiStatus;
  startedAt: string;
  handoffActive: boolean;
  runningTool: boolean;
}) {
  const [elapsed, setElapsed] = useState(() => elapsedSecondsSince(startedAt));
  useEffect(() => {
    const timer = window.setInterval(
      () => setElapsed(elapsedSecondsSince(startedAt)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);
  const label = handoffActive
    ? "Handing over context"
    : runningTool
      ? "Running tool"
      : elapsed < 6
        ? "Thinking"
        : elapsed < 18
          ? "Planning"
          : "Building";
  return (
    <div className="agents-activity" role="status">
      <AgentStatusDot status={status} />
      <span>
        Working for {formatElapsed(elapsed)} · {label}
      </span>
    </div>
  );
}

function ActivityGroup({ items }: { items: AgentItem[] }) {
  return (
    <details className="agents-activity-group">
      <summary>
        <ChevronRight
          size={14}
          className="agents-disclosure-chevron"
          aria-hidden="true"
        />
        {activityLabel(items)}
      </summary>
      <div className="agents-activity-group-body">
        {items.map((item) =>
          item.kind === "tool" ? (
            <ToolItem key={item.id} item={item} />
          ) : (
            <p key={item.id} className="agents-activity-group-reasoning">
              {item.reasoning}
            </p>
          ),
        )}
      </div>
    </details>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="agents-message-action"
      aria-label={copied ? "Copied" : "Copy response"}
      onClick={() => {
        void copyText(text)
          .then(() => setCopied(true))
          .catch(() => undefined);
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function ItemView({ item }: { item: AgentItem }) {
  if (item.kind === "user") {
    return (
      <article className="agents-message agents-message-user">
        <div className="agents-message-bubble">{item.text}</div>
      </article>
    );
  }
  if (item.kind === "assistant") {
    return (
      <article className="agents-message agents-message-assistant">
        {item.text ? <AgentMarkdown text={item.text} /> : null}
        {item.text ? (
          <div className="agents-message-actions">
            <CopyButton text={item.text} />
          </div>
        ) : null}
      </article>
    );
  }
  if (item.kind === "tool") return <ToolItem item={item} />;
  if (item.kind === "error") {
    return (
      <article className="agents-notice agents-notice-error">
        <AlertTriangle size={14} />
        <span>{item.message}</span>
      </article>
    );
  }
  return (
    <article className="agents-notice">
      <Info size={14} />
      <span>{item.text}</span>
    </article>
  );
}

function AgentTranscript({
  items,
  questions = [],
  activity,
  workedFor,
}: {
  items: AgentItem[];
  questions?: AgentQuestion[];
  activity?: {
    status: AgentUiStatus;
    startedAt: string;
    handoffActive: boolean;
    runningTool: boolean;
  };
  workedFor?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const onScroll = () => {
      stickToBottom.current =
        node.scrollHeight - node.scrollTop - node.clientHeight < 48;
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const node = scroller.current;
    if (node && stickToBottom.current) node.scrollTop = node.scrollHeight;
  }, [items, activity?.status, workedFor, questions]);
  const entries = useMemo(() => {
    const combined = [
      ...items.map((item) => ({
        key: `item:${item.id}`,
        createdAt: item.createdAt,
        item,
      })),
      ...questions
        .filter((question) => question.status !== "pending")
        .map((question) => ({
          key: `question:${question.id}`,
          createdAt: question.createdAt,
          question,
        })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return combined.slice(Math.max(0, combined.length - 500));
  }, [items, questions]);
  const hidden = Math.max(0, items.length + questions.filter((question) => question.status !== "pending").length - 500);
  type TranscriptEntry =
    | { kind: "item"; key: string; item: AgentItem }
    | { kind: "question"; key: string; question: AgentQuestion }
    | { kind: "activity"; key: string; items: AgentItem[] };
  const renderedEntries = useMemo(() => {
    const output: TranscriptEntry[] = [];
    let group: AgentItem[] = [];
    let groupKey = "";
    const flushGroup = () => {
      if (!group.length) return;
      output.push({ kind: "activity", key: groupKey, items: group });
      group = [];
    };
    for (const entry of entries) {
      if ("question" in entry) {
        flushGroup();
        output.push({
          kind: "question",
          key: entry.key,
          question: entry.question,
        });
        continue;
      }
      const { item } = entry;
      if (item.kind === "tool") {
        if (!group.length) groupKey = `activity:${entry.key}`;
        group.push(item);
        continue;
      }
      if (item.kind === "assistant") {
        if (item.reasoning) {
          if (!group.length) groupKey = `activity:${entry.key}`;
          group.push(item);
        }
        const body =
          item.text && item.text !== item.reasoning ? item.text : undefined;
        if (body) {
          flushGroup();
          output.push({
            kind: "item",
            key: entry.key,
            item: { ...item, text: body, reasoning: undefined },
          });
        }
        continue;
      }
      flushGroup();
      output.push({ kind: "item", key: entry.key, item });
    }
    flushGroup();
    return output;
  }, [entries]);
  return (
    <div
      className="agents-transcript"
      role="log"
      aria-live={activity ? "off" : "polite"}
      ref={scroller}
    >
      {hidden ? (
        <p className="agents-transcript-truncated">
          {hidden} earlier items are kept on disk.
        </p>
      ) : null}
      {renderedEntries.map((entry) => {
        if (entry.kind === "activity") {
          return <ActivityGroup key={entry.key} items={entry.items} />;
        }
        if (entry.kind === "question") {
          return (
            <AgentQuestionCard
              key={entry.key}
              question={entry.question}
              onRespond={() => undefined}
              onReject={() => undefined}
            />
          );
        }
        return <ItemView key={entry.key} item={entry.item} />;
      })}
      {activity ? (
        <ActivityStatus
          status={activity.status}
          startedAt={activity.startedAt}
          handoffActive={activity.handoffActive}
          runningTool={activity.runningTool}
        />
      ) : workedFor ? (
        <p className="agents-worked">{workedFor}</p>
      ) : null}
    </div>
  );
}

export default memo(AgentTranscript);
