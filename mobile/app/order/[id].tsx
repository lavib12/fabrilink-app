import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, RefreshControl, ScrollView, View } from "react-native";

import { MANUAL_PAYMENT_METHODS, type OrderStatus, type PaymentMethod } from "@/api/types";
import { FeeBreakdown } from "@/components/FeeBreakdown";
import { OrderStatusSheet } from "@/components/OrderStatusSheet";
import { PaymentPanel } from "@/components/PaymentPanel";
import { SellerStepCard } from "@/components/SellerStepCard";
import { OrderTimeline, StatusBadge } from "@/components/orders";
import { Button, Card, Divider, ErrorState, KeyValue, LoadingState, Row, Text } from "@/components/ui";
import { useOrder } from "@/hooks/queries";
import { itemPayout } from "@/lib/factoryStats";
import { formatBDT, formatDateTime, formatNumber, toNumber } from "@/lib/format";
import { canBuyerCancel, nextPipelineStatus } from "@/lib/orderStatus";
import { useAuth } from "@/store/auth";
import { spacing, useTheme } from "@/theme";

export default function OrderDetailScreen() {
  // `payment` is set when SSLCommerz sends the buyer back: fabrilink://order/<id>?payment=success
  const { id, payment } = useLocalSearchParams<{ id: string; payment?: "success" | "fail" | "cancel" }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const user = useAuth((s) => s.user);
  const order = useOrder(id);
  const [sheet, setSheet] = useState<{ status?: OrderStatus; only?: OrderStatus[] } | null>(null);

  if (order.isPending) return <LoadingState />;
  if (order.isError || !order.data) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;

  const o = order.data;
  const isOps = user?.role === "ADMIN";
  const isBuyer = user?.role === "BUYER";
  const next = nextPipelineStatus(o.status);
  const itemsTotal = o.items.reduce((s, i) => s + toNumber(i.subtotal), 0);
  const payoutTotal = o.items.reduce((s, i) => s + itemPayout(i), 0);

  return (
    <>
      <ScrollView
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        refreshControl={<RefreshControl refreshing={order.isRefetching} onRefresh={() => void order.refetch()} />}
      >
        {payment && o.payment_status !== "VERIFIED" ? (
          <Card
            style={{
              gap: 4,
              backgroundColor: payment === "success" ? colors.successSoft : colors.warningSoft,
              borderColor: payment === "success" ? colors.success : colors.warning,
            }}
          >
            <Text variant="label" color={payment === "success" ? colors.success : colors.warning}>
              {t(`gateway.back.${payment}`)}
            </Text>
            <Text variant="caption">{t(`gateway.back.${payment}Body`)}</Text>
          </Card>
        ) : null}

        <Card style={{ gap: spacing.sm }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Text variant="subheading">{o.order_number}</Text>
            <StatusBadge status={o.status} />
          </Row>
          <Text>{o.buyer_name}</Text>
          <Text muted>{formatDateTime(o.created_at)}</Text>
          <Text muted>
            {t("orders.paymentMethod")}: {t(`payment.${o.payment_method}`, { defaultValue: o.payment_method })}
          </Text>
          {o.cancellation_reason ? (
            <Text color={colors.danger}>
              {t("orders.cancelReason")}: {o.cancellation_reason}
            </Text>
          ) : null}
        </Card>

        {MANUAL_PAYMENT_METHODS.includes(o.payment_method as PaymentMethod) ? (
          <PaymentPanel order={o} isBuyer={isBuyer} isAdmin={user?.role === "ADMIN"} />
        ) : null}

        {isOps && (next || o.status === "DELIVERED" || o.status === "DISPUTED") ? (
          <Card style={{ gap: spacing.sm }}>
            {next ? (
              <Button
                title={t("orderActions.moveTo", { status: t(`orderStatus.${next}`) })}
                onPress={() => setSheet({ status: next })}
              />
            ) : null}
            <Button title={t("orderActions.moreActions")} variant="secondary" onPress={() => setSheet({})} />
          </Card>
        ) : null}

        {o.seller_next_status ? <SellerStepCard order={o} /> : null}

        {o.delivery_notes || o.delivery_by ? (
          <Card style={{ gap: spacing.sm }}>
            <Text variant="subheading">{t("delivery.title")}</Text>
            {o.recipient_name ? <Text variant="label">{o.recipient_name}</Text> : null}
            {o.delivery_notes ? <Text>{o.delivery_notes}</Text> : null}
            {/* The buyer isn't told who brings it: that could reveal the seller. */}
            {o.delivery_by && !isBuyer ? <Text muted>{t(`delivery.by.${o.delivery_by}`)}</Text> : null}
            {o.buyer_phone ? <CallButton label={t("delivery.callBuyer")} phone={o.buyer_phone} /> : null}
          </Card>
        ) : null}

        <Card style={{ gap: spacing.sm }}>
          <Text variant="subheading">{t("orders.items")}</Text>
          {o.items.map((item, i) => (
            <View key={item.id} style={{ gap: 2 }}>
              {i > 0 ? <Divider /> : null}
              <Text variant="label">{item.roll_title}</Text>
              <Text variant="caption" muted>
                {t("orders.itemMeta", { code: item.roll_code, color: item.color_name })}
              </Text>
              <Row style={{ justifyContent: "space-between" }}>
                <Text muted>
                  {formatNumber(item.requested_yards)} {t("common.yd")} × {formatBDT(item.unit_price)}
                </Text>
                <Text variant="label">{formatBDT(item.subtotal, 2)}</Text>
              </Row>
              {item.seller_name ? (
                <View style={{ gap: 2, marginTop: spacing.xs }}>
                  <Text variant="caption" muted>
                    {t("delivery.collectFrom")}
                  </Text>
                  <Text>{[item.seller_name, item.seller_address].filter(Boolean).join(", ")}</Text>
                  {item.seller_phone ? <CallButton label={t("delivery.callSeller")} phone={item.seller_phone} /> : null}
                </View>
              ) : null}
            </View>
          ))}
        </Card>

        {/* Factories only see their own line items, so the order-level fees don't apply to them. */}
        {user?.role !== "FACTORY" ? (
          <Card>
            <FeeBreakdown fees={o} showSellerCharges={user?.role === "ADMIN"} />
          </Card>
        ) : (
          <Card style={{ gap: 2 }}>
            <KeyValue label={t("orders.yourItemsTotal")} value={formatBDT(itemsTotal, 2)} />
            <KeyValue label={t("orders.fabrilinkCharges")} value={`− ${formatBDT(itemsTotal - payoutTotal, 2)}`} />
            <Divider />
            <KeyValue label={t("orders.yourPayout")} value={formatBDT(payoutTotal, 2)} bold />
            <Text variant="caption" muted style={{ marginTop: spacing.xs }}>
              {t("orders.chargesNote")}
            </Text>
          </Card>
        )}

        <Card style={{ gap: spacing.md }}>
          <Text variant="subheading">{t("orders.tracking")}</Text>
          <OrderTimeline events={o.tracking_events} />
        </Card>

        {isBuyer && canBuyerCancel(o.status) ? (
          o.payment_status === "SUBMITTED" || o.payment_status === "VERIFIED" ? (
            <Text variant="caption" muted style={{ textAlign: "center" }}>
              {t("orders.paidCancelNote")}
            </Text>
          ) : (
            <Button
              title={t("orderActions.cancelOrder", { status: "" })}
              variant="ghost"
              onPress={() => setSheet({ status: "CANCELLED", only: ["CANCELLED"] })}
            />
          )
        ) : null}
        <View style={{ height: spacing.xl }} />
      </ScrollView>

      {sheet ? (
        <OrderStatusSheet
          order={o}
          visible
          onClose={() => setSheet(null)}
          initialStatus={sheet.status}
          only={sheet.only}
        />
      ) : null}
    </>
  );
}

function CallButton({ label, phone }: { label: string; phone: string }) {
  return (
    <Button
      title={`${label}: ${phone}`}
      variant="ghost"
      small
      onPress={() => void Linking.openURL(`tel:${phone}`)}
    />
  );
}
