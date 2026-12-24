import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check, Search } from "lucide-react";
import { store } from "../../../lib/agents/store";
import type { AgentModel, AgentProviderInstance } from "../../../lib/agents/types";
import { useAgentsStore } from "../../../lib/agents/useAgentsStore";
import { Button, IconButton, Input } from "../../../ui";
import ProviderIcon from "../../common/ProviderIcon";
import usePopoverMaxHeight from "./usePopoverMaxHeight";

type PickerSelection = {
  providerId: string;
  modelKey: string;
  variant?: string;
};

type PendingSelection = {
  providerId: string;
  modelKey: string;
  variant: string;
};

type ModelEntry = {
  providerInstanceId: string;
  model: AgentModel;
};

export default function AgentModelPicker({
  providers,
  providerId,
  onModelChange,
  modelKey,
  variant: selectedVariant = "",
  providerRunning,
}: {
  providers: AgentProviderInstance[];
  providerId: string;
  onModelChange: (selection: PickerSelection) => void;
  modelKey: string;
  variant?: string;
  providerRunning: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scopeProviderId, setScopeProviderId] = useState(providerId);
  const [pending, setPending] = useState<PendingSelection>({
    providerId,
    modelKey,
    variant: selectedVariant,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const requestedModelsRef = useRef(new Set<string>());
  const { modelsByProvider } = useAgentsStore();
  const maxHeight = usePopoverMaxHeight(open, rootRef);

  useEffect(() => {
    if (!open) return;
    setScopeProviderId(providerId);
    setPending({ providerId, modelKey, variant: selectedVariant });
    setQuery("");
    requestedModelsRef.current = new Set();
  }, [open, providerId, modelKey, selectedVariant]);

  useEffect(() => {
    if (!open) return;
    const entry = providers.find((item) => item.id === scopeProviderId);
    if (!entry || modelsByProvider[entry.id]) return;
    if (requestedModelsRef.current.has(entry.id)) return;
    requestedModelsRef.current.add(entry.id);
    void store.loadProviderModels(entry.id);
  }, [open, scopeProviderId, providers, modelsByProvider]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      window.requestAnimationFrame(() =>
        rootRef.current
          ?.querySelector<HTMLButtonElement>(".agents-model-trigger")
          ?.focus(),
      );
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = modelsByProvider[providerId]?.find(
    (model) => `${model.providerID}/${model.modelID}` === modelKey,
  );
  const provider = providers.find((entry) => entry.id === providerId);
  const fallbackName = modelKey ? modelKey.split("/").pop() ?? "" : "";
  const lowered = query.trim().toLowerCase();
  const searchEntries: ModelEntry[] = [];
  if (lowered) {
    for (const entry of providers) {
      for (const model of modelsByProvider[entry.id] ?? []) {
        if (
          `${model.name} ${model.providerName} ${model.modelID}`
            .toLowerCase()
            .includes(lowered)
        ) {
          searchEntries.push({ providerInstanceId: entry.id, model });
        }
      }
    }
  }
  const scopedEntries: ModelEntry[] = (
    modelsByProvider[scopeProviderId] ?? []
  ).map((model) => ({ providerInstanceId: scopeProviderId, model }));
  const visibleEntries = lowered ? searchEntries : scopedEntries;
  const pendingModel = pending.modelKey
    ? (modelsByProvider[pending.providerId] ?? []).find(
        (model) =>
          `${model.providerID}/${model.modelID}` === pending.modelKey,
      )
    : undefined;
  const variants = pendingModel?.variants ?? [];
  const triggerLabel = selected?.name || fallbackName || "Select model";
  const triggerTitle = selectedVariant
    ? `${triggerLabel} · ${selectedVariant}`
    : triggerLabel;

  const closeAndRestore = () => {
    setOpen(false);
    window.requestAnimationFrame(() =>
      rootRef.current
        ?.querySelector<HTMLButtonElement>(".agents-model-trigger")
        ?.focus(),
    );
  };

  const commit = (selection: PickerSelection) => {
    onModelChange(selection);
    closeAndRestore();
  };

  const selectModel = (entry: ModelEntry) => {
    const key = `${entry.model.providerID}/${entry.model.modelID}`;
    if (entry.model.variants?.length) {
      setScopeProviderId(entry.providerInstanceId);
      setPending((current) => ({
        providerId: entry.providerInstanceId,
        modelKey: key,
        variant:
          current.providerId === entry.providerInstanceId &&
          current.modelKey === key &&
          entry.model.variants?.includes(current.variant)
            ? current.variant
            : "",
      }));
      return;
    }
    commit({ providerId: entry.providerInstanceId, modelKey: key });
  };

  const onPopoverKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndRestore();
      return;
    }
    const popover = popoverRef.current;
    if (!popover) return;
    const items = Array.from(
      popover.querySelectorAll<HTMLElement>("button:not(:disabled)"),
    );
    if (!items.length) return;
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowUp" ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      const active = event.target as HTMLElement;
      if (active.tagName === "INPUT") {
        if (event.key === "ArrowDown" || event.key === "Home") {
          event.preventDefault();
          items[0]?.focus();
          return;
        }
        if (event.key === "ArrowUp" || event.key === "End") {
          event.preventDefault();
          items.at(-1)?.focus();
          return;
        }
      }
      const current = items.indexOf(active);
      let next: number | null = null;
      if (event.key === "Home") next = 0;
      else if (event.key === "End") next = items.length - 1;
      else if (event.key === "ArrowDown") {
        next = current < 0 ? 0 : (current + 1) % items.length;
      } else if (event.key === "ArrowUp") {
        next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      }
      if (next !== null) {
        event.preventDefault();
        items[next]?.focus();
      }
    }
  };

  return (
    <div className="agents-model-picker" ref={rootRef}>
      <Button
        variant="ghost"
        size="sm"
        className="agents-model-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={triggerTitle}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <ProviderIcon driver={provider?.driver ?? "opencode"} />
        <span>
          {triggerLabel}
          {selectedVariant ? ` · ${selectedVariant}` : ""}
        </span>
      </Button>
      {open ? (
        <div
          ref={popoverRef}
          className="agents-model-popover"
          role="dialog"
          aria-label="Model"
          tabIndex={-1}
          style={maxHeight ? { maxHeight } : undefined}
          onKeyDown={onPopoverKeyDown}
        >
          <div
            className="agents-model-rail"
            role="group"
            aria-label="Providers"
          >
            {providers.map((entry) => (
              <IconButton
                key={entry.id}
                label={`Show ${entry.label} models`}
                title={entry.label}
                className={`agents-model-rail-button${entry.id === scopeProviderId ? " selected" : ""}`}
                active={entry.id === scopeProviderId}
                onClick={() => {
                  setScopeProviderId(entry.id);
                  setQuery("");
                }}
              >
                <ProviderIcon driver={entry.driver} size={16} />
              </IconButton>
            ))}
          </div>
          <div className="agents-model-popover-main">
            <div className="agents-model-search">
              <Search size={14} />
              <Input
                autoFocus
                type="text"
                value={query}
                placeholder="Search all models..."
                aria-label="Search models"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="agents-model-popover-list">
              {visibleEntries.map((entry) => {
                const { model, providerInstanceId } = entry;
                const key = `${model.providerID}/${model.modelID}`;
                const active =
                  key === pending.modelKey &&
                  providerInstanceId === pending.providerId;
                return (
                  <Button
                    key={`${providerInstanceId}:${key}`}
                    variant="ghost"
                    className={`agents-model-option${active ? " selected" : ""}`}
                    onClick={() => selectModel(entry)}
                  >
                    <span className="agents-model-option-label">
                      <span>{model.name}</span>
                      <small>{model.providerName}</small>
                    </span>
                    {active ? <Check size={14} /> : null}
                  </Button>
                );
              })}
              {visibleEntries.length === 0 ? (
                <p className="agents-model-empty">
                  {!providerRunning
                    ? "Loading models..."
                    : query.trim()
                      ? "No matching models."
                      : "No models found."}
                </p>
              ) : null}
            </div>
          </div>
          <div
            className="agents-model-variant-column"
            role="group"
            aria-label="Variant"
          >
            <h4>Variant</h4>
            {pendingModel ? (
              <>
                <p className="agents-model-variant-model">
                  <strong>{pendingModel.name}</strong>
                  <small>{pendingModel.providerName}</small>
                </p>
                <div className="agents-model-variant-list">
                  <Button
                    size="sm"
                    variant={!pending.variant ? "secondary" : "ghost"}
                    className={`agents-model-variant${!pending.variant ? " selected" : ""}`}
                    aria-pressed={!pending.variant}
                    onClick={() =>
                      commit({
                        providerId: pending.providerId,
                        modelKey: pending.modelKey,
                      })
                    }
                  >
                    Default
                  </Button>
                  {variants.map((entry) => (
                    <Button
                      size="sm"
                      key={entry}
                      variant={
                        pending.variant === entry ? "secondary" : "ghost"
                      }
                      className={`agents-model-variant${pending.variant === entry ? " selected" : ""}`}
                      aria-pressed={pending.variant === entry}
                      onClick={() =>
                        commit({
                          providerId: pending.providerId,
                          modelKey: pending.modelKey,
                          variant: entry,
                        })
                      }
                    >
                      {entry}
                    </Button>
                  ))}
                </div>
                {variants.length === 0 ? (
                  <p className="agents-model-variant-hint">
                    This model has no extra variants.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="agents-model-empty">
                Select a model to choose a variant.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
