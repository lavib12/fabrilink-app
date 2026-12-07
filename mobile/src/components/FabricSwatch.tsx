import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./ui";

/** Perceived brightness of a #RRGGBB colour, 0 (black) to 1 (white). */
function brightness(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return 0.5;
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Stands in for a listing photo when the mill hasn't added one: the fabric's real
 * colour, so buyers never see a stock picture of some other fabric.
 */
export function FabricSwatch({
  hex,
  colorName,
  style,
  large = false,
}: {
  hex: string;
  colorName?: string;
  style?: StyleProp<ViewStyle>;
  large?: boolean;
}) {
  const { t } = useTranslation();
  const ink = brightness(hex) > 0.6 ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.85)";
  const valid = /^#?[0-9a-f]{6}$/i.test(hex ?? "");
  return (
    <View
      style={[styles.box, { backgroundColor: valid ? hex : "#8A8F98" }, style]}
      accessibilityLabel={t("roll.noPhoto", { color: colorName ?? "" })}
    >
      <Ionicons name="images-outline" size={large ? 36 : 24} color={ink} />
      <Text variant={large ? "label" : "caption"} color={ink} style={{ textAlign: "center" }}>
        {t("roll.noPhotoShort")}
      </Text>
      {colorName ? (
        <Text variant="caption" color={ink} numberOfLines={1}>
          {colorName}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", gap: 4, padding: 8 },
});
