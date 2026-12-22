import { Redirect, Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, KeyboardAvoidingView, Platform, ScrollView } from "react-native";

import { getErrorMessage } from "@/api/errors";
import type { CompanyAddress } from "@/api/types";
import { AddressForm } from "@/components/AddressForm";
import { AddressText } from "@/components/AddressPicker";
import { Button, Card, EmptyState, ErrorState, ListSkeleton, Row } from "@/components/ui";
import { useAddresses, useDeleteAddress, useSaveAddress } from "@/hooks/queries";
import { useAuth } from "@/store/auth";
import { spacing } from "@/theme";

/** The buyer's saved delivery addresses. */
export default function AddressesScreen() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const addresses = useAddresses(user?.role === "BUYER");
  const save = useSaveAddress();
  const remove = useDeleteAddress();
  const [editing, setEditing] = useState<CompanyAddress | "new" | null>(null);

  if (!user) return <Redirect href="/login" />;
  if (user.role !== "BUYER") return <Redirect href="/" />;

  const fail = (err: unknown) => Alert.alert(t("common.errorTitle"), getErrorMessage(err));
  const confirmDelete = (a: CompanyAddress) =>
    Alert.alert(t("address.deleteTitle"), t("address.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("address.delete"), style: "destructive", onPress: () => remove.mutate(a.id, { onError: fail }) },
    ]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: t("address.mine") }} />
      {addresses.isPending ? (
        <ListSkeleton rows={2} />
      ) : addresses.isError ? (
        <ErrorState error={addresses.error} onRetry={() => void addresses.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {editing ? (
            <Card>
              <AddressForm
                key={editing === "new" ? "new" : editing.id}
                address={editing === "new" ? undefined : editing}
                onSaved={() => setEditing(null)}
                onCancel={() => setEditing(null)}
              />
            </Card>
          ) : (
            <>
              {addresses.data.length === 0 ? (
                <EmptyState icon="location-outline" title={t("address.emptyTitle")} message={t("address.emptyBody")} />
              ) : null}
              {addresses.data.map((a) => (
                <Card key={a.id} style={{ gap: spacing.sm }}>
                  <AddressText address={a} />
                  <Row style={{ gap: spacing.sm }}>
                    <Button title={t("address.edit")} variant="secondary" small onPress={() => setEditing(a)} style={{ flex: 1 }} />
                    <Button title={t("address.delete")} variant="ghost" small onPress={() => confirmDelete(a)} style={{ flex: 1 }} />
                  </Row>
                  {!a.is_default ? (
                    <Button
                      title={t("address.makeDefault")}
                      variant="ghost"
                      small
                      disabled={save.isPending}
                      onPress={() => save.mutate({ id: a.id, input: { is_default: true } }, { onError: fail })}
                    />
                  ) : null}
                </Card>
              ))}
              <Button title={t("address.add")} onPress={() => setEditing("new")} />
            </>
          )}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
