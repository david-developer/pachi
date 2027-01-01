import { useRef, useEffect } from "react";
import type { PublicListingQuery } from "@pachi/contracts";
import { ScrollView, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path, Circle, Rect, Ellipse } from "react-native-svg";
import { useLocale } from "../../locale";
import { surface as shared, typography } from "../../ui";
import { usePurposeTabs } from "./usePurposeTabs";

export const surface = { ...shared, secondary: "#5e605c", action: "#242523" };

const artwork = {
  saved: <Path d="M12 21 3 12C-2 5 6 0 12 6c6-6 14-1 9 6Z" />,
  messages: (
    <Path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 1-2ZM8 9h9m-9 4h6" />
  ),
  profile: (
    <>
      <Circle cx="12" cy="7" r="4" />
      <Path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  all: (
    <>
      <Rect x="3" y="3" width="7" height="7" rx="2" />
      <Rect x="14" y="3" width="7" height="7" rx="2" />
      <Rect x="3" y="14" width="7" height="7" rx="2" />
      <Rect x="14" y="14" width="7" height="7" rx="2" />
    </>
  ),
  rent: (
    <>
      <Path d="M21 8a5 5 0 0 1-6.5 4.8L11 16H8v3H5v2H2v-5l9.2-9.2A5 5 0 0 1 21 8Z" />
      <Circle cx="16.5" cy="7.5" r="1" />
    </>
  ),
  buy: <Path d="m2 11 10-8.5L22 11M4.5 9v12H10v-7h4v7h5.5V9" />,
  shortLet: (
    <Path d="M3 12V5h18v7M6 12V9h5v3m2 0V9h5v3M2 18v-4q0-2 2-2h16q2 0 2 2v4ZM4 18v2m16-2v2" />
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
  filled = false,
  color = surface.ink,
}: {
  name: keyof typeof artwork;
  size?: number;
  filled?: boolean;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : "none"}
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
              <HomeIcon name={label} color={surface.ink} size={fr ? 16 : 17} />
              <Text
                style={[
                  styles.label,
                  fr && { fontSize: 13 },
                  selected && styles.selectedLabel,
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
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e6e6e4",
    borderRadius: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 36,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  french: { gap: 4, paddingHorizontal: 8 },
  selected: { backgroundColor: "#f0f0ee", borderColor: "#d8d9d5" },
  selectedLabel: { color: surface.ink, fontWeight: "700" },
  label: {
    color: surface.ink,
    fontFamily: typography.body,
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: "500",
    letterSpacing: -0.15,
  },
});
