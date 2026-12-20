import type { TFunction } from "i18next";
import { Alert, Linking } from "react-native";

import { paymentsApi } from "@/api/endpoints/payments";
import { getErrorMessage } from "@/api/errors";
import { GATEWAY_METHODS, type PaymentMethod } from "@/api/types";

/**
 * True when this method is paid on the SSLCommerz page. Only once a live store is set up;
 * before that bKash/Nagad are paid by Send Money to FabriLink's number plus the TrxID.
 */
export const isGatewayMethod = (m: string, live: boolean) => live && GATEWAY_METHODS.includes(m as PaymentMethod);

/**
 * Opens the SSLCommerz payment page (bKash / Nagad / card) for an order. After paying,
 * SSLCommerz sends the buyer back to fabrilink://order/<id>, which reopens the app.
 */
export async function openOnlinePayment(orderId: string, t: TFunction): Promise<boolean> {
  try {
    const { url } = await paymentsApi.startGateway(orderId);
    await Linking.openURL(url);
    return true;
  } catch (err) {
    Alert.alert(t("gateway.startFailed"), getErrorMessage(err));
    return false;
  }
}
