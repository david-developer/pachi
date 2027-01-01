import { Line, Control, s as design } from "./DetailParts";
import type { PublicListing } from "@pachi/contracts";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { detailCopy } from "../detail-copy";
import { marketLabel, pricePeriod } from "../format";
import { inquiryCardCopy } from "../inquiry-card-copy";
import { useLocale } from "../locale";
import { colors, surface, typography } from "../ui";

/** Approved public summaries only; private provider records do not belong here. */
export type ListingInquiryProvider = {
  displayName: string;
  identityVerified: boolean;
  authorityDeclared: boolean;
  lastConfirmedAt?: string | null;
};

type ListingInquiryCardProps = {
  listing: PublicListing;
  children?: React.ReactNode;
  body?: React.ReactNode;
  reviews?: React.ReactNode;
  provider?: ListingInquiryProvider | null | undefined;
  onViewing?: (() => void) | undefined;
  onMessage?: (() => void) | undefined;
  contactNote: string;
  samplePreview?: boolean;
};

type InquiryIconName =
  | "calendar"
  | "message"
  | "arrow"
  | "shield"
  | "building"
  | "check"
  | "person";

function InquiryIcon({
  name,
  color = "#242523",
  size = 18,
}: {
  name: InquiryIconName;
  color?: string;
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      aria-hidden
    >
      {name === "calendar" && (
        <>
          <Rect x={4} y={5} width={16} height={16} rx={2} />
          <Path d="M8 3v4m8-4v4M4 10h16m-12 4h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
        </>
      )}
      {name === "message" && (
        <Path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
      )}
      {name === "arrow" && <Path d="M5 12h14m-6-6 6 6-6 6" />}
      {name === "shield" && (
        <Path d="m12 3 8 4v5c0 5-8 9-8 9s-8-4-8-9V7l8-4Zm-3 9 2 2 4-4" />
      )}
      {name === "building" && (
        <>
          <Path d="M4 21V5l9-2v18m0-12h7v12M2 21h20M8 7v1m0 3v1m0 3v1m9-4v1m0 3v1m-9 4v-2h2v2" />
        </>
      )}
      {name === "check" && <Path d="m5 12 4 4L19 6" />}
      {name === "person" && (
        <>
          <Circle cx={12} cy={8} r={3} />
          <Path d="M6 20v-2a6 6 0 0 1 12 0v2" />
        </>
      )}
    </Svg>
  );
}

function InquiryAction({
  short,
  label,
  icon,
  onPress,
  primary = false,
  hint,
  testID,
}: {
  short?: string;
  label: string;
  icon: "calendar" | "message";
  onPress?: (() => void) | undefined;
  primary?: boolean;
  hint: string;
  testID: string;
}) {
  const [focused, setFocused] = useState(false);
  const disabled = !onPress;
  const foreground = disabled
    ? surface.secondary
    : primary
      ? colors.white
      : "#242523";

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint || undefined}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.action,
        short && {
          flexGrow: 1,
          flexShrink: 1,
          minWidth: "40%",
          paddingHorizontal: 6,
        },
        primary ? styles.primaryAction : styles.secondaryAction,
        primary && disabled && styles.disabledPrimary,
        !primary && disabled && styles.disabledSecondary,
        focused && styles.focusedAction,
        pressed && !disabled && styles.pressedAction,
      ]}
    >
      {!short && <InquiryIcon name={icon} color={foreground} />}
      <Text style={[styles.actionLabel, { color: foreground }]}>
        {short ?? label}
      </Text>
      {primary && !short && (
        <InquiryIcon name="arrow" color={foreground} size={16} />
      )}
    </Pressable>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/u);
  const first = Array.from(words[0] ?? "");
  return (
    words.length > 1
      ? `${first[0] ?? ""}${Array.from(words.at(-1) ?? "")[0] ?? ""}`
      : first.slice(0, 2).join("")
  ).toLocaleUpperCase();
}

export function ListingInquiryCard({
  listing,
  provider,
  onViewing,
  onMessage,
  contactNote,
  samplePreview = false,
  children,
  body,
  reviews,
}: ListingInquiryCardProps) {
  const phone = useWindowDimensions().width < 768;
  const { locale, money, date } = useLocale();
  const copy = inquiryCardCopy(locale);
  const detail = detailCopy(locale);
  const fr = locale === "fr";
  const publicProvider = provider?.displayName.trim() ? provider : null;
  const confirmedAt = publicProvider?.lastConfirmedAt;
  const confirmed =
    confirmedAt && Number.isFinite(Date.parse(confirmedAt))
      ? `${copy.confirmed} ${date(confirmedAt)}`
      : null;

  return (
    <View
      testID="listing-price-card"
      style={[styles.card, !phone && styles.wideInset]}
    >
      <View style={styles.priceGroup}>
        <Text style={styles.priceLabel}>{detail.price}</Text>
        <View style={phone && styles.priceLine}>
          <Text
            testID="listing-price-amount"
            style={[styles.price, phone && styles.phonePrice]}
          >
            {money(listing.price.amount_minor)}
            <Text testID="listing-price-currency" style={styles.currency}>
              {" "}
              XAF
            </Text>
          </Text>
          <Text style={styles.period}>
            {pricePeriod(listing.price, locale)}
          </Text>
        </View>
        {listing.price.negotiable && (
          <Text style={styles.period}>{detail.negotiable}</Text>
        )}
      </View>

      {children}
      {body}
      {reviews}
      <View style={styles.divider} />
      {phone && (
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: typography.heading,
            fontSize: 18,
            fontWeight: "600",
            color: surface.ink,
            marginBottom: 16,
          }}
        >
          {fr ? "Votre prestataire" : "Meet your provider"}
        </Text>
      )}

      <View testID="listing-provider" style={styles.provider}>
        <View accessible={false} style={styles.avatar}>
          {publicProvider ? (
            <Text style={styles.initials}>
              {initials(publicProvider.displayName)}
            </Text>
          ) : (
            <InquiryIcon name="person" size={21} />
          )}
        </View>
        <View style={styles.providerText}>
          <Text testID="listing-provider-name" style={styles.providerName}>
            {publicProvider?.displayName ?? copy.providerUnavailable}
          </Text>
          <Text style={styles.providerRole}>{copy.providerRole}</Text>
        </View>
      </View>

      {publicProvider &&
        (publicProvider.identityVerified ||
          publicProvider.authorityDeclared) && (
          <View style={styles.trust}>
            {publicProvider.identityVerified && (
              <View testID="listing-provider-identity" style={styles.trustRow}>
                <InquiryIcon name="shield" size={17} />
                <Text style={styles.trustLabel}>{copy.identityVerified}</Text>
                <InquiryIcon name="check" size={16} />
              </View>
            )}
            {publicProvider.authorityDeclared && (
              <View testID="listing-provider-authority" style={styles.trustRow}>
                <InquiryIcon name="building" size={17} />
                <Text style={styles.trustLabel}>{copy.authorityDeclared}</Text>
              </View>
            )}
            <Text style={styles.disclaimer}>
              {publicProvider.identityVerified
                ? copy.identityNote
                : copy.authorityNote}
            </Text>
          </View>
        )}

      {phone && publicProvider && onMessage && (
        <View style={{ marginTop: 14 }}>
          <Control
            text={
              fr ? "Écrire au prestataire sur le web" : "Message on Pachi web"
            }
            onPress={onMessage}
          />
        </View>
      )}
      <View
        testID="availability"
        style={[design.section, { marginTop: 22, paddingRight: 6 }]}
      >
        <View style={design.row}>
          <Line name="date" />
          <Text accessibilityRole="header" style={design.title}>
            {detail.availability}
          </Text>
        </View>
        <View style={styles.status}>
          {listing.market_status === "AVAILABLE" && (
            <View accessible={false} style={styles.statusDot} />
          )}
          <Text testID="listing-card-availability" style={styles.statusText}>
            <Text>{marketLabel(listing.market_status, locale)}</Text>
            {confirmed ? ` · ${confirmed}` : ""}
          </Text>
        </View>

        <Text style={design.text}>
          {listing.available_from
            ? detail.availableFrom + " · " + date(listing.available_from)
            : detail.timing}
        </Text>
      </View>
      <View
        testID="policies"
        style={[design.section, { marginTop: 22, paddingRight: 6 }]}
      >
        <Text accessibilityRole="header" style={design.title}>
          {fr ? "À savoir" : "Things to know"}
        </Text>
        <View style={design.row}>
          <Line name="chat" />
          <Text style={design.text}>{contactNote}</Text>
        </View>
        <View style={design.row}>
          <Line name="shield" />
          <Text style={design.text}>{copy.safety}</Text>
        </View>
      </View>
      {!phone && (
        <View style={styles.actions}>
          <InquiryAction
            label={copy.viewing}
            icon="calendar"
            onPress={onViewing}
            hint={contactNote}
            primary
            testID="listing-request-viewing"
          />
          <InquiryAction
            label={copy.message}
            icon="message"
            onPress={onMessage}
            hint={contactNote}
            testID="listing-message-provider"
          />
        </View>
      )}
      {samplePreview && <Text style={styles.sample}>{copy.sample}</Text>}
    </View>
  );
}

export function InquiryDock({
  onViewing,
  onMessage,
  contactNote,
  failed,
}: Pick<ListingInquiryCardProps, "onViewing" | "onMessage" | "contactNote"> & {
  failed: boolean;
}) {
  const { locale } = useLocale();
  const copy = inquiryCardCopy(locale),
    detail = detailCopy(locale);
  const { height, width, fontScale } = useWindowDimensions();
  return (
    <View
      testID="property-dock"
      style={{
        flexShrink: 0,
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderColor: surface.divider,
      }}
    >
      <ScrollView
        style={{ maxHeight: height * 0.44, flexGrow: 0 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 8,
          gap: 6,
        }}
      >
        <View
          style={{
            flexDirection:
              fontScale > 1.5 && width < 420 && height > 550 ? "column" : "row",
            gap: 10,
          }}
        >
          <InquiryAction
            label={copy.viewing}
            short={detail.visit}
            icon="calendar"
            onPress={onViewing}
            hint={contactNote}
            primary
            testID="listing-request-viewing"
          />
          <InquiryAction
            label={copy.message}
            short={detail.chat}
            icon="message"
            onPress={onMessage}
            hint={contactNote}
            testID="listing-message-provider"
          />
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            fontFamily: typography.body,
            fontSize: 12,
            color: surface.secondary,
            textAlign: "center",
          }}
        >
          {failed
            ? copy.contactError
            : onViewing
              ? detail.protected
              : copy.contactUnavailable}
        </Text>
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  wideInset: { paddingHorizontal: 12 },
  card: {
    minWidth: 0,
    backgroundColor: colors.white,
  },
  priceGroup: { gap: 2 },
  priceLine: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: 6,
  },
  priceLabel: {
    fontFamily: typography.body,
    fontSize: 12,
    lineHeight: 18,
    color: surface.secondary,
    letterSpacing: 0.5,
  },
  price: {
    fontFamily: typography.heading,
    color: surface.ink,
    fontSize: 26,
    lineHeight: 33,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  phonePrice: {
    fontFamily: typography.body,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: "400",
    letterSpacing: 0,
  },
  currency: {
    color: surface.ink,
    fontFamily: typography.body,
    fontSize: 12,
    fontWeight: "400",
    letterSpacing: 0,
  },
  period: {
    fontFamily: typography.body,
    color: surface.secondary,
    fontSize: 13,
    lineHeight: 21,
  },
  status: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    marginTop: 12,
  },
  statusDot: {
    width: 5,
    height: 5,
    marginTop: 7,
    borderRadius: 3,
    backgroundColor: "#242523",
  },
  statusText: {
    flex: 1,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: surface.ink,
  },
  divider: { height: 1, backgroundColor: surface.divider, marginVertical: 16 },
  provider: {
    backgroundColor: surface.quiet,
    borderRadius: 10,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    fontFamily: typography.body,
    fontSize: 14,
    fontWeight: "600",
    color: surface.ink,
  },
  providerText: { flex: 1, minWidth: 0, gap: 3 },
  providerName: {
    fontFamily: typography.heading,
    fontWeight: "600",
    fontSize: 17,
    lineHeight: 21,
    color: surface.ink,
  },
  providerRole: {
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: surface.secondary,
  },
  trust: { gap: 10, marginTop: 16 },
  trustRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  trustLabel: {
    flex: 1,
    minWidth: 0,
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: surface.ink,
  },
  disclaimer: {
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 18,
    color: surface.secondary,
    marginTop: 2,
  },
  actions: { gap: 12, marginTop: 20 },
  action: {
    minHeight: 49,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  primaryAction: { backgroundColor: "#242523", borderColor: "#242523" },
  secondaryAction: {
    backgroundColor: colors.white,
    borderColor: surface.field,
  },
  disabledPrimary: {
    backgroundColor: surface.quiet,
    borderColor: surface.field,
  },
  disabledSecondary: { backgroundColor: surface.quiet },
  focusedAction: {
    outlineWidth: 2,
    outlineColor: colors.forest,
    outlineOffset: 3,
    outlineStyle: "solid",
  },
  pressedAction: { opacity: 0.84 },
  actionLabel: {
    flexShrink: 1,
    fontFamily: typography.body,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
    textAlign: "center",
  },
  sample: {
    marginTop: 24,
    fontFamily: typography.body,
    fontSize: 10,
    lineHeight: 17,
    color: surface.secondary,
    textAlign: "center",
  },
});
