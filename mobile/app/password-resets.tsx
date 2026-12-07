import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FlatList, Linking, RefreshControl, View } from "react-native";

import { authApi } from "@/api/endpoints/auth";
import { Button, Card, EmptyState, ErrorState, KeyValue, LoadingState, Row, Text } from "@/components/ui";
import { spacing, useTheme } from "@/theme";

/**
 * Admin: people who asked to reset their password. Call the account's own number and
 * read the code out; never give it to a different number.
 */
export default function PasswordResetsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const codes = useQuery({ queryKey: ["password-resets"], queryFn: authApi.passwordResetCodes, refetchInterval: 30_000 });

  if (codes.isPending) return <LoadingState />;
  if (codes.isError) return <ErrorState error={codes.error} onRetry={() => void codes.refetch()} />;

  return (
    <FlatList
      data={codes.data}
      keyExtractor={(r) => r.id}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={codes.isRefetching} onRefresh={() => void codes.refetch()} />}
      ListHeaderComponent={
        <Card style={{ backgroundColor: colors.surfaceMuted }}>
          <Row style={{ alignItems: "flex-start" }}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.warning} />
            <Text variant="caption" style={{ flex: 1 }}>
              {t("resets.safety")}
            </Text>
          </Row>
        </Card>
      }
      ListEmptyComponent={<EmptyState icon="key-outline" title={t("resets.empty")} />}
      renderItem={({ item }) => (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="label">{item.company_name || item.email}</Text>
          <KeyValue label={t("auth.email")} value={item.email} />
          <KeyValue label={t("resets.phone")} value={item.phone} />
          <KeyValue
            label={t("resets.expires")}
            value={new Date(item.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          />
          <View style={{ alignItems: "center", paddingVertical: spacing.sm }}>
            <Text variant="caption" muted>
              {t("resets.code")}
            </Text>
            <Text variant="title" numeric style={{ letterSpacing: 6 }} selectable>
              {item.code}
            </Text>
          </View>
          <Button
            title={t("resets.call", { phone: item.phone })}
            variant="secondary"
            icon={<Ionicons name="call-outline" size={18} color={colors.text} />}
            onPress={() => void Linking.openURL(`tel:${item.phone}`)}
          />
        </Card>
      )}
    />
  );
}
