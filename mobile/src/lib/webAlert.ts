import { Alert, Platform, type AlertButton } from "react-native";

/**
 * React Native's Alert does nothing in a web browser, so on the web version messages
 * like "Listed" or "Remove this listing?" never showed. Route them to the browser's
 * own dialogs instead: one button -> alert(), a choice -> confirm().
 */
export function installWebAlert(): void {
  if (Platform.OS !== "web" || typeof window === "undefined") return;

  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join("\n\n");
    const list = buttons ?? [];
    if (list.length <= 1) {
      window.alert(text);
      list[0]?.onPress?.();
      return;
    }
    const cancel = list.find((b) => b.style === "cancel");
    const action = [...list].reverse().find((b) => b.style !== "cancel");
    if (window.confirm(text)) action?.onPress?.();
    else cancel?.onPress?.();
  };
}
