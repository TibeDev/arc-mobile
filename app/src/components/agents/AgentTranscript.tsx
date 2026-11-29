import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, Info, Wrench } from "lucide-react";
import type { AgentItem, AgentUiStatus } from "../../lib/agents/types";
import { copyText } from "../../lib/agents/sanitize";
import AgentMarkdown from "./AgentMarkdown";
import AgentStatusDot from "./AgentStatusDot";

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
          <summary>Input</summary>
          <pre>{formatValue(item.input)}</pre>
        </details>
      ) : null}
      {item.output !== undefined && item.output !== null ? (
        <details>
          <summary>Output</summary>
          <pre>{formatValue(item.output)}</pre>
        </details>
      ) : null}
    </article>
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
    <button
      type="button"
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
    </button>
  );
}

export default function AgentTranscript({
  items,
  activity,
  workedFor,
}: {
  items: AgentItem[];
  activity?: { status: AgentUiStatus; elapsed: number; label: string };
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
  }, [items, activity, workedFor]);
  const hidden = Math.max(0, items.length - 500);
  const visible = hidden ? items.slice(hidden) : items;
  return (
    <div className="agents-transcript" role="log" aria-live="off" ref={scroller}>
      {hidden ? (
        <p className="agents-transcript-truncated">
          {hidden} earlier items are kept on disk.
        </p>
      ) : null}
      {visible.map((item) => {
        if (item.kind === "user") {
          return (
            <article key={item.id} className="agents-message agents-message-user">
              <div className="agents-message-bubble">{item.text}</div>
            </article>
          );
        }
        if (item.kind === "assistant") {
          return (
            <article key={item.id} className="agents-message agents-message-assistant">
              {item.reasoning ? (
                <details className="agents-reasoning">
                  <summary>Reasoning</summary>
                  <p>{item.reasoning}</p>
                </details>
              ) : null}
              {item.text ? <AgentMarkdown text={item.text} /> : null}
              {item.text ? (
                <div className="agents-message-actions">
                  <CopyButton text={item.text} />
                </div>
              ) : null}
            </article>
          );
        }
        if (item.kind === "tool") {
          return <ToolItem key={item.id} item={item} />;
        }
        if (item.kind === "error") {
          return (
            <article key={item.id} className="agents-notice agents-notice-error">
              <AlertTriangle size={14} />
              <span>{item.message}</span>
            </article>
          );
        }
        return (
          <article key={item.id} className="agents-notice">
            <Info size={14} />
            <span>{item.text}</span>
          </article>
        );
      })}
      {activity ? (
        <div className="agents-activity" role="status">
          <AgentStatusDot status={activity.status} />
          <span>
            Working for {activity.elapsed}s · {activity.label}
          </span>
        </div>
      ) : workedFor ? (
        <p className="agents-worked">{workedFor}</p>
      ) : null}
    </div>
  );
}
