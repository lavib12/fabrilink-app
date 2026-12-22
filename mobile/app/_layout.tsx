import "@/i18n";

import {
  HindSiliguri_400Regular,
  HindSiliguri_500Medium,
  HindSiliguri_600SemiBold,
  HindSiliguri_700Bold,
  useFonts,
} from "@expo-google-fonts/hind-siliguri";
import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, AppState, Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Text } from "@/components/ui";
import { useOtaUpdates } from "@/hooks/useOtaUpdates";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { installWebAlert } from "@/lib/webAlert";
import { queryClient } from "@/queryClient";
import { useAuth } from "@/store/auth";
import { fonts, spacing, useTheme } from "@/theme";

void SplashScreen.preventAutoHideAsync();
installWebAlert();

// Refetch stale queries when the app returns to the foreground.
function useAppFocusRefetch() {
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active");
    });
    return () => sub.remove();
  }, []);
}

export default function RootLayout() {
  const status = useAuth((s) => s.status);
  const bootstrap = useAuth((s) => s.bootstrap);
  const { colors, dark } = useTheme();
  const { t } = useTranslation();
  useAppFocusRefetch();
  const update = useOtaUpdates();
  usePushNotifications();

  const [fontsLoaded, fontError] = useFonts({
    HindSiliguri_400Regular,
    HindSiliguri_500Medium,
    HindSiliguri_600SemiBold,
    HindSiliguri_700Bold,
  });
  // A font failure shouldn't brick the app; it falls back to the system font.
  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const opening = status === "loading" || update === "checking";
    if (fontsReady && (update === "installing" || !opening)) void SplashScreen.hideAsync();
  }, [status, fontsReady, update]);

  if (fontsReady && update === "installing") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, backgroundColor: colors.background }}>
        <StatusBar style={dark ? "light" : "dark"} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text variant="subheading" center>
          {t("update.installing")}
        </Text>
      </View>
    );
  }

  // Keep the splash screen up until we know the version, who the user is and the typeface.
  if (status === "loading" || !fontsReady || update === "checking") return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={dark ? "light" : "dark"} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            headerTitleStyle: { fontFamily: fonts.semibold },
            contentStyle: { backgroundColor: colors.background },
            headerBackButtonDisplayMode: "minimal",
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="buyer" options={{ headerShown: false }} />
          <Stack.Screen name="factory" options={{ headerShown: false }} />
          <Stack.Screen name="hub" options={{ headerShown: false }} />
          <Stack.Screen name="admin" options={{ headerShown: false }} />
          <Stack.Screen name="roll/[id]" options={{ title: t("roll.title") }} />
          <Stack.Screen name="make/[id]" options={{ title: t("make.title") }} />
          <Stack.Screen name="edit-listing/[id]" options={{ title: t("listing.editTitle") }} />
          <Stack.Screen name="mill/[id]" options={{ title: t("mill.title") }} />
          <Stack.Screen name="order/[id]" options={{ title: t("orders.detailTitle") }} />
          <Stack.Screen name="samples/index" options={{ title: t("samples.title") }} />
          <Stack.Screen name="payment-accounts" options={{ title: t("accounts.title") }} />
          <Stack.Screen name="password-resets" options={{ title: t("resets.title") }} />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
