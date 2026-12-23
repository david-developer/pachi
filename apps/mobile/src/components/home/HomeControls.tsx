import { useRef, useEffect } from "react";
import type { PublicListingQuery } from "@pachi/contracts";
import { ScrollView, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path, Circle, Rect, Ellipse } from "react-native-svg";
import { useLocale } from "../../locale";
import { colors, typography } from "../../ui";
import { usePurposeTabs } from "./usePurposeTabs";

export const surface = {
  ink: "#222321",
  secondary: "#60635F",
  quiet: "#F5F5F3",
  selected: "#E1E3DF",
  divider: "#E6E6E3",
  field: "#858982",
};

const artwork = {
  all: (
    <>
      <Rect x="3" y="3" width="7" height="7" rx="2" fill="#becbc0" />
      <Rect x="14" y="3" width="7" height="7" rx="2" />
      <Rect x="3" y="14" width="7" height="7" rx="2" />
      <Rect x="14" y="14" width="7" height="7" rx="2" fill="#e9c6aa" />
    </>
  ),
  rent: (
    <>
      <Path
        d="m11 14-7 7-2-2 1-3 2 .1.8-2 2 .1L10 11a6 6 0 1 1 1 3Z"
        fill="#e4cc9e"
      />
      <Circle cx="16.4" cy="7.2" r="1.6" fill="white" />
    </>
  ),
  buy: (
    <>
      <Path d="M4.5 10.3V21H20V10.3L12.2 4Z" fill="#e4e7e0" />
      <Path d="m2 11 10-8.5L22 11" stroke="#80523e" strokeWidth={2.2} />
      <Path d="M10 21v-7h4v7" fill="#ba8662" />
    </>
  ),
  shortLet: (
    <>
      <Rect x="3" y="5" width="18" height="12" rx="2" fill="#c7d6d7" />
      <Path d="M5 12V8h6v4m2 0V8h6v4" fill="white" />
      <Path d="M2 18v-4q0-2 2-2h16q2 0 2 2v4Z" fill="#d3ddd5" />
      <Path d="M4 18v2m16-2v2" />
    </>
  ),
  browse: (
    <>
      <Circle cx="12" cy="12" r="9.6" />
      <Path d="m16.5 7.5-2.7 6.3-6.3 2.7 2.7-6.3Z" />
    </>
  ),
  allListings: (
    <>
      <Rect x="2.5" y="4" width="6" height="6" rx="1.4" />
      <Rect x="2.5" y="14" width="6" height="6" rx="1.4" />
      <Path d="M12 5.5h9M12 9h6M12 15.5h9M12 19h6" />
    </>
  ),
  language: (
    <>
      <Circle cx="12" cy="12" r="9.5" />
      <Ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
      <Path d="M2.5 12h19" />
    </>
  ),
  photo: (
    <>
      <Rect x="3" y="4" width="18" height="16" rx="3" />
      <Path d="m3 16 5-5 6 6m-2-2 3-3 6 6" />
      <Circle cx="16" cy="8" r="1" />
    </>
  ),
  next: <Path d="M3 12h17m-7-7 7 7-7 7" />,
};
export function HomeIcon({
  name,
  size = 17,
  color = surface.ink,
}: {
  name: keyof typeof artwork;
  size?: number;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={name === "browse" ? 2.1 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {artwork[name]}
    </Svg>
  );
}

export const purposes = [
  ["", "all"],
  ["RENT", "rent"],
  ["SALE", "buy"],
  ["SHORT_LET", "shortLet"],
] as const;
export type Purpose = NonNullable<PublicListingQuery["purpose"]> | "";
export function PurposeRow({
  purpose,
  onSelect,
  panelId,
}: {
  purpose: Purpose;
  onSelect: (purpose: Purpose) => void;
  panelId?: string;
}) {
  const { t, locale } = useLocale();
  const fr = locale === "fr";
  const tabProps = usePurposeTabs(panelId, purposes, purpose, onSelect);
  const track = useRef<ScrollView>(null);
  const positions = useRef(new Map<Purpose, number>());
  // A partially visible chip can receive keyboard focus without scrolling.
  function reveal(value: Purpose) {
    const x = positions.current.get(value);
    if (x !== undefined)
      track.current?.scrollTo({ x: Math.max(0, x - 17), animated: false });
  }
  useEffect(() => reveal(purpose), [purpose]);
  return (
    <ScrollView
      ref={track}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityRole={panelId ? "tablist" : "radiogroup"}
      accessibilityLabel={t("purpose")}
      style={styles.track}
      contentContainerStyle={[styles.options, fr && { gap: 6 }]}
    >
      {purposes.map(([value, label], index) => {
        const selected = purpose === value;
        return (
          <Pressable
            key={label}
            accessibilityLabel={t(label)}
            {...tabProps(index)}
            onLayout={({ nativeEvent }) => {
              positions.current.set(value, nativeEvent.layout.x);
              if (selected) reveal(value);
            }}
            style={styles.target}
          >
            <View
              style={[
                styles.chip,
                fr && styles.french,
                selected && styles.selected,
              ]}
            >
              <HomeIcon name={label} size={fr ? 16 : 17} />
              <Text
                style={[
                  styles.label,
                  fr && { fontSize: 13 },
                  selected && { fontWeight: "700" },
                ]}
              >
                {t(label)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  track: { flexGrow: 0, flexShrink: 0 },
  options: { gap: 7, paddingHorizontal: 17, paddingVertical: 5 },
  target: {
    minHeight: 46,
    minWidth: 44,
    justifyContent: "center",
    borderRadius: 24,
  },
  chip: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: "#E9E9E7",
    borderRadius: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 36,
    paddingVertical: 6,
    paddingHorizontal: 13,
    boxShadow: "0 2px 3px rgba(34,35,33,0.1), 0 1px 1px rgba(34,35,33,0.05)",
  },
  french: { gap: 4, paddingHorizontal: 8 },
  selected: {
    backgroundColor: surface.selected,
    borderColor: "#D7DAD6",
    boxShadow: "inset 0 2px 3px rgba(23,32,25,0.15)",
  },
  label: {
    color: surface.ink,
    fontFamily: typography.body,
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: "500",
    letterSpacing: -0.15,
  },
});
