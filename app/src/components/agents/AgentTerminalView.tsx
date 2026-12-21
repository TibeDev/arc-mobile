import { useEffect, useRef, useState } from "react";
import { errorMessage } from "../../lib/errors";
import {
  agentsApi,
  subscribeTerminalResync,
  subscribeTerminalUpdates,
} from "../../lib/agents/api";
import type {
  AgentProviderInstance,
  AgentTerminalSnapshot,
} from "../../lib/agents/types";
import { onTransportChange } from "../../lib/transport";
import ProviderIcon from "./ProviderIcon";

const statusLabels: Record<AgentTerminalSnapshot["status"], string> = {
  "not-running": "Not running",
  starting: "Starting",
  running: "Live",
  stopped: "Stopped",
  error: "Error",
};

export default function AgentTerminalView({
  threadId,
  provider,
  cwd,
  enabled = true,
}: {
  threadId: string;
  provider: AgentProviderInstance;
  cwd?: string;
  enabled?: boolean;
}) {
  const [snapshot, setSnapshot] = useState<AgentTerminalSnapshot | null>(null);
  const [error, setError] = useState("");
  const scroller = useRef<HTMLPreElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let unlistenResync: (() => void) | undefined;
    let receivedEvent = false;
    const apply = (next: AgentTerminalSnapshot) => {
      if (disposed) return;
      setSnapshot(next);
      setError("");
    };
    const load = () => {
      void agentsApi
        .terminalSnapshot(threadId)
        .then((next) => {
          if (!disposed && !receivedEvent) apply(next);
        })
        .catch((error_: unknown) => {
          if (!disposed) setError(errorMessage(error_));
        });
    };
    void subscribeTerminalUpdates(threadId, (next) => {
      receivedEvent = true;
      apply(next);
    })
      .then((stop) => {
        if (disposed) stop();
        else {
          unlisten = stop;
          receivedEvent = false;
          load();
        }
      })
      .catch((error_: unknown) => {
        if (!disposed) setError(errorMessage(error_));
      });
    void subscribeTerminalResync(() => {
      receivedEvent = false;
      load();
    })
      .then((stop) => {
        if (disposed) stop();
        else unlistenResync = stop;
      })
      .catch(() => undefined);
    const onFocus = () => {
      receivedEvent = false;
      load();
    };
    window.addEventListener("focus", onFocus);
    const offTransport = onTransportChange(() => {
      receivedEvent = false;
      load();
    });
    return () => {
      disposed = true;
      unlisten?.();
      unlistenResync?.();
      offTransport();
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, threadId]);

  useEffect(() => {
    const node = scroller.current;
    if (!node || !stickToBottom.current) return;
    node.scrollTop = node.scrollHeight;
  }, [snapshot?.content, snapshot?.sessionId, snapshot?.status]);

  const activeSnapshot = enabled ? snapshot : null;
  const activeError = enabled ? error : "";
  const status = activeSnapshot?.status ?? "not-running";
  const content = activeSnapshot?.content ?? "";
  const showContent = content.length > 0 && status !== "not-running";
  const showPlaceholder = !activeError && !showContent && status === "not-running";
  const showStarting = !activeError && !showContent && status === "starting";

  return (
    <div className="agents-terminal-view">
      <div className="agents-terminal-header">
        <ProviderIcon driver={provider.driver} size={15} />
        <span className="agents-terminal-label">{provider.label}</span>
        <span
          className="agents-terminal-path"
          title={activeSnapshot?.cwd || cwd}
        >
          {activeSnapshot?.cwd || cwd}
        </span>
        <span className={`agents-terminal-status agents-terminal-status-${status}`}>
          {statusLabels[status]}
        </span>
      </div>
      <div
        className="agents-terminal-readonly"
        role="region"
        aria-label={`${provider.label} terminal output (read-only)`}
      >
        {activeError ? (
          <p className="agents-terminal-error" role="alert">
            {activeError}
          </p>
        ) : null}
        {showPlaceholder ? (
          <p className="agents-terminal-placeholder">
            Send a message to start {provider.label} in its terminal.
          </p>
        ) : null}
        {showStarting ? (
          <p className="agents-terminal-placeholder">
            Starting {provider.label}...
          </p>
        ) : null}
        {status === "error" && activeSnapshot?.error ? (
          <p className="agents-terminal-error" role="alert">
            {activeSnapshot.error}
          </p>
        ) : null}
        {status === "stopped" && !activeError ? (
          <p className="agents-terminal-placeholder">
            The terminal process stopped.
          </p>
        ) : null}
        {showContent ? (
          <pre
            ref={scroller}
            className="agents-terminal-screen"
            aria-live="off"
            onScroll={(event) => {
              const node = event.currentTarget;
              stickToBottom.current =
                node.scrollHeight - node.scrollTop - node.clientHeight < 48;
            }}
          >
            {content}
          </pre>
        ) : null}
      </div>
    </div>
  );
}
