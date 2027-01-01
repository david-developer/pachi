import { useState } from "react";
import { Platform, Pressable, Share, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useMarketplace } from "../api";
import { publicShareUrl } from "../contact-handoff";
import { useLocale } from "../locale";
import { detailCopy } from "../detail-copy";
import { surface, typography } from "../ui";

export function ListingShare({ id }: { id: string }) {
  const { webOrigin, isTestPreview } = useMarketplace();
  const { locale } = useLocale();
  const copy = detailCopy(locale);
  const [notice, setNotice] = useState(false);
  const url = publicShareUrl(
    webOrigin,
    process.env.EXPO_PUBLIC_CANONICAL_WEB_ORIGIN,
    id,
    isTestPreview,
  );
  const browser =
    Platform.OS === "web"
      ? (navigator as Navigator & {
          share?: (data: { url: string }) => Promise<void>;
        })
      : undefined;
  const available =
    !!url && (Platform.OS !== "web" || typeof browser?.share === "function");
  const share = async () => {
    if (!url || !available) {
      setNotice(!notice);
      return;
    }
    setNotice(false);
    try {
      if (browser?.share) await browser.share({ url });
      else await Share.share({ message: url });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setNotice(true);
    }
  };
  return (
    <View style={{ zIndex: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={available ? copy.share : copy.noShare}
        onPress={() => void share()}
        onBlur={() => setNotice(false)}
        style={{
          width: 44,
          height: 44,
          backgroundColor: "#fff",
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Svg
          width={22}
          height={22}
          viewBox="0 0 24 24"
          fill="none"
          stroke={surface.ink}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          accessible={false}
        >
          <Path d="M12 15V3M7 8l5-5 5 5M5 12H3v9h18v-9h-2" />
        </Svg>
      </Pressable>
      {notice && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 50,
            right: -46,
            width: 220,
            backgroundColor: "#fff",
            borderRadius: 10,
            padding: 12,
          }}
        >
          <Text
            accessibilityRole="alert"
            style={{ fontFamily: typography.body, color: surface.ink }}
          >
            {copy.noShare}
          </Text>
        </View>
      )}
    </View>
  );
}
