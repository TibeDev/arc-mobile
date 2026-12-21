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
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{
    startY: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    pointerId: number;
    offset: number;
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

  const clearFrame = () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  };

  const clearTimer = (ref: { current: number | null }) => {
    if (ref.current !== null) {
      window.clearTimeout(ref.current);
      ref.current = null;
    }
  };

  const resetSheetStyles = () => {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (sheet) {
      sheet.style.transition = "";
      sheet.style.transform = "";
    }
    if (scrim) {
      scrim.style.transition = "";
      scrim.style.opacity = "";
    }
  };

  const applyOffset = (offset: number) => {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (!sheet) return;
    sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
    if (scrim) {
      const height = sheet.offsetHeight || 1;
      scrim.style.opacity = String(
        Math.max(0, Math.min(1, 1 - offset / (height * 0.78))),
      );
    }
  };

  const finishClose = () => {
    clearTimer(closeTimerRef);
    clearTimer(settleTimerRef);
    clearFrame();
    closingRef.current = false;
    dragRef.current = null;
    setDragging(false);
    setClosing(false);
    resetSheetStyles();
    setOpen(false);
  };

  const closeSheet = () => {
    if (closingRef.current) return;
    const sheet = sheetRef.current;
    if (
      !sheet ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      finishClose();
      return;
    }
    closingRef.current = true;
    dragRef.current = null;
    clearFrame();
    clearTimer(settleTimerRef);
    setDragging(false);
    setClosing(true);
    const height = sheet.offsetHeight || window.innerHeight;
    sheet.style.transition =
      "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)";
    sheet.style.transform = `translate3d(0, ${height}px, 0)`;
    if (scrimRef.current) {
      scrimRef.current.style.transition = "opacity 180ms ease";
      scrimRef.current.style.opacity = "0";
    }
    closeTimerRef.current = window.setTimeout(finishClose, 240);
  };

  useEffect(() => {
    if (!open) return;
    closingRef.current = false;
    setClosing(false);
    setDragging(false);
    setQuery("");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(
    () => () => {
      clearFrame();
      clearTimer(closeTimerRef);
      clearTimer(settleTimerRef);
    },
    [],
  );

  const choose = (key: string, nextVariant?: string) => {
    onModelChange(key, nextVariant);
    closeSheet();
  };

  const startSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || closingRef.current) return;
    if ((event.target as HTMLElement).closest("button, input, label")) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    clearFrame();
    clearTimer(settleTimerRef);
    dragRef.current = {
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: performance.now(),
      velocity: 0,
      pointerId: event.pointerId,
      offset: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    sheet.style.transition = "none";
    if (scrimRef.current) scrimRef.current.style.transition = "none";
    setDragging(true);
  };

  const moveSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastTime);
    const deltaY = event.clientY - drag.lastY;
    drag.velocity = drag.velocity * 0.6 + (deltaY / elapsed) * 0.4;
    drag.lastY = event.clientY;
    drag.lastTime = now;
    const sheet = sheetRef.current;
    const limit = sheet ? sheet.offsetHeight + 24 : 600;
    drag.offset = Math.min(limit, Math.max(0, event.clientY - drag.startY));
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        const current = dragRef.current;
        if (current) applyOffset(current.offset);
      });
    }
  };

  const endSheetDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    clearFrame();
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (!sheet) {
      setDragging(false);
      return;
    }
    const height = sheet.offsetHeight || window.innerHeight;
    const travel = Math.max(0, event.clientY - drag.startY);
    const threshold = Math.min(150, height * 0.24);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dismiss =
      event.type !== "pointercancel" &&
      (travel > threshold || drag.velocity > 0.65);
    setDragging(false);
    if (reduced) {
      if (dismiss) finishClose();
      else resetSheetStyles();
      return;
    }
    if (dismiss) {
      closingRef.current = true;
      setClosing(true);
      sheet.style.transition =
        "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)";
      sheet.style.transform = `translate3d(0, ${height}px, 0)`;
      if (scrim) {
        scrim.style.transition = "opacity 180ms ease";
        scrim.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(finishClose, 230);
      return;
    }
    sheet.style.transition =
      "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
    sheet.style.transform = "translate3d(0, 0, 0)";
    if (scrim) {
      scrim.style.transition = "opacity 200ms ease";
      scrim.style.opacity = "1";
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      if (!closingRef.current) resetSheetStyles();
    }, 260);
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
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeSheet();
              }}
            >
              <div
                ref={scrimRef}
                className="agents-model-sheet-scrim"
                aria-hidden="true"
              />
              <div
                ref={sheetRef}
                className={`agents-model-sheet${dragging ? " dragging" : ""}${closing ? " closing" : ""}`}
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
                      onClick={closeSheet}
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
