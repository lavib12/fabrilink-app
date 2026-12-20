import { router } from "expo-router";
import type { TFunction } from "i18next";
import { Alert } from "react-native";

import { getErrorCode, getErrorMessage } from "@/api/errors";

/** Shows a purchase failure; unverified companies are offered the KYC screen. */
export function showPurchaseError(err: unknown, t: TFunction) {
  if (getErrorCode(err) === "company_not_verified") {
    Alert.alert(t("kyc.requiredTitle"), getErrorMessage(err), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("kyc.goToKyc"), onPress: () => router.push("/pending-approval") },
    ]);
    return;
  }
  Alert.alert(t("common.errorTitle"), getErrorMessage(err));
}
