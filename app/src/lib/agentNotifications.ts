import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { listen } from "./transport";
import type { AgentApproval, AgentQuestion, AgentRun } from "./agents/types";

const ENABLED_KEY = "arc.remote.agentNotifications";
const CHANNEL_ID = "arc_agents";
const MAX_SEEN = 200;

export const agentNotificationsSupported = () => Capacitor.isNativePlatform();

export function agentNotificationsEnabled(): boolean {
  return localStorage.getItem(ENABLED_KEY) === "on";
}

export async function enableAgentNotifications(): Promise<void> {
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== "granted") {
    permission = await LocalNotifications.requestPermissions();
  }
  if (permission.display !== "granted") {
    throw new Error(
      "Notification permission was not granted. Enable notifications for Arc in system settings.",
    );
  }
  await ensureChannel();
  localStorage.setItem(ENABLED_KEY, "on");
}

export function disableAgentNotifications(): void {
  localStorage.removeItem(ENABLED_KEY);
}

async function ensureChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== "android") return;
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: "Agent notifications",
    description: "Alerts when a chat finishes on your Arc host",
    importance: 4,
    visibility: 1,
  });
}

function notificationId(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  // Android and iOS both expect a positive 32-bit integer id.
  return (hash & 0x7fffffff) || 1;
}

/**
 * Posts a local notification when a chat run finishes while the app is in the
 * background. The app's own WebSocket delivers the event, so this only works
 * while the OS keeps the app running; nothing arrives once it is suspended.
 */
export async function watchAgentNotifications(options: {
  threadTitle: (threadId: string) => string | undefined;
  onOpen: (threadId: string) => void;
}): Promise<() => void> {
  if (!agentNotificationsSupported()) return () => undefined;
  let active = true;
  const seen = new Set<string>();
  const disposers: (() => void)[] = [];

  const appState = await CapacitorApp.addListener("appStateChange", ({ isActive }) => {
    active = isActive;
  });
  disposers.push(() => void appState.remove());
  active = (await CapacitorApp.getState()).isActive;

  const action = await LocalNotifications.addListener(
    "localNotificationActionPerformed",
    (event) => {
      const threadId = event.notification.extra?.threadId;
      if (typeof threadId === "string" && threadId) options.onOpen(threadId);
    },
  );
  disposers.push(() => void action.remove());

  if (agentNotificationsEnabled()) void ensureChannel().catch(() => undefined);

  const notify = (key: string, title: string, body: string, threadId: string) => {
    if (active || !agentNotificationsEnabled()) return;
    if (seen.has(key)) return;
    seen.add(key);
    if (seen.size > MAX_SEEN) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    void LocalNotifications.schedule({
      notifications: [
        {
          id: notificationId(threadId),
          title: options.threadTitle(threadId) || title || "Arc",
          body,
          channelId: CHANNEL_ID,
          smallIcon: "ic_stat_arc",
          extra: { threadId },
        },
      ],
    }).catch(() => undefined);
  };

  disposers.push(
    await listen<AgentApproval>("agent://approval-requested", (approval) => {
      if (!approval.id || !approval.threadId) return;
      notify(
        `approval:${approval.id}`,
        "Arc",
        "Needs approval",
        approval.threadId,
      );
    }),
  );

  disposers.push(
    await listen<AgentQuestion>("agent://question-requested", (question) => {
      if (!question.id || !question.threadId) return;
      notify(
        `question:${question.id}`,
        "Arc",
        "Has a question",
        question.threadId,
      );
    }),
  );

  disposers.push(
    await listen<AgentRun & { subagentId?: string | null }>(
      "agent://run-updated",
      (run) => {
        if (active || !agentNotificationsEnabled()) return;
        if (run.status !== "completed" && run.status !== "failed") return;
        if (run.subagentId || !run.id || !run.threadId) return;
        notify(
          `run:${run.id}:${run.status}`,
          "Arc",
          run.status === "failed" ? "Chat failed" : "Chat finished",
          run.threadId,
        );
      },
    ),
  );

  return () => {
    for (const dispose of disposers) dispose();
  };
}
