import { savedReturn } from "../src/navigation";
import { useSaved, SavedNotice } from "../src/Saved";
import { ListingCard } from "../src/components/ListingCard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMarketplace } from "../src/api";
import { memberUrl } from "../src/contact-handoff";
import { DiscoveryHeader } from "../src/components/DiscoveryParts";
import { MemberNav } from "../src/components/home/MemberNav";
import { HomeIcon, surface } from "../src/components/home/HomeControls";
import { useLocale } from "../src/locale";
import { Button, typography } from "../src/ui";

export default function Member() {
  const { section, listing } = useLocalSearchParams();
  const active =
    section === "saved" || section === "messages" ? section : "profile";
  const { webOrigin } = useMarketplace();
  const { t } = useLocale();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const target = active === "saved" ? listing : undefined;
  const { status, page, more, toggle, busy } = useSaved();
  const privateList =
    active === "saved" && ["ready", "loading", "failed"].includes(status);
  const restricted =
    active === "saved" && (status === "restricted" || status === "expired");
  const url = restricted
    ? memberUrl(webOrigin, "profile")
    : memberUrl(webOrigin, active, target);
  const message =
    active === "saved"
      ? target
        ? t("manageNote")
        : t("savedNote")
      : active === "messages"
        ? t("messagesNote")
        : t("profileNote");
  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={{ flex: 1, backgroundColor: "#fff" }}
    >
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <DiscoveryHeader back onBack={back} />
        <View style={{ marginTop: 32, gap: 12 }}>
          <HomeIcon name={active} size={32} />
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: typography.heading,
              fontWeight: "600",
              fontSize: 25,
              color: surface.ink,
            }}
          >
            {target && !privateList ? t("manage") : t(active)}
          </Text>
          {!privateList && (
            <Text
              style={{
                fontFamily: typography.body,
                fontSize: 16,
                lineHeight: 24,
                color: surface.secondary,
              }}
            >
              {restricted
                ? t(
                    status === "restricted"
                      ? "savedRestricted"
                      : "savedExpired",
                  )
                : message}
            </Text>
          )}
        </View>
        {privateList && (
          <>
            <SavedNotice />
            {page?.items.length === 0 && (
              <Text accessibilityLiveRegion="polite">{t("savedEmpty")}</Text>
            )}
            {page?.items.map(({ listing_id: id, listing: item }) => (
              <View key={id} style={{ gap: 8 }}>
                {item ? (
                  <ListingCard listing={item} returnTo={savedReturn} />
                ) : (
                  <Text>{t("savedMissing")}</Text>
                )}
                <Button
                  variant="secondary"
                  label={t("removeSaved")}
                  accessibilityLabel={
                    t("removeSaved") +
                    " · " +
                    (item?.title ?? t("savedMissing"))
                  }
                  disabled={!!busy}
                  onPress={() => toggle(id, true)}
                />
              </View>
            ))}
            {page?.next_cursor && (
              <Button label={t("savedMore")} disabled={!!busy} onPress={more} />
            )}
          </>
        )}
        {!privateList && url && (
          <Button
            label={t("openWeb")}
            onPress={() => {
              setFailed(false);
              void Linking.openURL(url).catch(() => setFailed(true));
            }}
          />
        )}
        {!privateList && (!url || failed) && (
          <Text accessibilityRole="alert">{t("webMissing")}</Text>
        )}
        {active === "messages" && (
          <Button
            variant="secondary"
            label={t("profile")}
            onPress={() => router.replace("/member?section=profile")}
          />
        )}
      </ScrollView>
      <MemberNav
        active={active}
        onSelect={(item) => {
          if (item === "browse") router.dismissTo("/");
          else if (item !== active || target) {
            setFailed(false);
            router.replace("/member?section=" + item);
          }
        }}
      />
    </SafeAreaView>
  );
}
