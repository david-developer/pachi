import {
  Line,
  Metrics,
  Locality,
  Control,
  Reviews,
  s as design,
} from "../../src/components/DetailParts";
import { Heart, SavedNotice } from "../../src/Saved";
import type {
  PublicListing,
  ReviewPublishedListResponse,
} from "@pachi/contracts";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useMarketplace } from "../../src/api";
import { Gallery } from "../../src/components/Gallery";
import { DiscoveryHeader } from "../../src/components/DiscoveryParts";
import { ListingShare } from "../../src/components/ListingShare";
import {
  InquiryDock,
  ListingInquiryCard,
} from "../../src/components/ListingInquiryCard";
import { webListingUrl } from "../../src/contact-handoff";
import { MarketplaceError } from "../../src/data/marketplace";
import { detailCopy } from "../../src/detail-copy";
import { offeringFacts, type DetailFact } from "../../src/detail-presentation";
import { locationLabel, propertyLabel, purposeLabel } from "../../src/format";
import { useLocale } from "../../src/locale";
import { inquiryCardCopy } from "../../src/inquiry-card-copy";
import { safeReturnTo } from "../../src/navigation";
import { Button, Notice, Screen, colors, surface } from "../../src/ui";

type LoadState = "loading" | "ready" | "missing" | "error";
function Facts({ facts }: { facts: DetailFact[] }) {
  return (
    <View style={styles.facts}>
      {facts
        .filter((fact) => fact.value !== null)
        .map((fact) => (
          <View key={fact.label} style={styles.fact}>
            <Text style={styles.factLabel}>{fact.label}</Text>
            <Text style={styles.factValue}>{fact.value}</Text>
          </View>
        ))}
    </View>
  );
}

function PriceCard({
  listing,
  ...props
}: React.ComponentProps<typeof ListingInquiryCard>) {
  return (
    <ListingInquiryCard
      listing={listing}
      {...props}
      provider={
        listing.provider
          ? {
              displayName: listing.provider.display_name,
              identityVerified: listing.provider.identity_verified,
              authorityDeclared: listing.provider.authority_declared,
              lastConfirmedAt: listing.last_confirmed_at ?? null,
            }
          : null
      }
    />
  );
}

export default function ListingDetail() {
  const params = useLocalSearchParams<{
    id: string | string[];
    returnTo?: string | string[];
  }>();
  const id = typeof params.id === "string" ? params.id : "";
  const router = useRouter();
  const { client, webOrigin, isTestPreview } = useMarketplace();
  const { locale, money, t } = useLocale();
  const copy = detailCopy(locale);
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [listing, setListing] = useState<PublicListing | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [retry, setRetry] = useState(0);
  const [reviews, setReviews] = useState<ReviewPublishedListResponse | null>(
    null,
  );
  const [reviewState, setReviewState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [reviewRetry, setReviewRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setListing(null);
    setState("loading");
    void client
      .detail(id, controller.signal)
      .then((value) => {
        if (!active) return;
        setListing(value);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setState(
          error instanceof MarketplaceError && error.code === "missing"
            ? "missing"
            : "error",
        );
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, id, retry]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setReviews(null);
    setReviewState("loading");
    if (listing)
      void client
        .reputation(listing.id, controller.signal)
        .then((value) => {
          if (!active) return;
          setReviews(value);
          setReviewState("ready");
        })
        .catch(() => {
          if (active && !controller.signal.aborted) setReviewState("error");
        });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, listing, reviewRetry]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(safeReturnTo(params.returnTo));
  };
  const isLand = listing?.property.property_type === "LAND";
  const terms = listing ? offeringFacts(listing, locale, money) : [];

  const phone = width < 768;
  const immersive = phone && state === "ready" && listing?.id === id;
  const [failedId, setFailedId] = useState<string | null>(null);
  const failed = failedId === id;
  const url =
    state === "ready" && listing?.id === id
      ? webListingUrl(webOrigin, id)
      : null;
  const openContact = url
    ? (intent: "viewing" | "message") => () => {
        setFailedId(null);
        void Linking.openURL(url + "#" + intent).catch(() => setFailedId(id));
      }
    : undefined;
  const inquiry = inquiryCardCopy(locale);
  const contact = {
    onViewing: openContact?.("viewing"),
    onMessage: openContact?.("message"),
    contactNote: url ? inquiry.webHandoff : inquiry.contactUnavailable,
  };

  const metrics = listing && <Metrics listing={listing} />;
  const [policy, setPolicy] = useState(false);
  const fr = locale === "fr";
  const reviewSection = (
    <View
      testID="review-section"
      style={[design.section, { marginTop: 22, paddingRight: 6 }]}
    >
      <Text accessibilityRole="header" style={styles.heading}>
        {fr ? "Avis sur le prestataire" : "Provider reviews"}
      </Text>
      {reviewState === "loading" && (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {copy.reputationLoading}
        </Text>
      )}
      {reviewState === "error" && (
        <View style={styles.reputationError}>
          <Text style={styles.note}>{copy.reputationUnavailable}</Text>
          <Button
            label={copy.retry}
            variant="secondary"
            onPress={() => setReviewRetry((value) => value + 1)}
          />
        </View>
      )}
      {reviews && (
        <View testID="published-reviews" style={styles.reputationCard}>
          {reviews.reputation.count === 0 && (
            <Text style={styles.reviewCount}>{copy.noReviews}</Text>
          )}
          <Text style={styles.reviewCount}>
            {reviews.reputation.count.toLocaleString(locale)}{" "}
            {reviews.reputation.count === 1
              ? copy.reputationReview
              : copy.reputationReviews}
          </Text>
          {reviews.reputation.count >= 3 &&
          reviews.reputation.average !== null ? (
            <Text
              accessibilityLabel={`${copy.reputationAverage}: ${reviews.reputation.average.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 5`}
              style={styles.rating}
            >
              {reviews.reputation.average.toLocaleString(locale, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              <Text style={styles.ratingScale}>/ 5</Text>
            </Text>
          ) : (
            <Text style={styles.note}>{copy.reputationThreshold}</Text>
          )}
          <Reviews key={id} page={reviews} id={id} />
        </View>
      )}
      <Control
        expanded={policy}
        text={fr ? "Comment fonctionnent les avis ?" : "How reviews work"}
        onPress={() => setPolicy(!policy)}
      />
      {policy && (
        <Text style={styles.note}>
          {copy.eligible} {copy.reputationNote}
        </Text>
      )}
    </View>
  );
  const sections = listing && (
    <View style={{ gap: 20, marginTop: 18, paddingRight: phone ? 6 : 0 }}>
      <View testID="commercial-terms" style={styles.section}>
        <View style={design.row}>
          <Line name="fees" />
          <Text
            accessibilityRole="header"
            style={[styles.heading, { flexShrink: 1 }]}
          >
            {listing.purpose === "RENT"
              ? copy.rentalTerms
              : listing.purpose === "SHORT_LET"
                ? copy.stayTerms
                : isLand
                  ? copy.land
                  : copy.terms}
          </Text>
        </View>
        {listing.purpose === "SALE" && listing.price.negotiable ? (
          <Text style={styles.note}>
            {fr
              ? "Confirmez le montant final avant tout engagement."
              : "Confirm the final amount before making a commitment."}
          </Text>
        ) : (
          <Facts facts={terms} />
        )}
        {isLand && listing.purpose === "SALE" && (
          <Text style={styles.note}>{copy.landNote}</Text>
        )}
        {terms.some((fact) => fact.value === null) && (
          <Text style={styles.note}>{copy.unspecified}</Text>
        )}
        {listing.purpose === "SHORT_LET" && (
          <Text style={styles.note}>{copy.stayNote}</Text>
        )}
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>
          {copy.about}
        </Text>
        <Text style={styles.description}>{listing.description}</Text>
      </View>
      <Locality listing={listing} />
    </View>
  );
  return (
    <Screen
      footer={immersive ? <InquiryDock {...contact} failed={failed} /> : null}
      contentStyle={[styles.page, immersive && { paddingTop: 0 }]}
    >
      <DiscoveryHeader
        back
        onBack={goBack}
        floating={immersive}
        action={
          state === "ready" && listing?.id === id ? (
            <>
              {phone && <ListingShare key={id} id={id} />}
              <Heart id={listing.id} title={listing.title} />
            </>
          ) : null
        }
      />
      {state === "loading" && (
        <View accessibilityLiveRegion="polite" style={styles.loading}>
          <View style={styles.loadingPhoto} />
          <ActivityIndicator color={colors.forest} size="large" />
          <Text style={styles.body}>{copy.loading}</Text>
        </View>
      )}
      {state === "missing" && (
        <Notice
          title={copy.missingTitle}
          message={copy.missingMessage}
          action={copy.browse}
          onAction={() => router.replace("/listings")}
        />
      )}
      {state === "error" && (
        <Notice
          title={copy.errorTitle}
          message={copy.errorMessage}
          action={copy.retry}
          onAction={() => setRetry((value) => value + 1)}
          kind="error"
        />
      )}
      {state === "ready" && listing?.id === id && (
        <View testID="listing-article" style={styles.article}>
          <Gallery key={listing.id} listing={listing} />
          <View style={styles.titleBlock}>
            <Text style={styles.eyebrow}>
              {propertyLabel(listing.property.property_type, locale)} ·{" "}
              {purposeLabel(listing.purpose, locale)}
            </Text>
            <Text
              accessibilityRole="header"
              style={[styles.title, wide && styles.wideTitle]}
            >
              {listing.title}
            </Text>
            <View style={[design.row, { gap: 5 }]}>
              <Line name="pin" size={16} />
              <Text style={[styles.location, { flexShrink: 1 }]}>
                {locationLabel(listing)} ·{" "}
                {listing.location.region === "Southwest"
                  ? t("southwest")
                  : listing.location.region}
              </Text>
            </View>
            <SavedNotice />
          </View>
          <View style={[styles.layout, wide && styles.wideLayout]}>
            <View style={[styles.main, wide && styles.wideMain]}>
              {wide && metrics}

              {wide ? (
                <>
                  {sections}
                  {reviewSection}
                </>
              ) : (
                <PriceCard
                  key={id}
                  listing={listing}
                  {...contact}
                  samplePreview={isTestPreview}
                  body={phone ? sections : null}
                  reviews={phone ? reviewSection : null}
                >
                  {metrics}
                </PriceCard>
              )}
              {!wide && !phone && (
                <>
                  {sections}
                  {reviewSection}
                </>
              )}
              {!phone && failed && (
                <Text accessibilityRole="alert" style={styles.note}>
                  {inquiry.contactError}
                </Text>
              )}
            </View>
            {wide && (
              <View style={styles.sidebar}>
                <PriceCard
                  key={listing.id}
                  listing={listing}
                  {...contact}
                  samplePreview={isTestPreview}
                />
                <View style={styles.browsingNote}>
                  <Text style={styles.browsingHeading}>{copy.browsing}</Text>
                  <Text style={styles.note}>{copy.browsingNote}</Text>
                </View>
              </View>
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: 12 },
  article: { gap: 12, paddingBottom: 32 },
  loading: { gap: 24, alignItems: "center", paddingBottom: 100 },
  loadingPhoto: {
    width: "100%",
    aspectRatio: 4 / 3,
    backgroundColor: surface.quiet,
    borderRadius: 24,
  },
  titleBlock: { gap: 4 },
  eyebrow: {
    fontFamily: "DMSans",
    color: surface.secondary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  title: {
    fontFamily: "Manrope",
    fontSize: 21,
    lineHeight: 30,
    fontWeight: "700",
    letterSpacing: -0.4,
    color: surface.ink,
  },
  wideTitle: { fontSize: 32, lineHeight: 40 },
  location: {
    fontFamily: "DMSans",
    fontSize: 15,
    lineHeight: 23,
    color: surface.secondary,
  },
  layout: { gap: 28 },
  wideLayout: { flexDirection: "row", alignItems: "flex-start", gap: 52 },
  main: { gap: 20 },
  wideMain: { flex: 1, flexShrink: 1, minWidth: 0 },
  sidebar: { width: 320, gap: 24 },
  section: { gap: 8 },
  heading: {
    fontFamily: "Manrope",
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "600",
    letterSpacing: -0.4,
    color: surface.ink,
  },
  body: {
    fontFamily: "DMSans",
    fontSize: 15,
    color: surface.ink,
    lineHeight: 24,
  },
  description: {
    fontFamily: "DMSans",
    fontSize: 15,
    lineHeight: 26,
    color: surface.secondary,
  },
  facts: { gap: 1 },
  fact: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 20,
    borderBottomWidth: 1,
    borderColor: surface.divider,
    paddingVertical: 5,
  },
  factLabel: {
    flex: 1,
    fontFamily: "DMSans",
    fontSize: 14,
    lineHeight: 22,
    color: surface.secondary,
  },
  factValue: {
    flex: 1,
    fontFamily: "DMSans",
    fontSize: 14,
    lineHeight: 22,
    color: surface.ink,
    fontWeight: "600",
    textAlign: "right",
  },
  note: {
    fontFamily: "DMSans",
    fontSize: 13,
    lineHeight: 21,
    color: surface.secondary,
  },
  reputationCard: { gap: 8 },
  reviewCount: {
    fontFamily: "DMSans",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    color: surface.ink,
  },
  rating: {
    fontFamily: "Manrope",
    fontSize: 24,
    fontWeight: "600",
    color: surface.ink,
  },
  ratingScale: { fontFamily: "DMSans", fontSize: 16 },
  reputationError: { alignItems: "flex-start", gap: 12 },
  browsingNote: { gap: 9, paddingHorizontal: 4 },
  browsingHeading: {
    fontFamily: "Manrope",
    fontSize: 16,
    fontWeight: "600",
    color: surface.ink,
  },
});
