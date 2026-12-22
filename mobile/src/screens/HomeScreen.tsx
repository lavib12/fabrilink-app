import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { FabricRollListItem, RollFilters } from "@/api/types";
import { RollCard } from "@/components/RollCard";
import { Row, Skeleton, Text } from "@/components/ui";
import { useCart, useCategories, useRolls } from "@/hooks/queries";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { formatBDT, formatNumber, toNumber } from "@/lib/format";
import { ideasForRoll } from "@/lib/makeIdeas";
import { MIN_TOUCH, radius, spacing, useTheme } from "@/theme";
import { useAuth } from "@/store/auth";

type IconName = ComponentProps<typeof Ionicons>["name"];

const LOGO = require("../../assets/icon.png");
const SLIDE_MS = 4500;
const RAIL_CARD_WIDTH = 168;
const ALL_ROLLS: RollFilters = {};
const EXCLUSIVE: RollFilters = { custom_only: true };

/** An icon per category, picked from words in its name; anything else gets a fabric roll. */
function categoryIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/denim|twill|jean/.test(n)) return "shirt-outline";
  if (/knit|jersey|rib|fleece/.test(n)) return "layers-outline";
  if (/silk|luxury|satin/.test(n)) return "diamond-outline";
  if (/cotton|woven|poplin/.test(n)) return "leaf-outline";
  if (/poly|synthetic|nylon/.test(n)) return "water-outline";
  if (/linen/.test(n)) return "sunny-outline";
  return "color-palette-outline";
}

function greetName(user: { profile: { first_name: string } | null; company: { name: string } | null } | null) {
  return user?.profile?.first_name || user?.company?.name || "";
}

function goCatalog(category?: string) {
  router.navigate((category ? { pathname: "/buyer/catalog", params: { category } } : "/buyer/catalog") as Href);
}

export function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const signedIn = useAuth((s) => s.status === "authenticated");
  const user = useAuth((s) => s.user);
  const cart = useCart();
  const cartCount = signedIn ? (cart.data?.items.length ?? 0) : 0;

  const categories = useCategories();
  const rolls = useRolls(ALL_ROLLS);
  const exclusive = useRolls(EXCLUSIVE, signedIn);

  const all = rolls.data ?? [];
  const newest = all.slice(0, 10);
  const bestPrice = useMemo(
    () => [...all].sort((a, b) => toNumber(a.price_per_yard) - toNumber(b.price_per_yard)).slice(0, 10),
    [all]
  );
  const samples = useMemo(() => all.filter((r) => r.is_sample_available).slice(0, 10), [all]);

  const refreshing = rolls.isRefetching || categories.isRefetching;
  const refresh = () => {
    void rolls.refetch();
    void categories.refetch();
    if (signedIn) void exclusive.refetch();
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {/* Brand header */}
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: insets.top + spacing.md }]}>
        <Row style={{ alignItems: "center", gap: spacing.md }}>
          <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1 }}>
            <Text variant="heading" color={colors.primaryText}>
              FabriLink
            </Text>
            <Text variant="caption" color={colors.primaryText} style={{ opacity: 0.85 }} numberOfLines={1}>
              {greetName(user) ? t("home.hello", { name: greetName(user) }) : t("home.tagline")}
            </Text>
          </View>
          {signedIn ? (
            <Pressable
              onPress={() => router.navigate("/buyer/cart")}
              accessibilityRole="button"
              accessibilityLabel={t("tabs.cart")}
              style={styles.headerIcon}
              hitSlop={8}
            >
              <Ionicons name="cart-outline" size={26} color={colors.primaryText} />
              {cartCount > 0 ? (
                <View style={[styles.dot, { backgroundColor: colors.exclusive }]}>
                  <Text variant="caption" color="#FFFFFF" style={{ fontSize: 11, lineHeight: 14 }}>
                    {cartCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ) : null}
        </Row>
        <Pressable
          onPress={() => goCatalog()}
          accessibilityRole="search"
          accessibilityLabel={t("catalog.searchPlaceholder")}
          style={[styles.search, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <Text muted numberOfLines={1} style={{ flex: 1 }}>
            {t("catalog.searchPlaceholder")}
          </Text>
        </Pressable>
      </View>

      <BannerCarousel rolls={all} />

      {/* Catalog: its own section, as the way into every fabric */}
      <SectionTitle title={t("home.shopByCategory")} action={t("home.seeAll")} onAction={() => goCatalog()} />
      <View style={styles.categoryGrid}>
        <CategoryTile label={t("home.fullCatalog")} icon="grid" highlight onPress={() => goCatalog()} />
        {categories.isLoading
          ? [0, 1, 2].map((i) => (
              <View key={i} style={styles.categoryCell}>
                <Skeleton height={88} />
              </View>
            ))
          : (categories.data ?? [])
              .slice(0, 7)
              .map((c) => (
                <CategoryTile key={c.id} label={c.name} icon={categoryIcon(c.name)} onPress={() => goCatalog(c.slug)} />
              ))}
      </View>

      <Pressable
        onPress={() => goCatalog()}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.catalogCard,
          { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.9 : 1 },
        ]}
      >
        <View style={[styles.catalogIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="albums-outline" size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="label">{t("home.catalogTitle")}</Text>
          <Text variant="caption" muted>
            {rolls.data ? t("home.catalogCount", { count: all.length }) : t("home.catalogSubtitle")}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
      </Pressable>

      {signedIn && (exclusive.data?.length ?? 0) > 0 ? (
        <RollRail
          title={t("home.forYou")}
          rolls={exclusive.data ?? []}
          loading={exclusive.isLoading}
          onSeeAll={() => router.navigate("/buyer/exclusive")}
        />
      ) : null}
      <RollRail title={t("home.newArrivals")} rolls={newest} loading={rolls.isLoading} onSeeAll={() => goCatalog()} />
      <RollRail title={t("home.bestPrice")} rolls={bestPrice} loading={rolls.isLoading} onSeeAll={() => goCatalog()} />
      {samples.length > 0 ? (
        <RollRail title={t("home.samples")} rolls={samples} loading={false} onSeeAll={() => goCatalog()} />
      ) : null}

      <View style={{ paddingHorizontal: spacing.md, marginTop: spacing.xl }}>
        <Pressable
          onPress={() => goCatalog()}
          accessibilityRole="button"
          style={({ pressed }) => [styles.bigButton, { backgroundColor: colors.primary, opacity: pressed ? 0.9 : 1 }]}
        >
          <Text variant="label" color={colors.primaryText}>
            {t("home.browseAll")}
          </Text>
          <Ionicons name="arrow-forward" size={18} color={colors.primaryText} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

// ---------- banner carousel ----------

/** A slide is either a featured fabric with its photo, or a short promo. */
type Slide =
  | { kind: "roll"; key: string; roll: FabricRollListItem }
  | { kind: "promo"; key: "samples" | "request"; icon: IconName; bg: string; onPress: () => void };

const HERO_COUNT = 5;

function BannerCarousel({ rolls }: { rolls: FabricRollListItem[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const signedIn = useAuth((s) => s.status === "authenticated");
  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slideWidth = Math.min(width, 720) - spacing.md * 2;

  const slides: Slide[] = useMemo(() => {
    // Fabrics with a photo first, then the rest, so the banner leads with real pictures.
    const hero = [...rolls]
      .sort((a, b) => Number(Boolean(b.primary_image)) - Number(Boolean(a.primary_image)))
      .slice(0, HERO_COUNT)
      .map((roll): Slide => ({ kind: "roll", key: roll.id, roll }));
    return [
      ...hero,
      {
        kind: "promo",
        key: "samples",
        icon: "color-palette-outline",
        bg: colors.exclusive,
        onPress: () => router.navigate(signedIn ? "/samples" : "/login"),
      },
      {
        kind: "promo",
        key: "request",
        icon: "megaphone-outline",
        bg: colors.info,
        onPress: () => router.navigate(signedIn ? "/requests" : "/login"),
      },
    ];
  }, [rolls, colors.exclusive, colors.info, signedIn]);

  useEffect(() => {
    if (reducedMotion || paused || slides.length < 2) return;
    const id = setInterval(() => {
      setIndex((i) => {
        const next = (i + 1) % slides.length;
        listRef.current?.scrollToOffset({ offset: next * (slideWidth + spacing.sm), animated: true });
        return next;
      });
    }, SLIDE_MS);
    return () => clearInterval(id);
  }, [reducedMotion, paused, slideWidth, slides.length]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(e.nativeEvent.contentOffset.x / (slideWidth + spacing.sm)));
  };

  const renderSlide = ({ item }: { item: Slide }) => {
    if (item.kind === "roll") {
      const r = item.roll;
      return (
        <Pressable
          onPress={() => router.push({ pathname: "/roll/[id]", params: { id: r.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${r.title}, ${formatBDT(r.price_per_yard)} ${t("common.perYard")}. ${t("home.hero.cta")}`}
          style={[styles.slide, styles.heroSlide, { width: slideWidth, backgroundColor: r.color_hex || colors.primary }]}
        >
          {r.primary_image ? (
            <Image
              source={{ uri: r.primary_image }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={250}
              accessibilityIgnoresInvertColors
            />
          ) : null}
          {/* Darken the lower part so the white text stays readable on any photo. */}
          <View style={styles.heroShadeTop} />
          <View style={styles.heroShade} />
          <View style={{ gap: 2 }}>
            <Row style={{ gap: spacing.xs, flexWrap: "wrap" }}>
              <View style={[styles.heroTag, { backgroundColor: colors.tape }]}>
                <Text variant="caption" color={colors.tapeInk} style={{ fontWeight: "700" }}>
                  {t("home.hero.eyebrow")}
                </Text>
              </View>
              {r.is_sample_available ? (
                <View style={[styles.heroTag, { backgroundColor: "rgba(255,255,255,0.9)" }]}>
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: "700" }}>
                    {t("home.hero.sample")}
                  </Text>
                </View>
              ) : null}
            </Row>
            <Text variant="subheading" color="#FFFFFF" numberOfLines={2}>
              {r.title}
            </Text>
            {/* Buyers see the fabric, not which mill listed it. */}
            <Text variant="caption" color="#FFFFFF" style={{ opacity: 0.9 }} numberOfLines={1} numeric>
              {[r.composition, r.gsm ? `${r.gsm} GSM` : ""].filter(Boolean).join(" · ")}
            </Text>
            <CanMake roll={r} />
            <Row style={{ alignItems: "center", justifyContent: "space-between", marginTop: spacing.xs }}>
              <Text variant="subheading" color="#FFFFFF" numeric>
                {formatBDT(r.price_per_yard)}
                <Text variant="caption" color="#FFFFFF">
                  /{t("common.yd")}
                </Text>
              </Text>
              <View style={[styles.heroCta, { backgroundColor: "#FFFFFF" }]}>
                <Text variant="caption" color={colors.primary} style={{ fontWeight: "700" }}>
                  {t("home.hero.cta")}
                </Text>
                <Ionicons name="arrow-forward" size={14} color={colors.primary} />
              </View>
            </Row>
          </View>
        </Pressable>
      );
    }
    return (
      <Pressable
        onPress={item.onPress}
        accessibilityRole="button"
        accessibilityLabel={`${t(`home.slides.${item.key}.title`)}. ${t(`home.slides.${item.key}.cta`)}`}
        style={[styles.slide, styles.promoSlide, { width: slideWidth, backgroundColor: item.bg }]}
      >
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="caption" color="#FFFFFF" style={{ letterSpacing: 1 }}>
            {t(`home.slides.${item.key}.eyebrow`).toUpperCase()}
          </Text>
          <Text variant="subheading" color="#FFFFFF" numberOfLines={2}>
            {t(`home.slides.${item.key}.title`)}
          </Text>
          <Text variant="caption" color="#FFFFFF" style={{ opacity: 0.9 }} numberOfLines={2}>
            {t(`home.slides.${item.key}.body`)}
          </Text>
          <View style={[styles.slideCta, { borderColor: "#FFFFFF" }]}>
            <Text variant="caption" color="#FFFFFF" style={{ fontWeight: "700" }}>
              {t(`home.slides.${item.key}.cta`)}
            </Text>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </View>
        </View>
        <Ionicons name={item.icon} size={84} color="#FFFFFF" style={{ opacity: 0.25 }} />
      </Pressable>
    );
  };

  return (
    <View style={{ marginTop: spacing.lg }}>
      <FlatList
        ref={listRef}
        data={slides}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={slideWidth + spacing.sm}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: spacing.md, gap: spacing.sm }}
        onMomentumScrollEnd={onScrollEnd}
        onScrollBeginDrag={() => setPaused(true)}
        onScrollEndDrag={() => setTimeout(() => setPaused(false), SLIDE_MS)}
        keyExtractor={(s) => s.key}
        renderItem={renderSlide}
      />
      <Row style={{ justifyContent: "center", gap: 6, marginTop: spacing.sm }}>
        {slides.map((s, i) => (
          <View
            key={s.key}
            style={[
              styles.pageDot,
              { backgroundColor: i === index ? colors.primary : colors.border, width: i === index ? 18 : 6 },
            ]}
          />
        ))}
      </Row>
    </View>
  );
}

/** Small pictures of what this fabric can become, so buyers can imagine the finished piece. */
function CanMake({ roll }: { roll: FabricRollListItem }) {
  const { t } = useTranslation();
  const ideas = ideasForRoll(roll);
  if (ideas.length === 0) return null;
  return (
    <View style={{ gap: 4, marginTop: spacing.xs }}>
      <Text variant="caption" color="#FFFFFF" style={{ opacity: 0.9 }}>
        {t("home.hero.canMake")}
      </Text>
      <Row style={{ gap: spacing.xs, flexWrap: "wrap" }}>
        {ideas.map((m) => (
          <Pressable
            key={m.id}
            style={styles.makeChip}
            onPress={() => router.push({ pathname: "/make/[id]", params: { id: m.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${t(`make.items.${m.id}.name`)}, ${t("home.hero.yardsEach", { yards: formatNumber(m.yards, 2) })}`}
          >
            <Image source={m.image} style={styles.makeThumb} accessibilityIgnoresInvertColors />
            <View>
              <Text variant="caption" color="#17262B" style={{ fontWeight: "700", lineHeight: 15 }} numberOfLines={1}>
                {t(`make.items.${m.id}.name`)}
              </Text>
              <Text variant="caption" color="#5B6B6E" style={{ fontSize: 11, lineHeight: 13 }} numeric>
                {t("home.hero.yardsEach", { yards: formatNumber(m.yards, 2) })}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={14} color="#5B6B6E" />
          </Pressable>
        ))}
      </Row>
    </View>
  );
}

// ---------- pieces ----------

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useTheme();
  return (
    <Row style={styles.sectionTitle}>
      <Text variant="subheading" style={{ flex: 1 }}>
        {title}
      </Text>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="link" hitSlop={8} style={styles.seeAll}>
          <Text variant="caption" color={colors.primary} style={{ fontWeight: "700" }}>
            {action}
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      ) : null}
    </Row>
  );
}

function CategoryTile({
  label,
  icon,
  onPress,
  highlight,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  highlight?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.categoryCell, { opacity: pressed ? 0.8 : 1 }]}
    >
      <View
        style={[
          styles.categoryIcon,
          { backgroundColor: highlight ? colors.primary : colors.surface, borderColor: colors.border },
        ]}
      >
        <Ionicons name={icon} size={26} color={highlight ? colors.primaryText : colors.primary} />
      </View>
      <Text variant="caption" center numberOfLines={2} style={{ fontWeight: highlight ? "700" : "500" }}>
        {label}
      </Text>
    </Pressable>
  );
}

function RollRail({
  title,
  rolls,
  loading,
  onSeeAll,
}: {
  title: string;
  rolls: FabricRollListItem[];
  loading: boolean;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  if (!loading && rolls.length === 0) return null;
  return (
    <View>
      <SectionTitle title={title} action={t("home.seeAll")} onAction={onSeeAll} />
      {loading ? (
        <Row style={{ paddingHorizontal: spacing.md, gap: spacing.sm }}>
          {[0, 1].map((i) => (
            <View key={i} style={{ width: RAIL_CARD_WIDTH }}>
              <Skeleton height={230} />
            </View>
          ))}
        </Row>
      ) : (
        <FlatList
          data={rolls}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing.md, gap: spacing.sm }}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => (
            <View style={{ width: RAIL_CARD_WIDTH }}>
              <RollCard roll={item} />
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
    borderBottomLeftRadius: radius.sheet,
    borderBottomRightRadius: radius.sheet,
  },
  logo: { width: 44, height: 44, borderRadius: radius.md },
  headerIcon: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  dot: {
    position: "absolute",
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: MIN_TOUCH + 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  slide: { minHeight: 200, padding: spacing.lg, borderRadius: radius.lg, overflow: "hidden" },
  promoSlide: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  heroSlide: { justifyContent: "flex-end" },
  heroShadeTop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(10,25,28,0.15)" },
  heroShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "70%", backgroundColor: "rgba(10,25,28,0.55)" },
  makeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 3,
    paddingLeft: 3,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  makeThumb: { width: 38, height: 38, borderRadius: radius.sm },
  heroTag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  heroCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  slideCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  pageDot: { height: 6, borderRadius: 3 },
  sectionTitle: {
    alignItems: "center",
    paddingHorizontal: spacing.md,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  seeAll: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: MIN_TOUCH / 1.5 },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: spacing.md - spacing.xs,
    rowGap: spacing.md,
  },
  categoryCell: { width: "25%", paddingHorizontal: spacing.xs, alignItems: "center", gap: 6 },
  categoryIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  catalogCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  catalogIcon: { width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  bigButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: MIN_TOUCH + 8,
    borderRadius: radius.lg,
  },
});
