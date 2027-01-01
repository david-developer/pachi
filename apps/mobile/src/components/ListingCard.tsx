import type { PublicListing } from "@pachi/contracts";
import { savedReturn } from "../navigation";
import { Heart } from "../Saved";
import { Link } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { useMarketplace } from "../api";
import { useLocale } from "../locale";
import {
  locationLabel,
  pricePeriod,
  propertyFacts,
  propertyLabel,
  purposeLabel,
} from "../format";
import { ArchitecturalMark, colors, Icon, surface, typography } from "../ui";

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
  const { beds, baths, area } = propertyFacts(listing.property, locale, t);
  const place = locationLabel(listing);
  const type = propertyLabel(listing.property.property_type, locale);
  return (
    <View>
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
            beds,
            baths,
            area,
          ]
            .filter(Boolean)
            .join(", ")}
          testID={`listing-card-${listing.id}`}
          style={styles.card}
        >
          <View
            style={[
              styles.photo,
              uri && !failed ? styles.cover : styles.missing,
            ]}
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
            <Text accessibilityRole="header" style={styles.title}>
              {listing.title}
            </Text>
            <View style={styles.priceRow}>
              <Text style={styles.price}>
                {money(listing.price.amount_minor)}
              </Text>
              <Text style={styles.currency}>XAF</Text>
              <Text style={styles.period}>
                {pricePeriod(listing.price, locale)}
              </Text>
            </View>
            <View style={styles.location}>
              {!!place && <Icon name="pin" size={14} />}
              <Text style={styles.locationText}>
                {[place, type].filter(Boolean).join(" · ")}
              </Text>
            </View>
            {(beds !== null || baths !== null || area !== null) && (
              <View style={styles.specs}>
                {beds !== null && (
                  <View style={styles.fact}>
                    <Icon name="bed" size={16} />
                    <Text style={styles.spec}>{beds}</Text>
                  </View>
                )}
                {baths !== null && (
                  <View style={styles.fact}>
                    <Icon name="bath" size={16} />
                    <Text style={styles.spec}>{baths}</Text>
                  </View>
                )}
                {area !== null && (
                  <View style={styles.fact}>
                    <Icon name="area" size={16} />
                    <Text style={styles.spec}>{area}</Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </Pressable>
      </Link>
      {returnTo !== savedReturn && (
        <Heart overlay id={listing.id} title={listing.title} />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { gap: 10, borderRadius: 18 },
  photo: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: surface.quiet,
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
  photoText: {
    fontFamily: typography.body,
    fontSize: 13,
    color: surface.secondary,
  },
  purpose: {
    position: "absolute",
    top: 13,
    left: 13,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  purposeText: {
    fontFamily: typography.body,
    fontWeight: "700",
    fontSize: 12,
    color: surface.ink,
  },
  content: { gap: 4, paddingHorizontal: 2 },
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
    fontSize: 18,
    lineHeight: 25,
    color: surface.ink,
    letterSpacing: -0.4,
    maxWidth: "100%",
  },
  currency: {
    fontFamily: typography.body,
    fontWeight: "700",
    fontSize: 13,
    color: surface.ink,
  },
  period: {
    fontFamily: typography.body,
    fontSize: 13,
    color: surface.secondary,
  },
  title: {
    fontFamily: typography.heading,
    fontWeight: "600",
    fontSize: 16,
    lineHeight: 22,
    color: surface.ink,
  },
  location: { flexDirection: "row", gap: 5, alignItems: "center" },
  locationText: {
    flex: 1,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: surface.secondary,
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
    color: surface.secondary,
  },
});
