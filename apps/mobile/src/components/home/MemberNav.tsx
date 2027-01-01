import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocale } from "../../locale";
import { typography } from "../../ui";
import { HomeIcon, surface } from "./HomeControls";

export const destinations = ["browse", "saved", "messages", "profile"] as const;
export type Destination = (typeof destinations)[number];

export function MemberNav({
  active,
  onSelect,
}: {
  active: Destination;
  onSelect: (item: Destination) => void;
}) {
  const { t } = useLocale();
  return (
    <View style={styles.bar} testID="home-navigation">
      {destinations.map((name) => {
        const current = active === name;
        const color = current ? surface.ink : surface.secondary;
        return (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={t(name)}
            accessibilityState={{ selected: current }}
            aria-current={current ? "page" : undefined}
            onPress={() => onSelect(name)}
            style={styles.item}
          >
            <HomeIcon name={name} size={22} color={color} />
            <Text
              style={{
                fontFamily: typography.body,
                fontSize: 12,
                fontWeight: current ? "700" : "500",
                color,
              }}
            >
              {t(name)}
            </Text>
            <View
              style={[
                styles.line,
                current && { backgroundColor: surface.action },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    borderTopColor: surface.divider,
    borderTopWidth: 1,
    paddingVertical: 5,
    backgroundColor: "#fff",
  },
  item: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  line: { height: 2, width: 22, borderRadius: 1 },
});
