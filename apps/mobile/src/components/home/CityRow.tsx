import type { PublicListing } from "@pachi/contracts";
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
  areaLabel,
  locationLabel,
  pricePeriod,
  propertyLabel,
  purposeLabel,
} from "../../format";
import { useLocale } from "../../locale";
import { colors, typography } from "../../ui";
import { HomeIcon, surface, type Purpose } from "./HomeControls";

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
  const area = areaLabel(property.size_sqm, locale);
  const facts = [
    listing.title,
    amount,
    type,
    locationLabel(listing),
    purposeLabel(purpose, locale),
    property.bedrooms !== null &&
      property.bedrooms + " " + t(property.bedrooms === 1 ? "bed" : "beds"),
    property.bathrooms !== null &&
      property.bathrooms + " " + t(property.bathrooms === 1 ? "bath" : "baths"),
    area,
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
        style={{ width, borderRadius: 18 }}
      >
        <View
          style={[styles.cover, { minHeight: width / (single ? 1.94 : 1.055) }]}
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
        <Text
          style={[
            styles.title,
            width < 150 && { fontSize: 13 },
            single && { fontSize: 15 },
          ]}
        >
          {caption}
          {property.property_type === "LAND" && area ? `\n${area}` : null}
        </Text>
        <Text
          style={[
            styles.price,
            width < 150 && {
              fontSize: 12,
              paddingHorizontal: 1,
              letterSpacing: -0.18,
            },
            single && { fontSize: 14 },
          ]}
        >
          {amount.replace(/ (\S+)$/, "\u00a0$1")}
        </Text>
      </Pressable>
    </Link>
  );
}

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
  const cardWidth = single
    ? available
    : (available - (items.length > 2 ? (width < 360 ? 12 : 15) : 11)) / 2;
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
        <View style={styles.round}>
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

const styles = StyleSheet.create({
  heading: {
    minHeight: 45,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  city: {
    fontFamily: typography.heading,
    fontSize: 18.5,
    fontWeight: "800",
    lineHeight: 24,
    letterSpacing: -0.55,
    color: surface.ink,
    flexShrink: 1,
  },
  round: {
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: surface.quiet,
  },
  row: { gap: 11, paddingVertical: 4, alignItems: "stretch" },
  cover: {
    borderRadius: 18,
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
    top: 11,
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
    paddingTop: 8,
    paddingHorizontal: 2,
    flexGrow: 1,
  },
  price: {
    color: surface.secondary,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.12,
    paddingTop: 2,
    paddingHorizontal: 2,
    fontVariant: ["tabular-nums"],
  },
});
