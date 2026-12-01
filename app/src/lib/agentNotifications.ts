import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type AgentNotificationStatus = {
  enabled: boolean;
  environmentId: string | null;
  connected: boolean;
  route: string | null;
  lastError: string | null;
  batteryOptimized: boolean;
  notificationsGranted: boolean;
};

export type AgentNotificationStart = {
  environmentId: string;
  environmentLabel: string;
  routes: string[];
  credential: string;
};

type NativeAgentNotifications = {
  start(options: AgentNotificationStart): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<AgentNotificationStatus>;
  setForeground(options: {
    foreground: boolean;
    activeThreadId?: string | null;
  }): Promise<void>;
  requestNotifications(): Promise<{ granted: boolean }>;
  openBatterySettings(): Promise<void>;
  consumeLaunchThread(): Promise<{ threadId: string | null }>;
  addListener(
    eventName: "notificationAction",
    listener: (event: { threadId: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "connection",
    listener: (event: { connected: boolean; route: string | null }) => void,
  ): Promise<PluginListenerHandle>;
};

const Native = registerPlugin<NativeAgentNotifications>("AgentNotifications");

export const agentNotificationsSupported = () =>
  Capacitor.getPlatform() === "android";

export const AgentNotifications = {
  start: (options: AgentNotificationStart) => Native.start(options),
  stop: () => Native.stop(),
  status: () => Native.status(),
  setForeground: (options: {
    foreground: boolean;
    activeThreadId?: string | null;
  }) => Native.setForeground(options),
  requestNotifications: () => Native.requestNotifications(),
  openBatterySettings: () => Native.openBatterySettings(),
  async consumeLaunchThread(): Promise<string | null> {
    const result = await Native.consumeLaunchThread();
    return result.threadId ?? null;
  },
  onNotificationAction: (handler: (threadId: string) => void) =>
    Native.addListener("notificationAction", (event) => handler(event.threadId)),
  onConnection: (
    handler: (status: { connected: boolean; route: string | null }) => void,
  ) => Native.addListener("connection", handler),
};
