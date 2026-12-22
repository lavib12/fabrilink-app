import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";

import { getErrorMessage } from "@/api/errors";
import type { DeliveryBy, Order } from "@/api/types";
import { useUpdateOrderStatus } from "@/hooks/queries";
import { spacing } from "@/theme";

import { Button, Card, Chip, Row, Text } from "./ui";

/** The seller's next job on an order: cut, pack (choosing who delivers), send, hand over. */
export function SellerStepCard({ order }: { order: Order }) {
  const { t } = useTranslation();
  const update = useUpdateOrderStatus();
  const [deliveryBy, setDeliveryBy] = useState<DeliveryBy>("FABRILINK");
  const step = order.seller_next_status;
  if (!step) return null;

  const choosesDelivery = step === "PACKED";

  const submit = async () => {
    try {
      await update.mutateAsync({ id: order.id, status: step, deliveryBy: choosesDelivery ? deliveryBy : undefined });
    } catch (err) {
      Alert.alert(t("common.errorTitle"), getErrorMessage(err));
    }
  };

  // Steps can't be undone, so ask once more.
  const confirm = () =>
    Alert.alert(t(`sellerStep.${step}.action`), t("sellerStep.confirm", { order: order.order_number }), [
      { text: t("common.back"), style: "cancel" },
      { text: t("common.confirm"), onPress: () => void submit() },
    ]);

  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="subheading">{t("sellerStep.title")}</Text>
      <Text muted>{t(`sellerStep.${step}.body`)}</Text>
      {choosesDelivery ? (
        order.can_seller_deliver ? (
          <>
            <Text variant="label">{t("delivery.who")}</Text>
            <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
              {(["FABRILINK", "SELLER"] as const).map((d) => (
                <Chip key={d} label={t(`delivery.choice.${d}`)} selected={deliveryBy === d} onPress={() => setDeliveryBy(d)} />
              ))}
            </Row>
          </>
        ) : (
          <Text variant="caption" muted>
            {t(order.payment_method === "COD" ? "delivery.codNote" : "delivery.sharedNote")}
          </Text>
        )
      ) : null}
      <Button title={t(`sellerStep.${step}.action`)} onPress={confirm} loading={update.isPending} />
    </Card>
  );
}
