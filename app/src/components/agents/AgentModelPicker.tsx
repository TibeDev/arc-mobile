import { useEffect, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import type { AgentModel, AgentProviderInstance } from "../../lib/agents/types";
import { Button, Input } from "../../ui";
import ProviderIcon from "./ProviderIcon";
import usePopoverMaxHeight from "./usePopoverMaxHeight";

export default function AgentModelPicker({
  providers,
  providerId,
  onProviderChange,
  models,
  modelKey,
  onModelChange,
  providerRunning,
}: {
  providers: AgentProviderInstance[];
  providerId: string;
  onProviderChange: (providerId: string) => void;
  models: AgentModel[];
  modelKey: string;
  onModelChange: (key: string) => void;
  providerRunning: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const maxHeight = usePopoverMaxHeight(open, rootRef);
  const selected = models.find(
    (model) => `${model.providerID}/${model.modelID}` === modelKey,
  );
  const provider = providers.find((entry) => entry.id === providerId);
  const terminal = provider?.kind === "terminal";
  const protocolProviders = providers.filter(
    (entry) => entry.kind !== "terminal",
  );
  const terminalProviders = providers.filter(
    (entry) => entry.kind === "terminal",
  );
  const fallbackName = terminal
    ? provider.label
    : modelKey
      ? modelKey.split("/").pop()
      : "";
  const filtered = models.filter((model) =>
    `${model.name} ${model.providerName}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (key: string) => {
    onModelChange(key);
    setOpen(false);
  };

  return (
    <div className="agents-model-picker" ref={rootRef}>
      <Button
        variant="ghost"
        size="sm"
        className="agents-model-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={selected?.name || fallbackName || "Select model"}
        onClick={() => setOpen((value) => !value)}
      >
        <ProviderIcon driver={provider?.driver ?? "opencode"} />
        <span>{selected?.name || fallbackName || "Select model"}</span>
      </Button>
      {open ? (
        <div
          className="agents-model-popover"
          role="dialog"
          aria-label="Model"
          style={maxHeight ? { maxHeight } : undefined}
        >
          <div className="agents-model-popover-main">
            {terminal ? (
              <p className="agents-model-empty">
                {provider.label} picks its model in its own terminal.
              </p>
            ) : (
              <>
                <label className="agents-model-search">
                  <Search size={14} />
                  <Input
                    autoFocus
                    type="text"
                    value={query}
                    placeholder="Search models..."
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <div className="agents-model-popover-list">
                  {filtered.map((model) => {
                    const key = `${model.providerID}/${model.modelID}`;
                    const active = key === modelKey;
                    return (
                      <button
                        type="button"
                        key={key}
                        className={`agents-model-option${active ? " selected" : ""}`}
                        onClick={() => choose(key)}
                      >
                        <span>
                          {model.name}
                          <small>{model.providerName}</small>
                        </span>
                        {active ? <Check size={15} /> : null}
                      </button>
                    );
                  })}
                  {filtered.length === 0 ? (
                    <p className="agents-model-empty">
                      {providerRunning ? "No models found." : "Loading models..."}
                    </p>
                  ) : null}
                </div>
              </>
            )}
          </div>
          <div className="agents-model-popover-providers">
            <h4>Provider</h4>
            {protocolProviders.map((entry) => (
              <button
                type="button"
                key={entry.id}
                className={entry.id === providerId ? "selected" : ""}
                onClick={() => {
                  onProviderChange(entry.id);
                  setQuery("");
                }}
              >
                <span>
                  <ProviderIcon driver={entry.driver} size={15} />
                  {entry.label}
                </span>
                {entry.id === providerId ? <Check size={15} /> : null}
              </button>
            ))}
            {terminalProviders.length ? (
              <>
                <h4>Terminal</h4>
                {terminalProviders.map((entry) => (
                  <button
                    type="button"
                    key={entry.id}
                    className={entry.id === providerId ? "selected" : ""}
                    onClick={() => {
                      onProviderChange(entry.id);
                      setQuery("");
                    }}
                  >
                    <span>
                      <ProviderIcon driver={entry.driver} size={15} />
                      {entry.label}
                    </span>
                    {entry.id === providerId ? <Check size={15} /> : null}
                  </button>
                ))}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
