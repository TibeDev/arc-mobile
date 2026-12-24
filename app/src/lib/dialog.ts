import { registerBackHandler } from "./back";

type DialogButton = {
  label: string;
  value: string;
  primary?: boolean;
  danger?: boolean;
};

let dialogSeq = 0;

function nextId(prefix: string): string {
  dialogSeq += 1;
  return `arc-${prefix}-${dialogSeq}`;
}

function trapFocus(panel: HTMLElement, event: KeyboardEvent) {
  const focusable = [
    ...panel.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => !element.hasAttribute("disabled"));
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function openSheet(panel: HTMLElement, onClose: () => void): () => void {
  const overlay = document.createElement("div");
  overlay.className = "arc-plugin-overlay arc-sheet-overlay";
  overlay.style.zIndex = "500";
  overlay.append(panel);
  const previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "Tab") trapFocus(panel, event);
  };
  const unregisterBack = registerBackHandler(() => {
    onClose();
    return true;
  });
  document.addEventListener("keydown", onKey);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) onClose();
  });
  document.body.append(overlay);
  return () => {
    document.removeEventListener("keydown", onKey);
    unregisterBack();
    overlay.remove();
    previousFocus?.focus?.();
  };
}

export function showArcDialog(options: {
  title: string;
  message: string;
  buttons: DialogButton[];
}): Promise<string | null> {
  return new Promise((resolve) => {
    const panel = document.createElement("div");
    panel.className = "arc-plugin-modal arc-dialog arc-sheet";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    const titleId = nextId("dialog-title");
    panel.setAttribute("aria-labelledby", titleId);
    const title = document.createElement("h2");
    title.className = "arc-dialog-title";
    title.id = titleId;
    title.textContent = options.title;
    const message = document.createElement("div");
    message.className = "arc-dialog-message";
    message.textContent = options.message;
    const actions = document.createElement("div");
    actions.className = "arc-dialog-actions";
    let dispose = () => {};
    const close = (value: string | null) => {
      dispose();
      resolve(value);
    };
    for (const button of options.buttons) {
      const element = document.createElement("button");
      element.type = "button";
      element.className = `action-button${button.primary ? "" : " action-button--secondary"}${button.danger ? " arc-dialog-danger" : ""}`;
      element.textContent = button.label;
      element.addEventListener("click", () => close(button.value));
      actions.append(element);
    }
    panel.append(title, message, actions);
    dispose = openSheet(panel, () => close(null));
    (options.buttons.length
      ? (actions.querySelector("button") as HTMLElement | null)
      : null
    )?.focus();
  });
}

export function showArcDialogWithCheckbox(options: {
  title: string;
  message: string;
  checkboxLabel: string;
  buttons: DialogButton[];
}): Promise<{ value: string; checked: boolean } | null> {
  return new Promise((resolve) => {
    const panel = document.createElement("div");
    panel.className = "arc-plugin-modal arc-dialog arc-sheet";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    const titleId = nextId("dialog-title");
    panel.setAttribute("aria-labelledby", titleId);
    const title = document.createElement("h2");
    title.className = "arc-dialog-title";
    title.id = titleId;
    title.textContent = options.title;
    const message = document.createElement("div");
    message.className = "arc-dialog-message";
    message.textContent = options.message;
    const label = document.createElement("label");
    label.className = "arc-dialog-checkbox";
    const input = document.createElement("input");
    input.type = "checkbox";
    const text = document.createElement("span");
    text.textContent = options.checkboxLabel;
    label.append(input, text);
    const actions = document.createElement("div");
    actions.className = "arc-dialog-actions";
    let dispose = () => {};
    const close = (result: { value: string; checked: boolean } | null) => {
      dispose();
      resolve(result);
    };
    for (const button of options.buttons) {
      const element = document.createElement("button");
      element.type = "button";
      element.className = `action-button${button.primary ? "" : " action-button--secondary"}${button.danger ? " arc-dialog-danger" : ""}`;
      element.textContent = button.label;
      element.addEventListener("click", () =>
        close({ value: button.value, checked: input.checked }),
      );
      actions.append(element);
    }
    panel.append(title, message, label, actions);
    dispose = openSheet(panel, () => close(null));
    actions.querySelector("button")?.focus();
  });
}

export function showArcPrompt(options: {
  title: string;
  value?: string;
  placeholder?: string;
  confirmLabel?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const panel = document.createElement("div");
    panel.className = "arc-plugin-modal arc-dialog arc-sheet";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    const titleId = nextId("prompt-title");
    panel.setAttribute("aria-labelledby", titleId);
    const title = document.createElement("h2");
    title.className = "arc-dialog-title";
    title.id = titleId;
    title.textContent = options.title;
    const input = document.createElement("input");
    input.className = "arc-dialog-input";
    input.type = "text";
    input.value = options.value ?? "";
    input.placeholder = options.placeholder ?? "";
    input.setAttribute("aria-label", options.title);
    const actions = document.createElement("div");
    actions.className = "arc-dialog-actions";
    let dispose = () => {};
    const close = (value: string | null) => {
      dispose();
      resolve(value);
    };
    const submit = () => {
      const value = input.value.trim();
      if (value) close(value);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "action-button action-button--secondary";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => close(null));
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "action-button";
    confirm.textContent = options.confirmLabel ?? "Save";
    confirm.addEventListener("click", submit);
    actions.append(cancel, confirm);
    panel.append(title, input, actions);
    dispose = openSheet(panel, () => close(null));
    input.focus();
    input.select();
  });
}
