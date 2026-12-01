// Adds push notification support to the generated iOS project.
// Safe to run repeatedly. Run after `npx cap add ios` / `npx cap sync ios`.
//
//   node scripts/ios-push-setup.mjs [production|development]
//
// - AppDelegate: forwards APNs registration callbacks to Capacitor.
// - App.entitlements: aps-environment (needs a provisioning profile with Push).
// - project.pbxproj: points CODE_SIGN_ENTITLEMENTS at App.entitlements.
// - Info.plist: UIBackgroundModes -> remote-notification.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const apsEnvironment = process.argv[2] ?? "production";
if (!["production", "development"].includes(apsEnvironment)) {
  console.error(`Unknown aps-environment "${apsEnvironment}".`);
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "ios", "App");
const appDir = join(root, "App");
const paths = {
  delegate: join(appDir, "AppDelegate.swift"),
  entitlements: join(appDir, "App.entitlements"),
  plist: join(appDir, "Info.plist"),
  pbxproj: join(root, "App.xcodeproj", "project.pbxproj"),
};

for (const [name, path] of Object.entries(paths)) {
  if (name !== "entitlements" && !existsSync(path)) {
    console.error(`Missing ${path}. Run "npx cap add ios" first.`);
    process.exit(1);
  }
}

// AppDelegate
let delegate = readFileSync(paths.delegate, "utf8");
if (!delegate.includes("capacitorDidRegisterForRemoteNotifications")) {
  const hooks = `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;
  const end = delegate.lastIndexOf("}");
  if (end < 0) throw new Error("Could not find the end of AppDelegate.");
  delegate = `${delegate.slice(0, end).trimEnd()}\n${hooks}}\n`;
  writeFileSync(paths.delegate, delegate);
  console.log("AppDelegate: added APNs hooks");
}

// Entitlements
writeFileSync(
  paths.entitlements,
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>aps-environment</key>
	<string>${apsEnvironment}</string>
</dict>
</plist>
`,
);
console.log(`App.entitlements: aps-environment=${apsEnvironment}`);

// Xcode project build settings
let pbxproj = readFileSync(paths.pbxproj, "utf8");
if (!pbxproj.includes("CODE_SIGN_ENTITLEMENTS")) {
  const next = pbxproj.replace(
    /^(\s*)INFOPLIST_FILE = App\/Info\.plist;/gm,
    "$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n$1INFOPLIST_FILE = App/Info.plist;",
  );
  if (next === pbxproj) throw new Error("Could not find INFOPLIST_FILE in project.pbxproj.");
  writeFileSync(paths.pbxproj, next);
  console.log("project.pbxproj: set CODE_SIGN_ENTITLEMENTS");
}

// Info.plist background mode
let plist = readFileSync(paths.plist, "utf8");
if (!plist.includes("<string>remote-notification</string>")) {
  if (plist.includes("<key>UIBackgroundModes</key>")) {
    plist = plist.replace(
      /(<key>UIBackgroundModes<\/key>\s*<array>)/,
      "$1\n\t\t<string>remote-notification</string>",
    );
  } else {
    const end = plist.lastIndexOf("</dict>");
    plist = `${plist.slice(0, end)}\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>remote-notification</string>\n\t</array>\n${plist.slice(end)}`;
  }
  writeFileSync(paths.plist, plist);
  console.log("Info.plist: added remote-notification background mode");
}
