import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, StyleSheet, View } from "react-native";

import { RollCard } from "@/components/RollCard";
import { Button, Card, CardSkeletonGrid, EmptyState, ErrorState, Row, Text } from "@/components/ui";
import { useRolls } from "@/hooks/queries";
import { formatNumber } from "@/lib/format";
import { findMakeIdea, type MakeSize, rollsForIdea, yardsFor } from "@/lib/makeIdeas";
import { MIN_TOUCH, radius, spacing, useTheme } from "@/theme";

const ALL_ROLLS = {};
const MAX_PIECES = 500;

export default function MakeIdeaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const idea = findMakeIdea(id);
  const rolls = useRolls(ALL_ROLLS);
  const [pieces, setPieces] = useState(10);
  const [sizeIndex, setSizeIndex] = useState<number | null>(null);
  const suitable = useMemo(() => (idea ? rollsForIdea(idea, rolls.data ?? []) : []), [idea, rolls.data]);

  if (!idea) {
    return <EmptyState title={t("make.notFound")} actionLabel={t("home.browseAll")} onAction={() => router.navigate("/buyer/catalog")} />;
  }
  const name = t(`make.items.${idea.id}.name`);
  const chosen = sizeIndex ?? idea.usual;
  const size = idea.sizes[chosen];
  const measureText = (s: MakeSize) =>
    idea.measuredBy === "bed" ? t(`make.beds.${s.measure}`) : t(`make.measure.${idea.measuredBy}`, { value: s.measure });
  const sizeName = (s: MakeSize) => s.label ?? measureText(s);

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
      <Row style={{ gap: spacing.md, alignItems: "center" }}>
        {idea.image ? <Image source={idea.image} style={styles.picture} accessibilityIgnoresInvertColors /> : null}
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="heading">{name}</Text>
          <Text muted>{t(`make.items.${idea.id}.desc`)}</Text>
        </View>
      </Row>

      <Card style={{ gap: spacing.sm }}>
        <Row style={{ alignItems: "center", gap: spacing.sm }}>
          <Ionicons name="resize-outline" size={20} color={colors.primary} />
          <Text variant="label" style={{ flex: 1 }}>
            {t("make.pickSize")}
          </Text>
          <Text variant="caption" muted>
            {t("make.yardsEach")}
          </Text>
        </Row>
        <View accessibilityRole="radiogroup" style={{ gap: spacing.xs }}>
          {idea.sizes.map((s, i) => (
            <SizeRow
              key={s.measure}
              name={sizeName(s)}
              detail={s.label ? measureText(s) : undefined}
              yards={t("make.yards", { yards: formatNumber(s.yards, 2) })}
              selected={i === chosen}
              onPress={() => setSizeIndex(i)}
            />
          ))}
        </View>
        <Row style={{ alignItems: "center", gap: spacing.md }}>
          <Text muted style={{ flex: 1 }}>
            {t("make.howMany")}
          </Text>
          <Stepper value={pieces} onChange={setPieces} />
        </Row>
        <View style={[styles.total, { backgroundColor: colors.primarySoft }]}>
          <Text variant="label" color={colors.primary} numeric>
            {size
              ? t("make.total", {
                  pieces: formatNumber(pieces, 0),
                  size: sizeName(size),
                  yards: formatNumber(yardsFor(size.yards, pieces), 1),
                })
              : ""}
          </Text>
        </View>
        <Text variant="caption" muted>
          {t("make.yardsNote")}
        </Text>
      </Card>

      <Card style={{ gap: spacing.xs }}>
        <Text variant="label">{t("make.goodFabrics")}</Text>
        <Text muted>{t(`make.items.${idea.id}.fabrics`)}</Text>
      </Card>

      <Row style={{ alignItems: "center", gap: spacing.sm }}>
        <Ionicons name="hand-left-outline" size={18} color={colors.textMuted} />
        <Text variant="caption" muted style={{ flex: 1 }}>
          {t("make.howToOrder")}
        </Text>
      </Row>
      <Text variant="subheading">{t("make.fabricsFor", { name })}</Text>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <FlatList
        data={suitable}
        keyExtractor={(r) => r.id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.md }}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={{ flex: 1, maxWidth: "50%" }}>
            <RollCard roll={item} />
          </View>
        )}
        ListEmptyComponent={
          rolls.isLoading ? (
            <CardSkeletonGrid count={4} />
          ) : rolls.isError ? (
            <ErrorState error={rolls.error} onRetry={() => void rolls.refetch()} />
          ) : (
            <View style={{ gap: spacing.md }}>
              <Text muted>{t("make.noneYet")}</Text>
              <Button title={t("make.postRequest")} onPress={() => router.push("/requests/new")} />
              <Button title={t("home.browseAll")} variant="secondary" onPress={() => router.navigate("/buyer/catalog")} />
            </View>
          )
        }
      />
    </>
  );
}

function SizeRow({
  name,
  detail,
  yards,
  selected,
  onPress,
}: {
  name: string;
  detail?: string;
  yards: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={[name, detail, yards].filter(Boolean).join(", ")}
      style={[
        styles.sizeRow,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
        },
      ]}
    >
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={20}
        color={selected ? colors.primary : colors.textMuted}
      />
      <Text variant="label" style={detail ? { width: 40 } : { flex: 1 }}>
        {name}
      </Text>
      {detail ? (
        <Text muted style={{ flex: 1 }}>
          {detail}
        </Text>
      ) : null}
      <Text variant="label" numeric color={selected ? colors.primary : colors.text}>
        {yards}
      </Text>
    </Pressable>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const step = value >= 50 ? 10 : value >= 10 ? 5 : 1;
  const btn = (icon: "remove" | "add", next: number, label: string) => (
    <Pressable
      onPress={() => onChange(Math.min(MAX_PIECES, Math.max(1, next)))}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.stepBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
    >
      <Ionicons name={icon} size={20} color={colors.primary} />
    </Pressable>
  );
  return (
    <Row style={{ alignItems: "center", gap: spacing.sm }}>
      {btn("remove", value - step, t("make.fewer"))}
      <Text variant="label" numeric style={{ minWidth: 36 }} center accessibilityLiveRegion="polite">
        {value}
      </Text>
      {btn("add", value + step, t("make.more"))}
    </Row>
  );
}

const styles = StyleSheet.create({
  picture: { width: 112, height: 112, borderRadius: radius.lg },
  total: { padding: spacing.md, borderRadius: radius.md },
  sizeRow: {
    minHeight: MIN_TOUCH,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  stepBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
