import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Check, Search, X } from "lucide-react";
import type { AgentModel, AgentProviderInstance } from "../../lib/agents/types";
import { Button, IconButton, Input } from "../../ui";
import ProviderIcon from "./ProviderIcon";

export default function AgentModelPicker({
  providers,
  providerId,
  onProviderChange,
  models,
  modelKey,
  variant = "",
  onModelChange,
  providerRunning,
}: {
  providers: AgentProviderInstance[];
  providerId: string;
  onProviderChange: (providerId: string) => void;
  models: AgentModel[];
  modelKey: string;
  variant?: string;
  onModelChange: (key: string, variant?: string) => void;
  providerRunning: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startY: number;
    startTime: number;
    pointerId: number;
  } | null>(null);
  const protocolProviders = providers.filter(
    (entry) => entry.kind !== "terminal",
  );
  const provider = protocolProviders.find((entry) => entry.id === providerId);
  const selected = models.find(
    (model) => `${model.providerID}/${model.modelID}` === modelKey,
  );
  const fallbackName = modelKey ? modelKey.split("/").pop() : "";
  const filtered = models.filter((model) =>
    `${model.name} ${model.providerName}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const choose = (key: string, nextVariant?: string) => {
    onModelChange(key, nextVariant);
    setOpen(false);
  };

  const startSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, input, label")) return;
    dragRef.current = {
      startY: event.clientY,
      startTime: performance.now(),
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const moveSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setDragY(Math.max(0, event.clientY - drag.startY));
  };

  const endSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    const travel = Math.max(0, event.clientY - drag.startY);
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const threshold = Math.min(150, (sheetRef.current?.offsetHeight ?? 560) * 0.24);
    setDragging(false);
    setDragY(0);
    if (travel > threshold || travel / elapsed > 0.65) setOpen(false);
  };

  return (
    <div className="agents-model-picker">
      <Button
        variant="ghost"
        size="sm"
        className="agents-model-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={
          selected?.name
            ? `${selected.name}${variant ? ` · ${variant}` : ""}`
            : fallbackName || "Select model"
        }
        onClick={() => setOpen(true)}
      >
        <ProviderIcon driver={provider?.driver ?? "opencode"} />
        <span>
          {selected?.name || fallbackName || "Select model"}
          {variant ? <em className="agents-model-variant-badge">{variant}</em> : null}
        </span>
      </Button>
      {open
        ? createPortal(
            <div
              className="agents-model-sheet-backdrop"
              role="presentation"
              style={{
                backgroundColor: `rgba(0, 0, 0, ${Math.max(0.2, 0.55 - dragY / 900)})`,
              }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div
                ref={sheetRef}
                className={`agents-model-sheet${dragging ? " dragging" : ""}`}
                style={dragY ? { transform: `translateY(${dragY}px)` } : undefined}
                role="dialog"
                aria-modal="true"
                aria-label="Select model"
              >
                <div
                  className="agents-model-sheet-drag"
                  onPointerDown={startSheetDrag}
                  onPointerMove={moveSheetDrag}
                  onPointerUp={endSheetDrag}
                  onPointerCancel={endSheetDrag}
                >
                  <div className="agents-model-sheet-handle" aria-hidden="true" />
                  <header className="agents-model-sheet-header">
                    <div>
                      <h2>Select model</h2>
                      {provider ? <p>{provider.label}</p> : null}
                    </div>
                    <IconButton
                      label="Close model picker"
                      onClick={() => setOpen(false)}
                    >
                      <X size={17} />
                    </IconButton>
                  </header>
                </div>
                <label className="agents-model-search">
                  <Search size={15} />
                  <Input
                    type="text"
                    value={query}
                    placeholder="Search models"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                {protocolProviders.length > 1 ? (
                  <div
                    className="agents-model-sheet-providers"
                    role="tablist"
                    aria-label="Provider"
                  >
                    {protocolProviders.map((entry) => (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={entry.id === providerId}
                        key={entry.id}
                        className={`agents-model-sheet-provider${entry.id === providerId ? " selected" : ""}`}
                        onClick={() => {
                          onProviderChange(entry.id);
                          setQuery("");
                        }}
                      >
                        <ProviderIcon driver={entry.driver} size={15} />
                        {entry.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="agents-model-sheet-list">
                  {filtered.map((model) => {
                    const key = `${model.providerID}/${model.modelID}`;
                    const active = key === modelKey;
                    const modelVariants = model.variants ?? [];
                    return (
                      <div className="agents-model-row" key={key}>
                        <button
                          type="button"
                          className={`agents-model-option${active ? " selected" : ""}`}
                          onClick={() => {
                            if (modelVariants.length) {
                              onModelChange(
                                key,
                                active && modelVariants.includes(variant)
                                  ? variant
                                  : undefined,
                              );
                            } else {
                              choose(key);
                            }
                          }}
                        >
                          <ProviderIcon driver={provider?.driver ?? "opencode"} size={16} />
                          <span>
                            {model.name}
                            <small>{model.providerName}</small>
                          </span>
                          {active ? <Check size={16} /> : null}
                        </button>
                        {active && modelVariants.length ? (
                          <div className="agents-model-variants" aria-label="Variant">
                            <button
                              type="button"
                              className={`agents-model-variant${!variant ? " selected" : ""}`}
                              onClick={() => choose(key)}
                            >
                              Default
                            </button>
                            {modelVariants.map((entry) => (
                              <button
                                type="button"
                                key={entry}
                                className={`agents-model-variant${variant === entry ? " selected" : ""}`}
                                onClick={() => choose(key, entry)}
                              >
                                {entry}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {filtered.length === 0 ? (
                    <p className="agents-model-empty">
                      {providerRunning ? "No models found." : "Loading models..."}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
