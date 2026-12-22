import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, View } from "react-native";

import { getErrorMessage } from "@/api/errors";
import type { CompanyAddress } from "@/api/types";
import { useSaveAddress } from "@/hooks/queries";
import { addressSchema, type AddressValues } from "@/lib/schemas";
import { useAuth } from "@/store/auth";
import { spacing } from "@/theme";

import { Button, FormField } from "./ui";

/** Add or edit one delivery address: receiver, phone, division, district, area, street. */
export function AddressForm({
  address,
  onSaved,
  onCancel,
}: {
  address?: CompanyAddress;
  onSaved: (a: CompanyAddress) => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const save = useSaveAddress();
  const { control, handleSubmit } = useForm<AddressValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      contact_name: address?.contact_name || user?.company?.name || "",
      contact_phone: address?.contact_phone || user?.phone || "",
      division: address?.division ?? "",
      district: address?.district ?? "",
      upazila_thana: address?.upazila_thana ?? "",
      street_address: address?.street_address ?? "",
    },
  });

  const submit = handleSubmit(async (values) => {
    try {
      onSaved(await save.mutateAsync({ id: address?.id, input: { ...values, address_type: "DELIVERY" } }));
    } catch (err) {
      Alert.alert(t("common.errorTitle"), getErrorMessage(err));
    }
  });

  return (
    <View style={{ gap: spacing.md }}>
      <FormField control={control} name="contact_name" label={t("address.name")} />
      <FormField control={control} name="contact_phone" label={t("address.phone")} keyboardType="phone-pad" placeholder="01712345678" />

      <FormField control={control} name="division" label={t("address.division")} placeholder={t("address.divisionPlaceholder")} />
      <FormField control={control} name="district" label={t("address.district")} placeholder={t("address.districtPlaceholder")} />
      <FormField control={control} name="upazila_thana" label={t("address.area")} placeholder={t("address.areaPlaceholder")} />
      <FormField control={control} name="street_address" label={t("address.street")} placeholder={t("address.streetPlaceholder")} multiline />

      <Button title={t("address.save")} onPress={() => void submit()} loading={save.isPending} />
      {onCancel ? <Button title={t("common.cancel")} variant="ghost" onPress={onCancel} /> : null}
    </View>
  );
}
