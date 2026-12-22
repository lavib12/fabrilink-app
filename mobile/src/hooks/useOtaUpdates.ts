import * as Updates from "expo-updates";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

import { downloadUpdate, updateAtStartup } from "@/lib/startupUpdate";

const enabled = !__DEV__ && Platform.OS !== "web" && Updates.isEnabled;

/**
 * Pulls new app versions published with `eas update` so installed phones get new
 * features without a new APK. A version found while the app is opening is installed
 * straight away. One found later, when the app returns to the foreground, only
 * downloads and waits for the next start: reloading then could wipe a half-typed form,
 * such as a payment's transaction ID after a visit to the bKash app.
 */
export function useOtaUpdates(): "checking" | "installing" | "ready" {
  const [state, setState] = useState<"checking" | "installing" | "ready">(enabled ? "checking" : "ready");

  useEffect(() => {
    if (!enabled) return;
    let opened = false;
    void updateAtStartup(Updates, () => setState("installing")).then(() => {
      opened = true;
      setState("ready");
    });
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && opened) downloadUpdate(Updates).catch(() => undefined);
    });
    return () => sub.remove();
  }, []);

  return state;
}
