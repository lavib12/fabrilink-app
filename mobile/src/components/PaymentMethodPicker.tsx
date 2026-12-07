import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

import type { PaymentMethod } from "@/api/types";
import { useCredit, useGatewayLive, usePaymentAccounts } from "@/hooks/queries";
import { formatBDT, toNumber } from "@/lib/format";
import { useAuth } from "@/store/auth";
import { MIN_TOUCH, radius, spacing, useTheme } from "@/theme";

import { Text } from "./ui";

// bKash, Nagad and cards open the SSLCommerz payment page; bank transfer uses a proof form.
const METHODS: PaymentMethod[] = ["BKASH", "NAGAD", "SSLCOMMERZ", "BANK_TRANSFER", "COD", "B2B_CREDIT"];

/**
 * B2B credit is only offered while the credit line has room left (the server re-checks).
 * Card payments need the live SSLCommerz gateway, so they're hidden until it's set up.
 * Without the gateway, bKash / Nagad / bank transfer need FabriLink's receiving account,
 * so each is hidden until an admin adds it; otherwise the buyer would order and get stuck.
 */
export function usePaymentMethods(): PaymentMethod[] {
  const credit = useCredit();
  const signedIn = useAuth((s) => s.status === "authenticated");
  const accounts = usePaymentAccounts(signedIn).data;
  const gatewayLive = accounts?.gateway_live ?? false;
  const creditLimit = useAuth((s) => toNumber(s.user?.company?.credit_limit));
  const canUseCredit = credit.data ? credit.data.can_use_credit : creditLimit > 0;
  const hasAccount = (m: PaymentMethod) => {
    if (!accounts) return true; // still loading: the server re-checks at checkout
    if (m === "BKASH") return gatewayLive || Boolean(accounts.bkash_number);
    if (m === "NAGAD") return gatewayLive || Boolean(accounts.nagad_number);
    if (m === "BANK_TRANSFER") return Boolean(accounts.bank_account_number && accounts.bank_name);
    return true;
  };
  return METHODS.filter(
    (m) => (m !== "B2B_CREDIT" || canUseCredit) && (m !== "SSLCOMMERZ" || gatewayLive) && hasAccount(m),
  );
}

/** Remaining credit shown under the B2B credit option. */
function useCreditHint(): string | null {
  const credit = useCredit();
  return credit.data ? formatBDT(credit.data.available) : null;
}

export function PaymentMethodPicker({
  value,
  onChange,
}: {
  value: PaymentMethod;
  onChange: (m: PaymentMethod) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const methods = usePaymentMethods();
  const creditLeft = useCreditHint();
  const gatewayLive = useGatewayLive();
  // If the chosen method isn't offered (say bKash isn't set up), pick the first one that is.
  useEffect(() => {
    if (methods.length && !methods.includes(value)) onChange(methods[0]!);
  }, [methods, value, onChange]);
  const hint = (m: PaymentMethod) =>
    (m === "BKASH" || m === "NAGAD") && !gatewayLive ? t("payment.walletManual_hint") : t(`payment.${m}_hint`);
  return (
    <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
      {methods.map((m) => {
        const selected = m === value;
        return (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(m)}
            style={[
              styles.option,
              { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.surface },
            ]}
          >
            <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={20} color={selected ? colors.primary : colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{t(`payment.${m}`)}</Text>
              <Text variant="caption" muted>
                {m === "B2B_CREDIT" && creditLeft
                  ? t("payment.creditLeft", { amount: creditLeft })
                  : hint(m)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1.5,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: MIN_TOUCH + 8,
  },
});
