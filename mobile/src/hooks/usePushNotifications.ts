import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { notificationUrl, registerForPush, showPushesInForeground } from "@/lib/push";
import { queryClient } from "@/queryClient";
import { useAuth } from "@/store/auth";

/** Registers the phone for pushes after sign-in and opens the screen a tapped push is about. */
export function usePushNotifications() {
  const router = useRouter();
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    showPushesInForeground();
  }, []);

  useEffect(() => {
    if (status === "authenticated" && userId) void registerForPush();
  }, [status, userId]);

  useEffect(() => {
    if (Platform.OS === "web" || status !== "authenticated") return;

    const open = (response: Notifications.NotificationResponse | null) => {
      const url = notificationUrl(response);
      const id = response?.notification.request.identifier ?? null;
      if (!url || !id || handled.current === id) return;
      handled.current = id;
      void queryClient.invalidateQueries();
      router.push(url as never);
    };

    // A push tapped while the app was closed.
    try {
      open(Notifications.getLastNotificationResponse());
    } catch {
      // Not available on this build.
    }
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    // A push arriving while the app is open: refresh what is on screen.
    const received = Notifications.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries();
    });
    return () => {
      tapped.remove();
      received.remove();
    };
  }, [status, router]);
}
