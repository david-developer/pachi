import { SavedNotice } from "../../Saved";
import type { PublicListing } from "@pachi/contracts";
import { useRouter } from "expo-router";
import { useId, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useMarketplace } from "../../api";
import { serializeQuery, type Query } from "../../data/marketplace";
import { useLocale } from "../../locale";
import { Brand, colors, Icon, Notice, typography } from "../../ui";
import type { useDiscovery } from "../../useDiscovery";
import { Loading } from "../DiscoveryParts";
import { MemberNav } from "./MemberNav";
import { CityRow, PlotRow } from "./CityRow";
import { HomeIcon, PurposeRow, surface, type Purpose } from "./HomeControls";
import { SearchSheet } from "./SearchSheet";
import { purposePanelProps } from "./usePurposeTabs";

export type HomeProps = {
  purpose: Purpose;
  setPurpose: (next: Purpose) => void;
  criteria: Query;
  setCriteria: (criteria: Query) => void;
  listings: ReturnType<typeof useDiscovery>;
};

export function PhoneHome({
  purpose,
  setPurpose,
  criteria,
  onApply,
  listings,
  open,
  setOpen,
}: HomeProps & {
  open: boolean;
  setOpen: (open: boolean) => void;
  onApply: (query: Query) => void;
}) {
  const { t, setLocale, locale } = useLocale();
  const { configured, isTestPreview } = useMarketplace();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const available = width - insets.left - insets.right;
  const gutter = available < 360 ? 16 : 20;
  const panelId = useId();
  const trigger = useRef<{ focus: () => void } | null>(null);
  const [mode, setMode] = useState<"city" | "filters" | "search">("search");
  const plot = listings.items.find(
    (item) => item.property.property_type === "LAND",
  );
  const scroll = useRef<ScrollView>(null);
  const selected = purpose ? { purpose } : {};
  // Insertion order retains both the first city seen and the order within it.
  const groups = new Map<string, PublicListing[]>();
  for (const item of listings.items) {
    const city = item.location.city;
    const group = groups.get(city);
    if (group) group.push(item);
    else groups.set(city, [item]);
  }
  function results(query: Query) {
    const search = serializeQuery(query).toString();
    router.push(search ? `/listings?${search}` : "/listings");
  }
  function openSearch(next: typeof mode, button: { focus: () => void }) {
    trigger.current = button;
    setMode(next);
    // Web's ModalFocusTrap remembers the focused element and restores it on unmount.
    if (Platform.OS === "web") trigger.current?.focus();
    setOpen(true);
  }
  function close() {
    setOpen(false);
    if (Platform.OS !== "web") {
      requestAnimationFrame(() => trigger.current?.focus());
    }
  }
  return (
    <SafeAreaView
      {...(Platform.OS === "web" && open && { "aria-hidden": true })}
      edges={["left", "right", "bottom"]}
      style={styles.screen}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.page}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={listings.retry}
            tintColor={surface.ink}
          />
        }
      >
        <View style={styles.mast}>
          <View
            style={[
              styles.brand,
              {
                paddingHorizontal: gutter,
                minHeight: available < 360 ? 44 : 49,
              },
            ]}
          >
            <Brand width={99} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                t("city") + " · " + (criteria.city || t("country"))
              }
              onPress={(e) => openSearch("city", e.currentTarget)}
              style={styles.city}
            >
              <Icon name="pin" size={16} color={surface.ink} />
              <Text numberOfLines={1} style={styles.mastLabel}>
                {criteria.city || t("country")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("languageLabel")}
              onPress={() => setLocale(locale === "en" ? "fr" : "en")}
              style={styles.language}
            >
              <Text style={styles.mastLabel}>
                {locale === "en" ? "FR" : "EN"}
              </Text>
            </Pressable>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginHorizontal: gutter,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("homeSearch")}
              aria-haspopup="dialog"
              onPress={(e) => openSearch("search", e.currentTarget)}
              style={({ pressed }) => [styles.find, pressed && styles.pressed]}
            >
              <Icon name="search" size={20} color={surface.ink} />
              <Text style={styles.findText}>{t("homeSearch")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("filters")}
              aria-haspopup="dialog"
              onPress={(e) => openSearch("filters", e.currentTarget)}
              style={styles.filter}
            >
              <Icon name="filters" color="#fff" size={22} />
            </Pressable>
          </View>
          <PurposeRow
            purpose={purpose}
            onSelect={setPurpose}
            panelId={panelId}
          />
        </View>
        <SavedNotice />
        <View style={styles.feed} {...purposePanelProps(panelId, purpose)}>
          {!configured || listings.loading || listings.error || !groups.size ? (
            <View style={{ paddingHorizontal: gutter }}>
              {!configured ? (
                <Notice
                  title={t("configurationError")}
                  message={t("configurationMessage")}
                />
              ) : listings.loading ? (
                <Loading />
              ) : listings.error ? (
                <Notice
                  kind="error"
                  title={t("homeError")}
                  message={t("errorMessage")}
                  action={t("retry")}
                  onAction={listings.retry}
                />
              ) : (
                <Notice
                  title={t("homeEmpty")}
                  message={t("homeEmptyMessage")}
                />
              )}
            </View>
          ) : (
            [...groups].map(([city, items]) => (
              <CityRow
                key={city}
                city={city}
                items={items}
                width={available}
                gutter={gutter}
                purpose={purpose}
                onOpen={() => results({ ...selected, city })}
              />
            ))
          )}
        </View>
        {plot && !listings.loading && !listings.error && (
          <PlotRow
            listing={plot}
            onPress={() => results({ ...selected, property_type: "LAND" })}
          />
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => results({})}
          style={styles.all}
        >
          <Text style={styles.findText}>{t("allListings")}</Text>
          <HomeIcon name="next" />
        </Pressable>
        {isTestPreview && (
          <Text style={styles.note}>{t("testDescription")}</Text>
        )}
      </ScrollView>
      <MemberNav
        active="browse"
        onSelect={(item) =>
          item === "browse"
            ? scroll.current?.scrollTo({ y: 0, animated: false })
            : router.push("/member?section=" + item)
        }
      />
      {open && (
        <SearchSheet
          mode={mode}
          initial={{ ...criteria, ...selected }}
          cities={[...groups.keys()]}
          onClose={close}
          onApply={onApply}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  page: { paddingBottom: 24 },
  mast: { paddingBottom: 3 },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  city: {
    flex: 1,
    minHeight: 44,
    minWidth: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  language: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  mastLabel: {
    fontFamily: typography.body,
    fontSize: 13,
    fontWeight: "600",
    color: surface.ink,
    flexShrink: 1,
  },
  filter: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: surface.action,
    alignItems: "center",
    justifyContent: "center",
  },
  all: {
    minHeight: 48,
    marginHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  find: {
    marginTop: 2,
    marginBottom: 5,
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 17,
    paddingVertical: 10,
    gap: 9,
    backgroundColor: colors.white,
    borderRadius: 28,
    borderColor: "rgba(34,35,33,0.09)",
    borderWidth: 1,
    boxShadow: "0 3px 12px rgba(34,35,33,0.09), 0 1px 3px rgba(34,35,33,0.04)",
  },
  pressed: { backgroundColor: surface.quiet },
  findText: {
    fontSize: 14,
    fontFamily: typography.body,
    fontWeight: "600",
    letterSpacing: -0.2,
    color: surface.ink,
    flexShrink: 1,
  },
  feed: { gap: 10 },
  note: {
    margin: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderColor: surface.divider,
    color: surface.secondary,
    fontSize: 12,
    fontFamily: typography.body,
    lineHeight: 18,
  },
});
