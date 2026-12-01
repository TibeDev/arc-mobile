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
  // Bridge logs include plugin call data, which can contain the remote credential.
  loggingBehavior: "none",
  plugins: {
    SystemBars: {
      style: "DARK",
    },
  },
};

export default config;
