import type { PublicListing } from "@pachi/contracts";
import { Link } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { useMarketplace } from "../api";
import { useLocale } from "../locale";
import {
  areaLabel,
  locationLabel,
  pricePeriod,
  propertyLabel,
  purposeLabel,
} from "../format";
import { ArchitecturalMark, colors, Icon, typography } from "../ui";

export function ListingCard({
  listing,
  returnTo,
}: {
  listing: PublicListing;
  returnTo: string;
}) {
  const { client } = useMarketplace();
  const { locale, t, money } = useLocale();
  const [failedUri, setFailedUri] = useState<string>();
  const cover =
    listing.media.find((media) => media.is_cover) ?? listing.media[0];
  const uri = client.mediaUrl(listing.id, cover);
  const failed = uri === failedUri;
  const area = areaLabel(listing.property.size_sqm, locale);
  const place = locationLabel(listing);
  const type = propertyLabel(listing.property.property_type, locale);
  return (
    <Link
      asChild
      push
      href={{
        pathname: "/listings/[id]",
        params: { id: listing.id, returnTo },
      }}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[
          listing.title,
          `${money(listing.price.amount_minor)} XAF ${pricePeriod(listing.price, locale)}`,
          type,
          place,
          listing.property.property_type === "LAND" && area,
        ]
          .filter(Boolean)
          .join(", ")}
        testID={`listing-card-${listing.id}`}
        style={styles.card}
      >
        <View
          style={[styles.photo, uri && !failed ? styles.cover : styles.missing]}
        >
          {uri && !failed ? (
            <Image
              key={uri}
              source={{ uri }}
              accessibilityLabel={listing.title}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              onError={() => setFailedUri(uri)}
            />
          ) : (
            <View style={styles.placeholder}>
              <ArchitecturalMark size={46} />
              <Text style={styles.photoText}>
                {t(failed ? "imageError" : "noPhoto")}
              </Text>
            </View>
          )}
          <View style={styles.purpose}>
            <Text style={styles.purposeText}>
              {purposeLabel(listing.purpose, locale)}
            </Text>
          </View>
        </View>
        <View style={styles.content}>
          <View style={styles.priceRow}>
            <Text style={styles.price}>
              {money(listing.price.amount_minor)}
            </Text>
            <Text style={styles.currency}>XAF</Text>
            <Text style={styles.period}>
              {pricePeriod(listing.price, locale)}
            </Text>
          </View>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={styles.title}
          >
            {listing.title}
          </Text>
          <View style={styles.location}>
            {!!place && <Icon name="pin" size={14} />}
            <Text numberOfLines={2} style={styles.locationText}>
              {[place, type].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <View style={styles.specs}>
            {listing.property.bedrooms !== null && (
              <View style={styles.fact}>
                <Icon name="bed" size={16} />
                <Text style={styles.spec}>
                  {listing.property.bedrooms}{" "}
                  {t(listing.property.bedrooms === 1 ? "bed" : "beds")}
                </Text>
              </View>
            )}
            {listing.property.bathrooms !== null && (
              <View style={styles.fact}>
                <Icon name="bath" size={16} />
                <Text style={styles.spec}>
                  {listing.property.bathrooms}{" "}
                  {t(listing.property.bathrooms === 1 ? "bath" : "baths")}
                </Text>
              </View>
            )}
            {area !== null && (
              <View style={styles.fact}>
                <Icon name="area" size={16} />
                <Text style={styles.spec}>{area}</Text>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
const styles = StyleSheet.create({
  card: { gap: 10, borderRadius: 18 },
  photo: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: colors.sage,
  },
  cover: { aspectRatio: 3 / 2 },
  missing: {
    minHeight: 172,
    paddingTop: 56,
    paddingBottom: 24,
  },
  placeholder: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  photoText: { fontFamily: typography.body, fontSize: 13, color: colors.muted },
  purpose: {
    position: "absolute",
    top: 13,
    left: 13,
    backgroundColor: colors.ivory,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  purposeText: {
    fontFamily: typography.body,
    fontWeight: "700",
    fontSize: 12,
    color: colors.forest,
  },
  content: { gap: 5, paddingHorizontal: 2 },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    columnGap: 6,
    rowGap: 2,
    flexWrap: "wrap",
  },
  price: {
    fontFamily: typography.heading,
    fontWeight: "700",
    fontSize: 22,
    lineHeight: 30,
    color: colors.forest,
    letterSpacing: -0.4,
    maxWidth: "100%",
  },
  currency: {
    fontFamily: typography.body,
    fontWeight: "700",
    fontSize: 14,
    color: colors.forest,
  },
  period: { fontFamily: typography.body, fontSize: 13, color: colors.muted },
  title: {
    fontFamily: typography.heading,
    fontWeight: "600",
    fontSize: 16,
    lineHeight: 23,
    color: colors.forest,
  },
  location: { flexDirection: "row", gap: 5, alignItems: "center" },
  locationText: {
    flex: 1,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  specs: {
    paddingTop: 3,
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
    alignItems: "center",
  },
  fact: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  spec: {
    flexShrink: 1,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
});
