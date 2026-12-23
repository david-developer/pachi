import { useRef, type KeyboardEvent } from "react";
import { Platform, type View } from "react-native";

function purposeTabId(panelId: string, purpose: string) {
  return `${panelId}-tab-${purpose || "all"}`;
}

export function purposePanelProps(panelId: string, purpose: string) {
  if (Platform.OS !== "web") return {};
  return {
    role: "tabpanel" as const,
    nativeID: panelId,
    "aria-labelledby": purposeTabId(panelId, purpose),
  };
}

// Both the feed tabs and sheet radios are a single stop in the web tab order.
export function usePurposeTabs<T extends string>(
  panelId: string | undefined,
  options: readonly (readonly [T, string])[],
  value: T,
  select: (next: T) => void,
) {
  const tabs = useRef<(View | null)[]>([]);
  function navigate(event: KeyboardEvent, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const count = options.length;
    let next = index;
    switch (event.key) {
      case "ArrowUp":
        if (panelId) return;
      // fall through
      case "ArrowLeft":
        next = (index + count - 1) % count;
        break;
      case "ArrowDown":
        if (panelId) return;
      // fall through
      case "ArrowRight":
        next = (index + 1) % count;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = count - 1;
        break;
      case " ":
        break;
      default:
        return;
    }
    event.preventDefault();
    const target = options[next];
    if (!target) return;
    select(target[0]);
    tabs.current[next]?.focus();
  }
  return (index: number) => {
    const option = options[index]![0];
    const selected = option === value;
    const tabIndex: 0 | -1 = selected ? 0 : -1;
    return {
      ...(panelId
        ? { accessibilityRole: "tab" as const, "aria-selected": selected }
        : { accessibilityRole: "radio" as const, "aria-checked": selected }),
      onPress: () => select(option),
      ...(Platform.OS === "web" && {
        ref: (node: View | null) => {
          tabs.current[index] = node;
        },
        ...(panelId && {
          nativeID: purposeTabId(panelId, option),
          dataSet: { purpose: option || "all" },
          "aria-controls": panelId,
        }),
        tabIndex,
        onKeyDown: (event: KeyboardEvent) => navigate(event, index),
      }),
    };
  };
}
