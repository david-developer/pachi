import type { PublicListing } from "@pachi/contracts";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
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
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useMarketplace } from "../../api";
import {
  parseQueryParams,
  serializeQuery,
  validateQuery,
  type Query,
} from "../../data/marketplace";
import { useLocale } from "../../locale";
import { Brand, colors, Icon, Notice, typography } from "../../ui";
import { useDiscovery } from "../../useDiscovery";
import { Loading } from "../DiscoveryParts";
import { CityRow } from "./CityRow";
import { HomeIcon, PurposeRow, surface, type Purpose } from "./HomeControls";
import { SearchSheet } from "./SearchSheet";
import { purposePanelProps } from "./usePurposeTabs";

export function PhoneHome() {
  const params = useLocalSearchParams();
  const input = parseQueryParams(params);
  const { query, errors } = validateQuery(input);
  // A filtered deep link belongs to Results. Never broaden it to a partial feed.
  if (
    Object.keys(errors).length ||
    Object.keys(input).some((key) => key !== "purpose")
  ) {
    return <Redirect href={{ pathname: "/listings", params: input }} />;
  }
  return <Feed key={query.purpose ?? ""} initial={query.purpose ?? ""} />;
}

function Feed({ initial }: { initial: Purpose }) {
  const { t, setLocale, locale } = useLocale();
  const { configured, isTestPreview } = useMarketplace();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const available = width - insets.left - insets.right;
  const gutter = available < 360 ? 16 : 20;
  const panelId = useId();
  const [purpose, setPurpose] = useState(initial);
  const [lastSearch, setLastSearch] = useState<Query>({});
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null);
  const scroll = useRef<ScrollView>(null);
  const selected = purpose ? { purpose } : {};
  const listings = useDiscovery({ ...selected, limit: "6" });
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
  function openSearch() {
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
  const actions = {
    browse: () => scroll.current?.scrollTo({ y: 0, animated: false }),
    allListings: () => results({}),
    language: () => setLocale(locale === "en" ? "fr" : "en"),
  };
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
            tintColor={colors.forest}
          />
        }
      >
        <View style={styles.mast}>
          <Svg
            width="100%"
            height="100%"
            style={StyleSheet.absoluteFill}
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Defs>
              <LinearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#ECECE9" />
                <Stop offset="42%" stopColor="#F7F7F6" />
                <Stop offset="97%" stopColor={colors.white} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#sky)" />
          </Svg>
          <View
            style={[
              styles.brand,
              {
                paddingHorizontal: gutter,
                minHeight: available < 360 ? 44 : 49,
              },
            ]}
          >
            <Brand width={73} />
            {isTestPreview && (
              <Text style={styles.test}>{t("sampleListings")}</Text>
            )}
          </View>
          <Pressable
            ref={trigger}
            accessibilityRole="button"
            accessibilityLabel={t("homeSearch")}
            aria-haspopup="dialog"
            onPress={openSearch}
            style={styles.find}
          >
            <Icon name="search" size={19} color={surface.ink} />
            <Text style={styles.findText}>{t("homeSearch")}</Text>
          </Pressable>
          <PurposeRow
            purpose={purpose}
            onSelect={setPurpose}
            panelId={panelId}
          />
        </View>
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
        {isTestPreview && (
          <Text style={styles.note}>{t("testDescription")}</Text>
        )}
      </ScrollView>
      <View style={styles.navigation} testID="home-navigation">
        {(["browse", "allListings", "language"] as const).map((name) => {
          const active = name === "browse";
          const color = active ? colors.forest : surface.secondary;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={t(
                name === "language" ? "languageLabel" : name,
              )}
              {...(active && {
                accessibilityState: { selected: true },
                "aria-current": "page" as const,
              })}
              onPress={actions[name]}
              style={styles.destination}
            >
              <HomeIcon name={name} color={color} size={23} />
              <Text
                style={[
                  styles.navLabel,
                  { color },
                  active && { fontWeight: "700" },
                ]}
              >
                {t(name)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {open && (
        <SearchSheet
          initial={{ ...lastSearch, ...selected }}
          cities={[...groups.keys()]}
          onClose={close}
          onApply={(query) => {
            const { purpose: next, ...criteria } = query;
            setLastSearch(criteria);
            setPurpose(next ?? "");
            setOpen(false);
            results(query);
          }}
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
  test: {
    fontFamily: typography.body,
    fontSize: 11,
    fontWeight: "600",
    color: surface.secondary,
    flexShrink: 1,
  },
  find: {
    marginHorizontal: 17,
    marginTop: 2,
    marginBottom: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 54,
    paddingHorizontal: 17,
    paddingVertical: 10,
    gap: 9,
    backgroundColor: colors.white,
    borderRadius: 40,
    borderColor: "rgba(23,27,23,0.06)",
    borderWidth: 1,
    boxShadow: "0 5px 18px rgba(47,48,43,0.08), 0 1px 3px rgba(47,48,43,0.04)",
  },
  findText: {
    fontSize: 15,
    fontFamily: typography.body,
    fontWeight: "600",
    letterSpacing: -0.2,
    color: surface.ink,
    flexShrink: 1,
  },
  feed: { gap: 12 },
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
  navigation: {
    flexDirection: "row",
    alignItems: "stretch",
    paddingHorizontal: 10,
    paddingTop: 5,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderColor: surface.divider,
  },
  destination: {
    flex: 1,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 12,
  },
  navLabel: {
    fontFamily: typography.body,
    fontSize: 11.5,
    textAlign: "center",
  },
});
