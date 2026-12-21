import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { Fees } from "@/api/types";
import { formatBDT, toNumber } from "@/lib/format";
import type { FeeEstimate } from "@/lib/pricing";
import { spacing } from "@/theme";

import { Divider, KeyValue, Text } from "./ui";

/** Normalises server `Fees` (strings) and local `FeeEstimate` (numbers) into rows. */
function toRows(fees: Fees | FeeEstimate) {
  if ("items_subtotal" in fees) {
    return {
      fabric: toNumber(fees.items_subtotal),
      delivery: toNumber(fees.delivery_fee),
      total: toNumber(fees.total_amount),
    };
  }
  return fees;
}

/**
 * What the buyer pays: fabric plus delivery. With `showSellerCharges` (admins), it also
 * lists what FabriLink takes from the sellers on this order.
 */
export function FeeBreakdown({
  fees,
  estimate = false,
  showSellerCharges = false,
}: {
  fees: Fees | FeeEstimate;
  estimate?: boolean;
  showSellerCharges?: boolean;
}) {
  const { t } = useTranslation();
  const r = toRows(fees);
  const seller = showSellerCharges && "items_subtotal" in fees ? fees : null;
  return (
    <View style={{ gap: 2 }}>
      {estimate ? (
        <Text variant="caption" muted style={{ marginBottom: spacing.xs }}>
          {t("fees.estimateNote")}
        </Text>
      ) : null}
      <KeyValue label={t("fees.fabric")} value={formatBDT(r.fabric, 2)} />
      <KeyValue label={t("fees.delivery")} value={formatBDT(r.delivery, 2)} />
      <Divider />
      <KeyValue label={estimate ? t("fees.estimatedTotal") : t("fees.total")} value={formatBDT(r.total, 2)} bold />
      {seller ? (
        <View style={{ gap: 2, marginTop: spacing.md }}>
          <Text variant="label">{t("fees.sellerChargesTitle")}</Text>
          <KeyValue label={t("fees.commission")} value={formatBDT(toNumber(seller.platform_commission_fee), 2)} />
          <KeyValue label={t("fees.cutting")} value={formatBDT(toNumber(seller.cutting_fee), 2)} />
          <KeyValue label={t("fees.vat")} value={formatBDT(toNumber(seller.vat_tax_amount), 2)} />
        </View>
      ) : null}
    </View>
  );
}
