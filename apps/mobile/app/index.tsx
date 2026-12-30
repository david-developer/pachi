import type { PublicListingQuery } from "@pachi/contracts";
import { useEffect, useId, useState } from "react";
import { Link, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useReturnFocus } from "../src/webDocument";
import { useMarketplace } from "../src/api";
import {
  DiscoveryHeader,
  ListingGrid,
  Loading,
} from "../src/components/DiscoveryParts";
import {
  parseQueryParams,
  serializeQuery,
  changeFilter,
  remainingErrors,
  validateQuery,
  type QueryErrors,
} from "../src/data/marketplace";
import { pricePeriod, propertyLabel } from "../src/format";
import { useLocale } from "../src/locale";
import {
  ArchitecturalMark,
  Button,
  Choice,
  colors,
  Field,
  Notice,
  Screen,
  Icon,
  typography,
} from "../src/ui";
import { purposes, type Purpose } from "../src/components/home/HomeControls";
import { PhoneHome, type HomeProps } from "../src/components/home/PhoneHome";
import {
  purposePanelProps,
  usePurposeTabs,
} from "../src/components/home/usePurposeTabs";
import { useDiscovery } from "../src/useDiscovery";

export default function Home() {
  const input = parseQueryParams(useLocalSearchParams());
  const { query, errors } = validateQuery(input);
  // Validate before either layout can request a broader feed.
  if (
    Object.keys(errors).length ||
    Object.keys(input).some((key) => key !== "purpose")
  ) {
    return <Redirect href={{ pathname: "/listings", params: input }} />;
  }
  return <Discovery purpose={query.purpose ?? ""} />;
}

function Discovery({ purpose }: { purpose: Purpose }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [criteria, setCriteria] = useState<PublicListingQuery>({});
  const [open, setOpen] = useState(false);
  const listings = useDiscovery({ ...(purpose && { purpose }), limit: "6" });
  const setPurpose = (next: Purpose) => {
    if (next !== purpose) router.setParams({ purpose: next || undefined });
  };
  // Commit Home's purpose to history before pushing Results. Batching both
  // router actions leaves the old purpose in the browser's Back entry.
  const [applied, setApplied] = useState<PublicListingQuery>();
  useReturnFocus(width >= 768 && !open);
  useEffect(() => {
    if (!applied || (applied.purpose ?? "") !== purpose) return;
    const frame = requestAnimationFrame(() => {
      setApplied(undefined);
      const search = serializeQuery(applied).toString();
      router.push(search ? `/listings?${search}` : "/listings");
    });
    return () => cancelAnimationFrame(frame);
  }, [applied, purpose, router]);
  const shared = { purpose, setPurpose, criteria, setCriteria, listings };
  // Keep the modal and its unsubmitted draft mounted through rotation.
  return width < 768 || open ? (
    <PhoneHome
      {...shared}
      open={open}
      setOpen={setOpen}
      onApply={(query) => {
        const { purpose: next, ...criteria } = query;
        setCriteria(criteria);
        setPurpose(next ?? "");
        setOpen(false);
        setApplied(query);
      }}
    />
  ) : (
    <WideHome {...shared} />
  );
}

function WideHome({
  purpose,
  setPurpose,
  criteria,
  setCriteria,
  listings,
}: HomeProps) {
  const router = useRouter();
  const { client, configured } = useMarketplace();
  const { t, locale, money } = useLocale();
  const { width } = useWindowDimensions();
  const panelId = useId();
  const tabProps = usePurposeTabs(panelId, purposes, purpose, setPurpose);
  const {
    city = "",
    property_type: property = "",
    max_price: budget = "",
  } = criteria;
  const [errors, setErrors] = useState<QueryErrors>({});
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const heroListing = listings.items.find((listing) => listing.media.length);
  // Keep the cover on the card. Show another view of that same home when possible.
  const lastPhoto = heroListing?.media.at(-1);
  const hero = heroListing
    ? client.mediaUrl(
        heroListing.id,
        lastPhoto?.is_cover ? heroListing.media[0] : lastPhoto,
        1280,
      )
    : null;
  const change = (key: keyof PublicListingQuery, value: string) => {
    const next = changeFilter(criteria, key, value);
    setCriteria(next);
    setErrors((current) => remainingErrors(current, next, key));
  };
  const search = () => {
    const result = validateQuery({
      ...criteria,
      ...(purpose && { purpose }),
    });
    setErrors(result.errors);
    if (!Object.keys(result.errors).length) {
      const search = serializeQuery(result.query).toString();
      router.push(search ? `/listings?${search}` : "/listings");
    }
  };
  // Link forwards its child style through a slot, which expects one object.
  const photoStyle = StyleSheet.flatten([styles.hero, styles.side]);
  const photo =
    hero && failedPhoto !== hero && heroListing ? (
      <Link
        asChild
        push
        href={{
          pathname: "/listings/[id]",
          params: { id: heroListing.id, returnTo: "/" },
        }}
      >
        <Pressable
          testID="featured-listing"
          accessibilityRole="link"
          accessibilityLabel={`${heroListing.title}, ${money(heroListing.price.amount_minor)} XAF ${pricePeriod(heroListing.price, locale)}`}
          style={photoStyle}
        >
          <Image
            source={{ uri: hero }}
            onError={() => setFailedPhoto(hero)}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            accessible={false}
          />
          <View style={styles.caption}>
            <View style={styles.captionCopy}>
              <Text style={styles.captionTitle} numberOfLines={2}>
                {heroListing.title}
              </Text>
              <Text style={styles.captionPrice}>
                {money(heroListing.price.amount_minor)} XAF{" "}
                {pricePeriod(heroListing.price, locale)}
              </Text>
            </View>
            <View style={styles.arrow}>
              <Icon name="back" color={colors.ivory} />
            </View>
          </View>
        </Pressable>
      </Link>
    ) : (
      <View style={[styles.hero, styles.side, styles.placeholder]}>
        <ArchitecturalMark size={168} reversed />
      </View>
    );
  return (
    <Screen
      contentStyle={styles.page}
      onRefresh={listings.retry}
      refreshing={false}
    >
      <DiscoveryHeader />
      <View style={[styles.discovery, styles.split]}>
        <View style={[styles.search, styles.searchSide]}>
          <View style={styles.market}>
            <View style={styles.accent} />
            <Text style={styles.regions}>
              {t("country")} · {t("regions")}
            </Text>
          </View>
          <Text
            accessibilityRole="header"
            style={[styles.heroTitle, width >= 1000 && styles.largeTitle]}
          >
            {t("homeTitle")}
          </Text>
          <View
            accessibilityRole="tablist"
            accessibilityLabel={t("purpose")}
            style={styles.tabs}
          >
            {purposes.map(([value, label], index) => {
              const selected = purpose === value;
              return (
                <Pressable
                  key={value}
                  accessibilityLabel={t(label)}
                  {...tabProps(index)}
                  style={[styles.tab, selected && styles.activeTab]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      selected && { color: colors.ivory },
                    ]}
                  >
                    {t(label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.fields} {...purposePanelProps(panelId, purpose)}>
            <Field
              label={t("city")}
              testID="city-input"
              value={city}
              onChangeText={(city) => change("city", city)}
              placeholder={t("cityPlaceholder")}
              error={errors.city ? t(errors.city) : undefined}
            />
            <View style={styles.searchRow}>
              <View style={styles.half}>
                <Choice
                  label={t("propertyType")}
                  value={property}
                  options={[
                    { value: "", label: t("anyType") },
                    ...["HOUSE", "APARTMENT", "ROOM", "LAND", "COMMERCIAL"].map(
                      (value) => ({
                        value,
                        label: propertyLabel(value, locale),
                      }),
                    ),
                  ]}
                  onChange={(value) => change("property_type", value)}
                />
              </View>
              <View style={styles.half}>
                <Field
                  label={t("budget")}
                  value={budget}
                  onChangeText={(value) => change("max_price", value)}
                  numeric
                  placeholder={t("anyBudget")}
                  error={errors.max_price ? t(errors.max_price) : undefined}
                />
              </View>
            </View>
            {criteria.property_type === "LAND" && (
              <Field
                decimal
                label={t("minSize")}
                value={criteria.min_size_sqm ?? ""}
                onChangeText={(value) => change("min_size_sqm", value)}
                error={errors.min_size_sqm ? t(errors.min_size_sqm) : undefined}
              />
            )}
            <Button label={t("homeSearch")} onPress={search} />
            <Text style={styles.searchHint}>{t("cityHint")}</Text>
          </View>
        </View>
        {photo}
      </View>
      <View style={styles.latestHeading}>
        <Text accessibilityRole="header" style={styles.latest}>
          {t("latest")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("seeAll")} · ${t("allHomes")}`}
          style={styles.explore}
          onPress={() => router.push("/listings")}
        >
          <Text style={styles.allHomes}>{t("seeAll")}</Text>
          <View style={styles.arrow}>
            <Icon name="back" size={17} />
          </View>
        </Pressable>
      </View>
      {!configured ? (
        <Notice
          title={t("configurationError")}
          message={t("configurationMessage")}
        />
      ) : listings.loading ? (
        <Loading />
      ) : listings.error ? (
        <Notice
          title={t("homeError")}
          message={t("errorMessage")}
          action={t("retry")}
          onAction={listings.retry}
          kind="error"
        />
      ) : listings.items.length ? (
        <ListingGrid items={listings.items} />
      ) : (
        <Notice title={t("homeEmpty")} message={t("homeEmptyMessage")} />
      )}
      <View style={styles.footer}>
        <ArchitecturalMark size={28} />
        <Text style={styles.footerText}>Pachi · {t("regions")}</Text>
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  page: { gap: 16 },
  discovery: { gap: 20 },
  split: { flexDirection: "row", gap: 32 },
  search: { gap: 12 },
  fields: { gap: 12 },
  searchSide: {
    width: "45%",
    maxWidth: 440,
    justifyContent: "center",
    paddingVertical: 4,
  },
  market: { flexDirection: "row", alignItems: "center", gap: 10 },
  accent: { width: 28, height: 3, backgroundColor: colors.copper },
  regions: {
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.forest,
    flexShrink: 1,
  },
  heroTitle: {
    fontFamily: typography.heading,
    fontWeight: "700",
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -1.1,
    color: colors.forest,
  },
  largeTitle: { fontSize: 44, lineHeight: 50, letterSpacing: -1.6 },
  hero: {
    minHeight: 196,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: colors.forest,
    justifyContent: "flex-end",
    padding: 12,
  },
  side: { flex: 1, padding: 20 },
  placeholder: { justifyContent: "center", alignItems: "center" },
  caption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(14,59,46,0.92)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  captionCopy: { flexShrink: 1, gap: 2 },
  captionTitle: {
    fontFamily: typography.body,
    fontWeight: "600",
    fontSize: 14,
    lineHeight: 20,
    color: colors.ivory,
  },
  captionPrice: {
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ivory,
  },
  arrow: { transform: [{ rotate: "180deg" }] },
  tabs: {
    flexDirection: "row",
    padding: 3,
    gap: 4,
    backgroundColor: colors.sage,
    borderRadius: 16,
  },
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderRadius: 11,
  },
  activeTab: { backgroundColor: colors.forest },
  tabText: {
    textAlign: "center",
    fontFamily: typography.body,
    color: colors.forest,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "700",
  },
  searchRow: { flexDirection: "row", gap: 12 },
  half: { flex: 1, minWidth: 0 },
  searchHint: {
    fontFamily: typography.body,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
    color: colors.muted,
  },
  latestHeading: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: 8,
  },
  latest: {
    fontFamily: typography.heading,
    fontSize: 23,
    lineHeight: 30,
    fontWeight: "700",
    letterSpacing: -0.7,
    color: colors.forest,
  },
  explore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
  },
  allHomes: {
    fontFamily: typography.body,
    fontSize: 14,
    fontWeight: "700",
    color: colors.forest,
  },
  footer: {
    borderTopWidth: 1,
    borderColor: colors.sage,
    paddingTop: 26,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  footerText: {
    fontFamily: typography.body,
    fontSize: 12,
    color: colors.muted,
  },
});
