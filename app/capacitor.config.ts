import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "dev.arc.mobile",
  appName: "Arc",
  webDir: "web",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    SystemBars: {
      style: "DARK",
    },
    PushNotifications: {
      // The app UI already shows agent state while it is open.
      presentationOptions: [],
    },
  },
};

export default config;
