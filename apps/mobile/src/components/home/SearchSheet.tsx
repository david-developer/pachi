import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  changeFilter,
  remainingErrors,
  validateQuery,
  type Query,
  type QueryErrors,
} from "../../data/marketplace";
import { propertyLabel } from "../../format";
import { useLocale } from "../../locale";
import { Choice, colors, Field, Icon, typography } from "../../ui";
import { useReducedMotion } from "../../useReducedMotion";
import { PurposeRow, surface } from "./HomeControls";

export function SearchSheet({
  mode,
  initial,
  cities,
  onClose,
  onApply,
}: {
  mode: "search" | "city" | "filters";
  initial: Query;
  cities: string[];
  onClose: () => void;
  onApply: (query: Query) => void;
}) {
  const { t, locale } = useLocale();
  const heading = t(
    mode === "filters" ? "filters" : mode === "city" ? "city" : "homeSearch",
  );
  const reduced = useReducedMotion();
  // A fresh sheet owns its draft. Back, Escape and Close unmount it without applying.
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<QueryErrors>({});
  function change(key: keyof Query, value: string) {
    const next = changeFilter(draft, key, value);
    setDraft(next);
    setErrors((current) => remainingErrors(current, next, key));
  }
  function submit() {
    const result = validateQuery(draft);
    setErrors(result.errors);
    if (!Object.keys(result.errors).length) onApply(result.query);
  }
  const budget =
    draft.purpose === "RENT"
      ? "monthlyBudget"
      : draft.purpose === "SHORT_LET"
        ? "nightlyBudget"
        : draft.purpose === "SALE"
          ? "totalBudget"
          : "budget";
  const purposeField = (
    <>
      {" "}
      <View>
        <Text style={styles.label}>{t("purpose")}</Text>
        <View style={styles.choices}>
          <PurposeRow
            purpose={draft.purpose ?? ""}
            onSelect={(v) => change("purpose", v)}
          />
        </View>
      </View>
    </>
  );
  const cityField = (
    <>
      {" "}
      <View>
        <Field
          leadingIcon="pin"
          appearance={styles}
          label={t("city")}
          testID="city-input"
          value={draft.city ?? ""}
          placeholder={t("enterCity")}
          onChangeText={(v) => change("city", v)}
          error={errors.city ? t(errors.city) : undefined}
        />
        {cities.length > 0 && (
          <View style={styles.suggestions}>
            {cities.slice(0, 3).map((city) => (
              <Pressable
                key={city}
                accessibilityRole="button"
                accessibilityLabel={city}
                onPress={() => change("city", city)}
                style={styles.suggestion}
              >
                <Text style={styles.pill}>{city}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </>
  );
  const filters = (
    <>
      {" "}
      <Choice
        appearance={styles}
        label={t("propertyType")}
        value={draft.property_type ?? ""}
        options={[
          { value: "", label: t("anyType") },
          ...["HOUSE", "APARTMENT", "ROOM", "LAND", "COMMERCIAL"].map(
            (value) => ({ value, label: propertyLabel(value, locale) }),
          ),
        ]}
        onChange={(v) => change("property_type", v)}
      />
      <Field
        appearance={styles}
        label={t(budget)}
        numeric
        value={draft.max_price ?? ""}
        placeholder={t("anyBudget")}
        onChangeText={(v) => change("max_price", v)}
        error={errors.max_price ? t(errors.max_price) : undefined}
      />
      {draft.property_type === "LAND" && (
        <Field
          appearance={styles}
          decimal
          label={t("minSize")}
          value={draft.min_size_sqm ?? ""}
          onChangeText={(value) => change("min_size_sqm", value)}
          error={errors.min_size_sqm ? t(errors.min_size_sqm) : undefined}
        />
      )}
    </>
  );
  return (
    <Modal
      transparent
      accessibilityLabel={heading}
      animationType={reduced ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.scrim}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SafeAreaView
          style={styles.sheet}
          edges={["bottom", "left", "right"]}
          accessibilityViewIsModal
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              onPress={onClose}
              style={styles.close}
            >
              <View style={styles.circle}>
                <Icon name="close" size={18} color={surface.ink} />
              </View>
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>
              {heading}
            </Text>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {mode === "filters" && filters}
            {mode === "city" && cityField}
            {purposeField}
            {mode !== "city" && cityField}
            {mode !== "filters" && filters}
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDraft({});
                  setErrors({});
                }}
                style={styles.clear}
              >
                <Text style={styles.reset}>{t("clearAll")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("homeSearch")}
                onPress={submit}
                style={styles.submit}
              >
                <Icon name="search" color={colors.white} size={18} />
                <Text style={styles.submitLabel}>{t("homeSearch")}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.32)",
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    maxHeight: "96%",
    overflow: "hidden",
  },
  header: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 57,
    paddingHorizontal: 55,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: surface.divider,
  },
  title: {
    color: surface.ink,
    fontSize: 16,
    fontFamily: typography.heading,
    fontWeight: "700",
    textAlign: "center",
  },
  close: {
    position: "absolute",
    left: 9,
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  circle: {
    backgroundColor: surface.quiet,
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  body: { gap: 18, paddingTop: 20, paddingHorizontal: 20 },
  choices: { marginHorizontal: -20, marginBottom: -6 },
  label: {
    fontFamily: typography.body,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19,
    color: surface.ink,
  },
  input: {
    minHeight: 48,
    paddingVertical: 11,
    backgroundColor: colors.white,
    borderColor: surface.field,
    color: surface.ink,
    fontSize: 16,
  },
  suggestions: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 8,
    paddingTop: 3,
    marginBottom: -4,
  },
  suggestion: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    maxWidth: "100%",
  },
  pill: {
    backgroundColor: surface.quiet,
    borderRadius: 18,
    paddingVertical: 7,
    paddingHorizontal: 12,
    textAlign: "center",
    fontFamily: typography.body,
    fontSize: 13,
    fontWeight: "600",
    color: surface.ink,
  },
  actions: {
    borderTopWidth: 1,
    borderColor: surface.divider,
    marginHorizontal: -20,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  clear: { minHeight: 44, minWidth: 44, justifyContent: "center" },
  reset: {
    fontSize: 14,
    fontFamily: typography.body,
    fontWeight: "600",
    color: surface.ink,
    textDecorationLine: "underline",
  },
  submit: {
    backgroundColor: surface.ink,
    flexDirection: "row",
    borderRadius: 26,
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 49,
    maxWidth: "100%",
  },
  submitLabel: {
    fontFamily: typography.body,
    fontSize: 15,
    fontWeight: "700",
    color: colors.white,
    flexShrink: 1,
  },
});
