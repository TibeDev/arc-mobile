import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { invoke } from "./transport";

let setup: Promise<void> | null = null;
let errorHandler: ((message: string) => void) | null = null;

export function registerPushNotifications(
  onError: (message: string) => void,
): Promise<void> {
  errorHandler = onError;
  if (Capacitor.getPlatform() !== "android") return Promise.resolve();
  if (setup) return setup;
  setup = (async () => {
    await PushNotifications.addListener("registration", (token) => {
      void invoke<void>("push_device_register", {
        token: token.value,
        platform: "android",
        label: "Android",
      }).catch((cause: unknown) => {
        errorHandler?.(`Could not register this device for push: ${String(cause)}`);
      });
    });
    await PushNotifications.addListener("registrationError", (error) => {
      setup = null;
      errorHandler?.(`Push registration failed: ${error.error}`);
    });
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive !== "granted") {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== "granted") {
      setup = null;
      errorHandler?.("Android notification permission was not granted.");
      return;
    }
    await PushNotifications.createChannel({
      id: "arc_agents",
      name: "Agent notifications",
      description: "Chat completion alerts from Arc",
      importance: 5,
      visibility: 1,
    });
    await PushNotifications.register();
  })().catch((cause: unknown) => {
    setup = null;
    errorHandler?.(`Push registration failed: ${String(cause)}`);
  });
  return setup;
}

export async function onPushOpened(
  handler: (threadId: string) => void,
): Promise<() => void> {
  if (Capacitor.getPlatform() !== "android") return () => undefined;
  const listener = await PushNotifications.addListener(
    "pushNotificationActionPerformed",
    (event) => {
      const data = event.notification.data ?? {};
      handler(String(data.threadId ?? ""));
    },
  );
  return () => {
    void listener.remove();
  };
}
