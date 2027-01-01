import { amenityCatalog, type AmenityDeclaration } from "@pachi/contracts";
import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { useRouter } from "expo-router";
import type {
  PublicListing,
  ReviewPublishedListResponse,
} from "@pachi/contracts";
import { useLocale } from "../locale";
import { useMarketplace } from "../api";
import { surface, typography } from "../ui";
import { detailCopy } from "../detail-copy";
import { furnishingLabel, locationLabel } from "../format";
import { validateQuery } from "../data/marketplace";

const paths = {
  WATER_CONNECTION: "M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13zM9 15q0 3 3 3",
  ELECTRICITY_CONNECTION: "M8 3v5M16 3v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4",
  FENCED: "M4 21V6l2-2 2 2v15M16 21V6l2-2 2 2v15M8 10h8M8 16h8",
  PARKING: "M4 3h16v18H4zM10 17V7h3a3 3 0 0 1 0 6h-3",
  BACKUP_POWER: "M13 2L4 14h7l-1 8 10-13h-8z",
  AIR_CONDITIONING: "M3 4h18v9H3zM6 10h12M8 16q0 4-4 4M12 16v5M16 16q0 4 4 4",
  bed: "M2 19V5M2 16h20v3M2 12h20v4M5 12V8h5v4M12 12V7h7q3 0 3 5",
  bath: "M2 11h20M3 11q0 8 6 8h6q6 0 6-8M6 11V5q0-4 4-2l2 2M10 7l4-4M7 19l-1 2M17 19l1 2",
  area: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  sofa: "M5 10V6q0-2 2-2h10q2 0 2 2v4M6 14h12v-2a2 2 0 0 1 4 0v6H2v-6a2 2 0 0 1 4 0zM5 18v2M19 18v2",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  date: "M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M8 15l3 3 5-5",
  shield: "M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6",
  chat: "M3 4h18v13H9l-6 4zM7 9h10M7 13h6",
  fees: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 13h4",
};
export function Line({
  name,
  size = 22,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <Svg
      style={{ flexShrink: 0 }}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessible={false}
    >
      <Path
        d={paths[name]}
        stroke="#222321"
        strokeWidth={1.55}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
export function Metrics({ listing }: { listing: PublicListing }) {
  const { locale } = useLocale(),
    c = detailCopy(locale),
    p = listing.property;
  const land = p.property_type === "LAND";
  const rows = (
    [
      ["bed", land ? null : p.bedrooms, c.beds],
      ["bath", land ? null : p.bathrooms, c.baths],
      [
        "area",
        p.size_sqm === null
          ? null
          : Number(p.size_sqm).toLocaleString(locale) + " m²",
        land ? c.plotArea : c.area,
      ],
    ] as const
  ).filter((x) => x[1] !== null);
  const { width, fontScale } = useWindowDimensions();
  if (!rows.length) return null;
  return (
    <View
      testID="key-facts"
      style={[
        s.row,
        {
          marginTop: 14,
          flexWrap: "wrap",
          gap: 6,
          paddingBottom: 14,
          borderBottomWidth: 1,
          borderColor: surface.divider,
        },
      ]}
    >
      {rows.map(([name, value, label]) => (
        <View
          key={name}
          accessible
          accessibilityLabel={value + " " + label}
          style={[
            s.row,
            {
              flexGrow: 1,
              flexBasis: fontScale > 1.25 ? 135 : 86,
              gap: width <= 340 ? 4 : 7,
            },
          ]}
        >
          <Line name={name} size={width <= 340 ? 18 : 23} />
          <View style={{ flexShrink: 1 }}>
            <Text style={s.strong}>{value}</Text>
            <Text style={s.caption}>{label}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
export function Control({
  text,
  onPress,
  expanded,
  disabled = false,
}: {
  text: string;
  onPress: () => void;
  expanded?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ expanded, disabled }}
      {...(expanded === undefined ? {} : { "aria-expanded": expanded })}
      onPress={onPress}
      style={({ pressed }) => [s.control, pressed && { opacity: 0.65 }]}
    >
      <Text style={[s.strong, { fontSize: 14, textAlign: "center" }]}>
        {text}
      </Text>
    </Pressable>
  );
}
function Declarations({ items }: { items: AmenityDeclaration[] }) {
  const { locale } = useLocale();
  const fr = locale === "fr";
  const [expanded, setExpanded] = useState(false);
  if (!items.length) {
    return (
      <Text style={s.caption}>
        {fr
          ? "Aucun équipement confirmé pour ce bien. Les équipements non déclarés restent inconnus."
          : "No amenities have been confirmed for this property. Undeclared amenities are unknown."}
      </Text>
    );
  }
  return (
    <>
      <Text style={s.caption}>
        {fr
          ? "Déclarations du prestataire, sans vérification indépendante. Les autres équipements restent inconnus."
          : "Reported by the provider, not independently verified. Other amenities are unknown."}
      </Text>
      {(expanded ? items : items.slice(0, 3)).map(({ id, state }) => (
        <View key={id} style={s.row}>
          <Line name={id} />
          <Text style={s.text}>
            {amenityCatalog[id][locale]} · {state === "PRESENT"
              ? fr ? "Disponible" : "Present"
              : fr ? "Indisponible" : "Absent"}
          </Text>
        </View>
      ))}
      {items.length > 3 && (
        <Control expanded={expanded}
          text={expanded
            ? fr ? "Réduire les équipements" : "Show fewer amenities"
            : fr ? "Voir tous les équipements" : "Show all amenities"}
          onPress={() => setExpanded(!expanded)}
        />
      )}
    </>
  );
}

export function Locality({ listing }: { listing: PublicListing }) {
  const { locale } = useLocale(),
    fr = locale === "fr",
    router = useRouter(),
    { region, city, neighborhood } = listing.location;
  const params = { region, city, ...(neighborhood ? { neighborhood } : {}) };
  const valid =
    (region === "Southwest" || region === "Littoral") &&
    !Object.keys(validateQuery({ ...params, region }).errors).length;
  const furnishing =
    listing.property.property_type !== "LAND" && listing.property.furnishing;
  return (
    <>
      <View style={s.section} testID="offers">
        <Text accessibilityRole="header" style={s.title}>
          {fr ? "Ce que propose ce bien" : "What this place offers"}
        </Text>
        {furnishing ? (
          <>
            <Text accessibilityRole="header" style={s.caption}>
              {detailCopy(locale).property}
            </Text>
            <View style={s.row}>
              <Line name="sofa" />
              <Text style={s.text}>
                {detailCopy(locale).furnishing} ·{" "}
                {furnishingLabel(furnishing, locale)}
              </Text>
            </View>
          </>
        ) : null}
        <Declarations key={listing.id} items={listing.property.amenities ?? []} />
      </View>
      <View style={s.section} testID="public-area">
        <Text accessibilityRole="header" style={s.title}>
          {fr ? "Où se situe le bien" : "Where you’ll be"}
        </Text>
        <View style={s.row}>
          <Line name="pin" />
          <Text style={s.text}>{locationLabel(listing)}</Text>
        </View>
        <Text style={s.caption}>{detailCopy(locale).locationNote}</Text>
        {valid && (
          <Control
            text={fr ? "Explorer ce secteur" : "Browse this area"}
            onPress={() => router.push({ pathname: "/listings", params })}
          />
        )}
      </View>
    </>
  );
}
export function Reviews({
  page,
  id,
}: {
  page: ReviewPublishedListResponse;
  id: string;
}) {
  const { locale, date } = useLocale(),
    fr = locale === "fr",
    { client } = useMarketplace();
  const { width } = useWindowDimensions();
  const [all, setAll] = useState(false);
  const [data, setData] = useState(page);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function load() {
    const cursor = data.next_cursor;
    if (!cursor || active.current) return;
    const abort = new AbortController();
    active.current = abort;
    setState("loading");
    try {
      const next = await client.reputation(id, abort.signal, cursor);
      if (abort.signal.aborted) return;
      const items = [...data.items, ...next.items];
      if (
        !next.items.length ||
        next.next_cursor === cursor ||
        new Set(items.map((i) => i.id)).size !== items.length ||
        next.reputation.count !== page.reputation.count ||
        next.reputation.average !== page.reputation.average ||
        items.length > next.reputation.count
      )
        throw new Error("changed");
      setData({ ...next, items });
      setState("idle");
    } catch {
      if (!abort.signal.aborted) setState("error");
    } finally {
      active.current = null;
    }
  }
  const cards = (all ? data.items : page.items.slice(0, 3)).map((r) => (
    <View
      key={r.id}
      testID="review-preview"
      style={[s.review, !all && { width: Math.min(290, width - 80) }]}
    >
      <Text style={s.strong}>{r.author_display_name}</Text>
      <Text style={s.caption}>{date(r.date)}</Text>
      <Text style={s.strong}>{r.rating} / 5</Text>
      <Text style={s.caption}>
        {fr ? "Visite validée" : "Validated viewing"}
      </Text>
    </View>
  ));
  if (!page.reputation.count) return null;
  if (!cards.length)
    return (
      <Text style={s.caption}>
        {fr ? "Détails des avis indisponibles." : "Review details unavailable."}
      </Text>
    );
  return (
    <View style={{ gap: 12 }}>
      {all ? (
        cards
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
        >
          {cards}
        </ScrollView>
      )}
      <Text style={s.caption}>
        {fr
          ? "Les commentaires écrits ne sont pas publics."
          : "Written comments are not public."}
      </Text>
      {(page.items.length > 1 || page.next_cursor) && (
        <Control
          expanded={all}
          text={
            all
              ? fr
                ? "Réduire la liste"
                : "Show fewer reviews"
              : fr
                ? "Afficher tous les avis"
                : "Show all reviews"
          }
          onPress={() => setAll(!all)}
        />
      )}
      {all && data.next_cursor && (
        <Control
          disabled={state === "loading"}
          text={
            state === "loading"
              ? fr
                ? "Chargement…"
                : "Loading…"
              : state === "error"
                ? fr
                  ? "Réessayer"
                  : "Retry loading reviews"
                : fr
                  ? "Avis suivants"
                  : "Load more reviews"
          }
          onPress={() => void load()}
        />
      )}
    </View>
  );
}
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: {
    fontFamily: typography.heading,
    fontWeight: "600",
    fontSize: 19,
    color: surface.ink,
  },
  strong: {
    fontFamily: typography.body,
    fontWeight: "600",
    fontSize: 16,
    color: surface.ink,
  },
  text: {
    fontFamily: typography.body,
    fontSize: 15,
    lineHeight: 22,
    color: surface.ink,
    flexShrink: 1,
  },
  caption: {
    fontFamily: typography.body,
    fontSize: 13,
    lineHeight: 19,
    color: surface.secondary,
    flexShrink: 1,
  },
  section: {
    gap: 14,
    borderTopWidth: 1,
    borderColor: surface.divider,
    paddingTop: 20,
  },
  control: {
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: surface.quiet,
    padding: 12,
    justifyContent: "center",
  },
  review: {
    gap: 6,
    padding: 15,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: surface.divider,
  },
});
