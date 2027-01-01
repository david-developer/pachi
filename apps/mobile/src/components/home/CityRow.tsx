import type { PublicListing } from "@pachi/contracts";
import { Heart } from "../../Saved";
import { Link } from "expo-router";
import { useState } from "react";
import {
  Image,
  Platform,
  useWindowDimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useMarketplace } from "../../api";
import {
  locationLabel,
  pricePeriod,
  propertyFacts,
  propertyLabel,
  purposeLabel,
} from "../../format";
import { useLocale } from "../../locale";
import { colors, typography } from "../../ui";
import { HomeIcon, surface, type Purpose } from "./HomeControls";

const compactPhotoRatio = 168 / 127;

function HomeCard({
  listing,
  width,
  single,
  mixed,
}: {
  listing: PublicListing;
  width: number;
  single: boolean;
  mixed: boolean;
}) {
  const { client } = useMarketplace();
  const { t, locale, money } = useLocale();
  const [failed, setFailed] = useState<string>();
  const { id, property, price, location, media, purpose } = listing;
  const cover = media.find((item) => item.is_cover) ?? media[0];
  const uri = client.mediaUrl(id, cover);
  const type = propertyLabel(property.property_type, locale);
  const shortType =
    locale === "en" && property.property_type === "APARTMENT" ? "Flat" : type;
  const amount =
    money(price.amount_minor) + " XAF " + pricePeriod(price, locale);
  const caption = [
    shortType,
    t("inArea"),
    location.neighborhood || location.city,
  ].join(" ");
  const { beds, baths, area } = propertyFacts(property, locale, t);
  const specs = [beds, baths, area].filter((value) => value !== null);
  const showFacts =
    property.property_type === "APARTMENT" ||
    property.property_type === "HOUSE" ||
    property.property_type === "LAND";
  const facts = [
    listing.title,
    amount,
    type,
    locationLabel(listing),
    purposeLabel(purpose, locale),
    ...specs,
  ]
    .filter(Boolean)
    .join(", ");
  const missing = t(uri === failed ? "imageError" : "noPhoto");
  const badge =
    uri &&
    uri !== failed &&
    mixed &&
    (purpose === "SHORT_LET" || purpose === "SALE");

  return (
    <View style={{ width }}>
      <Link
        asChild
        push
        href={{ pathname: "/listings/[id]", params: { id, returnTo: "/" } }}
      >
        <Pressable
          accessibilityRole="link"
          onFocus={({ currentTarget }) => {
            // A visible sliver is enough for browsers to skip automatic focus scrolling.
            if (
              Platform.OS === "web" &&
              "matches" in currentTarget &&
              typeof currentTarget.matches === "function" &&
              currentTarget.matches(":focus-visible") &&
              "scrollIntoView" in currentTarget &&
              typeof currentTarget.scrollIntoView === "function"
            ) {
              currentTarget.scrollIntoView({
                inline: "center",
                block: "nearest",
              });
            }
          }}
          testID={"listing-card-" + id}
          accessibilityLabel={[
            facts,
            caption,
            (!uri || uri === failed) && missing,
          ]
            .filter(Boolean)
            .join(", ")}
          style={{ width, borderRadius: 10 }}
        >
          <View
            style={[
              styles.cover,
              {
                minHeight: Math.round(
                  width / (single ? 1.94 : compactPhotoRatio),
                ),
              },
            ]}
          >
            {uri && uri !== failed ? (
              <Image
                key={uri}
                source={{ uri }}
                accessible={false}
                resizeMode="cover"
                style={StyleSheet.absoluteFill}
                onError={() => setFailed(uri)}
              />
            ) : (
              <View style={styles.placeholder}>
                <HomeIcon name="photo" size={30} color={surface.secondary} />
                <Text style={styles.missing}>{missing}</Text>
              </View>
            )}
            {badge && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {purpose === "SHORT_LET"
                    ? t("shortLet")
                    : purposeLabel(purpose, locale)}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.title}>{caption}</Text>
          <Text style={styles.price}>
            {amount.replace(/ (\S+)$/, "\u00a0$1")}
          </Text>
          {showFacts && specs.length > 0 && (
            <View style={styles.specs}>
              {specs.map((label) => (
                <Text key={label} style={styles.spec}>
                  {label}
                </Text>
              ))}
            </View>
          )}
        </Pressable>
      </Link>
      <Heart overlay id={id} title={listing.title} />
    </View>
  );
}

const cardGap = 11;
const headings = {
  "": "cityProperties",
  RENT: "cityRent",
  SALE: "cityBuy",
  SHORT_LET: "cityShortLet",
} as const;
export function CityRow({
  city,
  items,
  purpose,
  width,
  gutter,
  onOpen,
}: {
  city: string;
  items: PublicListing[];
  purpose: Purpose;
  width: number;
  gutter: number;
  onOpen: () => void;
}) {
  const { t } = useLocale();
  const label = t(headings[purpose]) + " " + city;
  const { fontScale } = useWindowDimensions();
  const single = items.length === 1 || width / fontScale < 290;
  const available = width - 2 * gutter;
  const showActionLabel = available / fontScale >= 280;
  // Reserve a glimpse of the next property only when there is one.
  const peek = items.length > 2 ? (width < 360 ? 1 : 4) : 0;
  const cardWidth = single ? available : (available - cardGap - peek) / 2;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("seeAll") + " · " + label}
        onPress={onOpen}
        style={[styles.heading, { paddingHorizontal: gutter }]}
      >
        <Text accessibilityRole="header" style={styles.city}>
          {label}
        </Text>
        <View style={showActionLabel ? styles.action : styles.round}>
          {showActionLabel && <Text style={styles.seeAll}>{t("seeAll")}</Text>}
          <HomeIcon name="next" />
        </View>
      </Pressable>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        testID={"city-row-" + city}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}
      >
        {items.map((listing) => (
          <HomeCard
            key={listing.id}
            listing={listing}
            width={cardWidth}
            single={single}
            mixed={!purpose}
          />
        ))}
      </ScrollView>
    </View>
  );
}

export function PlotRow({
  listing,
  onPress,
}: {
  listing: PublicListing;
  onPress: () => void;
}) {
  const { client } = useMarketplace();
  const { t, locale } = useLocale();
  const [failed, setFailed] = useState<string>();
  const uri = client.mediaUrl(
    listing.id,
    listing.media.find((item) => item.is_cover) ?? listing.media[0],
  );
  const { area } = propertyFacts(listing.property, locale, t);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.plot}>
      <View style={styles.thumb}>
        {uri && uri !== failed ? (
          <Image
            accessible={false}
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            onError={() => setFailed(uri)}
          />
        ) : (
          <HomeIcon name="photo" />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{t("plots")}</Text>
        <Text style={styles.spec}>
          {[locationLabel(listing), area].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <HomeIcon name="next" />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  plot: {
    marginHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  thumb: {
    width: 60,
    height: 54,
    borderRadius: 8,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: surface.quiet,
  },
  heading: {
    minHeight: 45,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  city: {
    fontFamily: typography.heading,
    fontSize: 17,
    fontWeight: "600",
    lineHeight: 24,
    letterSpacing: -0.4,
    color: surface.ink,
    flexShrink: 1,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 4 },
  seeAll: {
    fontFamily: typography.body,
    fontSize: 13,
    fontWeight: "600",
    color: surface.ink,
  },
  round: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: surface.quiet,
  },
  row: { gap: cardGap, paddingVertical: 4, alignItems: "stretch" },
  cover: {
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: surface.quiet,
  },
  placeholder: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 12,
  },
  missing: {
    fontFamily: typography.body,
    fontSize: 12,
    textAlign: "center",
    color: surface.secondary,
  },
  badge: {
    position: "absolute",
    bottom: 8,
    left: 10,
    maxWidth: "88%",
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingVertical: 4,
    paddingHorizontal: 9,
  },
  badgeText: {
    color: surface.ink,
    fontFamily: typography.body,
    fontWeight: "700",
    fontSize: 11,
  },
  title: {
    color: surface.ink,
    fontFamily: typography.body,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: -0.25,
    fontWeight: "600",
    paddingTop: 7,
    paddingHorizontal: 1,
  },
  specs: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 7,
    paddingHorizontal: 1,
    paddingTop: 2,
  },
  spec: {
    maxWidth: "100%",
    color: surface.secondary,
    fontFamily: typography.body,
    fontSize: 12,
    lineHeight: 15,
  },
  price: {
    color: surface.ink,
    fontFamily: typography.body,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 17,
    letterSpacing: -0.15,
    paddingTop: 2,
    paddingHorizontal: 1,
  },
});
