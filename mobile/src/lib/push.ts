/**
 * Push notifications: after sign-in the phone's Expo push token is saved on the
 * server, and tapping a notification opens the screen it is about. Nothing here may
 * throw into the app: a phone without Google Play services, a denied permission or a
 * build without Firebase simply gets no pushes.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { apiClient } from "@/api/client";

const supported = Platform.OS !== "web";

let handlerSet = false;

/** Show pushes as banners even while the app is open. Called once from the root layout. */
export function showPushesInForeground(): void {
  if (!supported || handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

let savedToken: string | null = null;

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

async function getToken(askPermission: boolean): Promise<string | null> {
  if (!supported || !Device.isDevice) return null;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "FabriLink",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#0B6E69",
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && askPermission) {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== "granted") return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  return data;
}

/** Call once the user is signed in. Asks for permission the first time. */
export async function registerForPush(): Promise<void> {
  try {
    const token = await getToken(true);
    if (!token) return;
    await apiClient.post("/notifications/devices/", { token, platform: Platform.OS });
    savedToken = token;
  } catch {
    // No pushes on this phone; everything else keeps working.
  }
}

/** Call before signing out, while the session is still valid, so this phone stops getting pushes. */
export async function unregisterForPush(): Promise<void> {
  try {
    const token = savedToken ?? (await getToken(false));
    if (!token) return;
    await apiClient.delete("/notifications/devices/", { data: { token } });
  } catch {
    // Signing out matters more than the server forgetting the phone.
  } finally {
    savedToken = null;
  }
}

/** The in-app path a notification points to, if it is one we can open. */
export function notificationUrl(response: Notifications.NotificationResponse | null | undefined): string | null {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}
