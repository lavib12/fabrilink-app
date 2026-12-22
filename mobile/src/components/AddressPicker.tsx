import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import type { CompanyAddress } from "@/api/types";
import { useAddresses } from "@/hooks/queries";
import { addressLine } from "@/lib/address";
import { spacing, useTheme } from "@/theme";

import { AddressForm } from "./AddressForm";
import { Badge, Button, Card, PressableCard, Row, Text } from "./ui";

export function AddressText({ address }: { address: CompanyAddress }) {
  const { t } = useTranslation();
  const who = [address.contact_name, address.contact_phone].filter(Boolean).join(", ");
  return (
    <View style={{ gap: 2, flex: 1 }}>
      {who ? <Text variant="label">{who}</Text> : null}
      <Text>{addressLine(address)}</Text>
      {address.is_default ? (
        <Row>
          <Badge label={t("address.default")} tone="primary" />
        </Row>
      ) : null}
    </View>
  );
}

/** The address an order would go to: the one chosen here, else the buyer's default. */
export function useDeliveryAddress(enabled = true) {
  const addresses = useAddresses(enabled);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const list = addresses.data ?? [];
  const selected = list.find((a) => a.id === chosenId) ?? list.find((a) => a.is_default) ?? list[0] ?? null;
  return { addresses, selected, select: setChosenId };
}

/** Checkout's address card: shows the chosen address, lets the buyer switch or add one. */
export function AddressPicker({ addresses, selected, select }: ReturnType<typeof useDeliveryAddress>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [mode, setMode] = useState<"show" | "choose" | "add">("show");
  const list = addresses.data ?? [];

  const pick = (id: string) => {
    select(id);
    setMode("show");
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <Row style={{ gap: spacing.sm }}>
        <Ionicons name="location-outline" size={20} color={colors.primary} />
        <Text variant="subheading" style={{ flex: 1 }}>
          {t("address.title")}
        </Text>
      </Row>

      {addresses.isPending ? (
        <ActivityIndicator color={colors.primary} />
      ) : addresses.isError ? (
        <Button title={t("common.retry")} variant="secondary" small onPress={() => void addresses.refetch()} />
      ) : mode === "add" || list.length === 0 ? (
        <AddressForm onSaved={(a) => pick(a.id)} onCancel={list.length ? () => setMode("show") : undefined} />
      ) : mode === "choose" ? (
        <>
          {list.map((a) => (
            <PressableCard
              key={a.id}
              onPress={() => pick(a.id)}
              accessibilityLabel={addressLine(a)}
              style={a.id === selected?.id ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : undefined}
            >
              <AddressText address={a} />
            </PressableCard>
          ))}
          <Button title={t("address.add")} variant="secondary" small onPress={() => setMode("add")} />
        </>
      ) : selected ? (
        <>
          <AddressText address={selected} />
          <Button title={t("address.change")} variant="secondary" small onPress={() => setMode("choose")} />
        </>
      ) : null}
    </Card>
  );
}
