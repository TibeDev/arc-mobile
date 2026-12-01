import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { invoke, listen } from "./transport";
import { store } from "./agents/store";
import type {
  AgentApproval,
  AgentQuestion,
  AgentThread,
  AgentUiStatus,
} from "./agents/types";

/**
 * iOS notifications for agent activity.
 *
 * Two paths:
 * - Local: while the WebSocket is still alive in the background (iOS keeps it
 *   for roughly 30 seconds after the app is left), agent events are turned
 *   into local notifications.
 * - Remote (APNs): the device token is sent to Arc desktop with the
 *   `push_register` RPC. If the desktop accepts it, the desktop owns alerts and
 *   local notifications are switched off so nothing is shown twice. If the
 *   desktop does not know the method, the app silently stays on local only.
 */

const ENABLED = Capacitor.getPlatform() === "ios";

type OpenThread = (threadId: string) => void;

type NotificationTarget = { threadId?: string };

let foreground = true;
let remotePushActive = false;
let nextId = 1;
const lastStatus = new Map<string, AgentUiStatus>();

function threadTitle(threadId: string): string {
  const thread = store.getSnapshot().threads.find((entry) => entry.id === threadId);
  return thread?.title?.trim() || "Agent thread";
}

async function notifyLocal(title: string, body: string, threadId: string) {
  if (foreground || remotePushActive) return;
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          // iOS ids are 32-bit ints.
          id: nextId++ % 2_000_000_000,
          title,
          body: body.slice(0, 240),
          threadIdentifier: threadId,
          extra: { threadId } satisfies NotificationTarget,
        },
      ],
    });
  } catch {
    // Permission denied or plugin unavailable: nothing to show.
  }
}

async function registerTokenWithArc(token: string) {
  const info = await CapacitorApp.getInfo().catch(() => null);
  try {
    await invoke<void>("push_register", {
      token,
      platform: "ios",
      bundleId: info?.id ?? "dev.arc.mobile",
    });
    remotePushActive = true;
  } catch {
    // Older Arc desktop builds have no push support; keep local notifications.
    remotePushActive = false;
  }
}

function readTarget(data: unknown): string | null {
  const threadId = (data as NotificationTarget | null | undefined)?.threadId;
  return typeof threadId === "string" && threadId ? threadId : null;
}

/**
 * Start notification handling for the current Arc connection. Call after the
 * transport is configured. Returns a cleanup function.
 */
export async function startNotifications(openThread: OpenThread): Promise<() => void> {
  if (!ENABLED) return () => {};

  const handles: PluginListenerHandle[] = [];
  const unlisteners: (() => void)[] = [];
  let disposed = false;
  const cleanup = () => {
    disposed = true;
    for (const handle of handles) void handle.remove();
    for (const unlisten of unlisteners) unlisten();
  };

  remotePushActive = false;
  foreground = (await CapacitorApp.getState().catch(() => ({ isActive: true }))).isActive;
  for (const thread of store.getSnapshot().threads) {
    lastStatus.set(thread.id, thread.uiStatus);
  }

  handles.push(
    await CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      foreground = isActive;
    }),
    // Taps on either kind of notification open the thread. Both plugins retain
    // the tap event until a listener is attached, so cold starts work too.
    await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
      const threadId = readTarget(action.notification.extra);
      if (threadId) openThread(threadId);
    }),
    await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      const threadId = readTarget(action.notification.data);
      if (threadId) openThread(threadId);
    }),
    await PushNotifications.addListener("registration", ({ value }) => {
      void registerTokenWithArc(value);
    }),
    await PushNotifications.addListener("registrationError", () => {
      // No push entitlement (e.g. free sideload signing): local only.
      remotePushActive = false;
    }),
  );

  unlisteners.push(
    await listen<AgentApproval>("agent://approval-requested", (approval) => {
      void notifyLocal(
        "Approval needed",
        `${threadTitle(approval.threadId)}: ${approval.title}`,
        approval.threadId,
      );
    }),
    await listen<AgentQuestion>("agent://question-requested", (question) => {
      const prompt = question.questions[0];
      void notifyLocal(
        "Agent has a question",
        `${threadTitle(question.threadId)}: ${prompt?.question ?? prompt?.header ?? ""}`,
        question.threadId,
      );
    }),
    await listen<AgentThread>("agent://thread-updated", (thread) => {
      const previous = lastStatus.get(thread.id);
      lastStatus.set(thread.id, thread.uiStatus);
      if (previous !== "working") return;
      const title = thread.title?.trim() || "Agent thread";
      if (thread.uiStatus === "done") {
        void notifyLocal("Agent finished", title, thread.id);
      } else if (thread.uiStatus === "error") {
        void notifyLocal("Agent failed", title, thread.id);
      }
      // "needs-input" is covered by the approval/question events above.
    }),
  );

  if (disposed) return cleanup;

  const permission = await LocalNotifications.checkPermissions().catch(() => null);
  let granted = permission?.display === "granted";
  if (permission?.display === "prompt" || permission?.display === "prompt-with-rationale") {
    granted = (await LocalNotifications.requestPermissions()).display === "granted";
  }
  if (!granted || disposed) return cleanup;

  // Same iOS permission, so this does not prompt again. iOS fires
  // "registration" on every call, so each connection (and each paired Arc
  // desktop) gets the current token.
  try {
    await PushNotifications.register();
  } catch {
    // Missing entitlement; registrationError covers the async case.
  }

  return cleanup;
}

/** Clear delivered notifications for a thread once the user opens it. */
export async function clearThreadNotifications(threadId: string) {
  if (!ENABLED) return;
  try {
    const { notifications } = await LocalNotifications.getDeliveredNotifications();
    const matching = notifications.filter(
      (entry) => readTarget(entry.extra) === threadId,
    );
    if (matching.length) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: matching });
    }
  } catch {
    // Not critical.
  }
}
