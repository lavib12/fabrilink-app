import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, View } from "react-native";

import { getErrorMessage } from "@/api/errors";
import type { CompanyAddress } from "@/api/types";
import { useSaveAddress } from "@/hooks/queries";
import { DIVISIONS } from "@/lib/bdDistricts";
import { addressSchema, type AddressValues } from "@/lib/schemas";
import { useAuth } from "@/store/auth";
import { spacing, useTheme } from "@/theme";

import { Button, Chip, FormField, Row, Text } from "./ui";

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
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const user = useAuth((s) => s.user);
  const save = useSaveAddress();
  const known = DIVISIONS.find((d) => d.name === address?.division);
  const { control, handleSubmit, setValue, formState } = useForm<AddressValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      contact_name: address?.contact_name || user?.company?.name || "",
      contact_phone: address?.contact_phone || user?.phone || "",
      division: known?.name ?? "",
      district: known?.districts.some(([d]) => d === address?.district) ? address!.district : "",
      upazila_thana: address?.upazila_thana ?? "",
      street_address: address?.street_address ?? "",
    },
  });
  const division = useWatch({ control, name: "division" });
  const district = useWatch({ control, name: "district" });
  const bangla = i18n.language === "bn";

  const submit = handleSubmit(async (values) => {
    try {
      onSaved(await save.mutateAsync({ id: address?.id, input: { ...values, address_type: "DELIVERY" } }));
    } catch (err) {
      Alert.alert(t("common.errorTitle"), getErrorMessage(err));
    }
  });

  const fieldError = (message?: string) => (message ? <Text color={colors.danger}>{t(message)}</Text> : null);

  return (
    <View style={{ gap: spacing.md }}>
      <FormField control={control} name="contact_name" label={t("address.name")} />
      <FormField control={control} name="contact_phone" label={t("address.phone")} keyboardType="phone-pad" placeholder="01712345678" />

      <View style={{ gap: spacing.sm }}>
        <Text variant="label">{t("address.division")}</Text>
        <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
          {DIVISIONS.map((d) => (
            <Chip
              key={d.name}
              label={bangla ? d.bn : d.name}
              selected={division === d.name}
              onPress={() => {
                setValue("division", d.name, { shouldValidate: formState.isSubmitted });
                setValue("district", "");
              }}
            />
          ))}
        </Row>
        {fieldError(formState.errors.division?.message)}
      </View>

      {division ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="label">{t("address.district")}</Text>
          <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
            {DIVISIONS.find((d) => d.name === division)?.districts.map(([name, bn]) => (
              <Chip
                key={name}
                label={bangla ? bn : name}
                selected={district === name}
                onPress={() => setValue("district", name, { shouldValidate: formState.isSubmitted })}
              />
            ))}
          </Row>
          {fieldError(formState.errors.district?.message)}
        </View>
      ) : null}

      <FormField control={control} name="upazila_thana" label={t("address.area")} placeholder={t("address.areaPlaceholder")} />
      <FormField control={control} name="street_address" label={t("address.street")} placeholder={t("address.streetPlaceholder")} multiline />

      <Button title={t("address.save")} onPress={() => void submit()} loading={save.isPending} />
      {onCancel ? <Button title={t("common.cancel")} variant="ghost" onPress={onCancel} /> : null}
    </View>
  );
}
