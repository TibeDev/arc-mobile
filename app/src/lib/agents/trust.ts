import { showArcDialog } from "../dialog";
import { store } from "./store";
import type { AgentProject } from "./types";

export async function ensureProjectTrusted(project: AgentProject): Promise<boolean> {
  if (project.trusted) return true;
  const choice = await showArcDialog({
    title: "Trust this project?",
    message: `Agents can read files, run commands, and change files in ${project.path}. Only trust projects you control.`,
    buttons: [
      { label: "Cancel", value: "cancel" },
      { label: "Trust", value: "trust", primary: true },
    ],
  });
  if (choice !== "trust") return false;
  return store.setTrust(project.id, true);
}
