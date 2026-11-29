import { App } from "@capacitor/app";

type BackHandler = () => boolean;

const handlers: BackHandler[] = [];
let installed = false;

function install() {
  if (installed) return;
  installed = true;
  void App.addListener("backButton", () => {
    for (let index = handlers.length - 1; index >= 0; index -= 1) {
      if (handlers[index]()) return;
    }
    void App.exitApp();
  }).catch(() => {
    installed = false;
  });
}

export function registerBackHandler(handler: BackHandler): () => void {
  install();
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}
