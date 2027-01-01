import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useLocale } from "../locale";
import { Brand, colors, Icon, surface, typography, useColumns } from "../ui";
import { ListingCard } from "./ListingCard";
import type { PublicListing } from "@pachi/contracts";

export function DiscoveryHeader({
  back = false,
  onBack,
  floating = false,
  action,
}: {
  back?: boolean;
  onBack?: () => void;
  floating?: boolean;
  action?: React.ReactNode;
}) {
  const router = useRouter();
  const { locale, setLocale, t } = useLocale();
  return (
    <View
      pointerEvents={floating ? "box-none" : "auto"}
      style={[styles.header, floating && styles.floating]}
    >
      <View style={styles.brandRow}>
        {back && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("back")}
            onPress={
              onBack ??
              (() => (router.canGoBack() ? router.back() : router.replace("/")))
            }
            style={styles.back}
          >
            <Icon name="back" />
          </Pressable>
        )}
        {!floating && <Brand width={back ? 84 : 128} />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("languageLabel")}
          onPress={() => setLocale(locale === "en" ? "fr" : "en")}
          style={styles.language}
        >
          <Text style={styles.languageText}>{t("language")}</Text>
        </Pressable>
        {action}
      </View>
    </View>
  );
}
export function ListingGrid({
  items,
  returnTo = "/",
  twoAcross = false,
}: {
  items: PublicListing[];
  returnTo?: string;
  twoAcross?: boolean;
}) {
  const columns = Math.min(
    useColumns(),
    twoAcross || items.length === 2 ? 2 : 3,
  );
  return (
    <View style={styles.grid}>
      {items.map((listing) => (
        <View
          key={listing.id}
          style={{
            width: columns === 1 ? "100%" : columns === 2 ? "49%" : "32%",
            flexGrow: 0,
          }}
        >
          <ListingCard listing={listing} returnTo={returnTo} />
        </View>
      ))}
    </View>
  );
}
export function Loading({ more = false }: { more?: boolean }) {
  const { t } = useLocale();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t(more ? "loadingMore" : "loading")}
      style={styles.loading}
    >
      <ActivityIndicator color={colors.forest} />
      <Text style={styles.loadingText}>
        {t(more ? "loadingMore" : "loading")}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  floating: { position: "absolute", top: 8, left: 16, right: 16, zIndex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 52,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  back: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: surface.quiet,
    borderRadius: 22,
  },
  language: {
    minWidth: 65,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 10,
    borderRadius: 22,
    backgroundColor: surface.quiet,
  },
  languageText: {
    fontFamily: typography.body,
    color: surface.ink,
    fontSize: 12,
    fontWeight: "600",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    columnGap: "2%",
    rowGap: 32,
  },
  loading: {
    paddingVertical: 45,
    flexDirection: "row",
    gap: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    fontFamily: typography.body,
    color: surface.secondary,
    fontSize: 14,
  },
});
