import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import { Platform } from "react-native";

// The native TypeScript target excludes browser DOM types.
type Target = {
  isConnected: boolean;
  href?: string;
  getClientRects: () => { length: number };
  getAttribute: (name: string) => string | null;
  closest: (selector: string) => unknown;
  focus: () => void;
};
type WebDocument = {
  documentElement: { lang: string };
  activeElement: Target | null;
  body: Target;
  links: ArrayLike<Target>;
  querySelectorAll: (selector: string) => ArrayLike<Target>;
  addEventListener: (
    type: "focusin" | "focusout",
    listener: () => void,
  ) => void;
  removeEventListener: (
    type: "focusin" | "focusout",
    listener: () => void,
  ) => void;
};

export const webDocument =
  Platform.OS === "web"
    ? (globalThis as { document?: WebDocument }).document
    : undefined;

// Rotation can replace the original tab, card or search trigger with its other layout.
function counterpart(doc: WebDocument, target: Target) {
  const purpose = target.getAttribute("data-purpose");
  if (purpose)
    return Array.from(doc.querySelectorAll('[role="tab"][data-purpose]')).find(
      (tab) =>
        tab.getAttribute("data-purpose") === purpose &&
        !tab.closest('[aria-hidden="true"], [inert]') &&
        tab.getClientRects().length > 0,
    );
  if (target.href)
    return Array.from(doc.links).find((link) => link.href === target.href);
  const label = target.getAttribute("aria-label");
  if (label && target.getAttribute("aria-haspopup") === "dialog")
    return Array.from(doc.querySelectorAll('[role="button"], button')).find(
      (button) => button.getAttribute("aria-label") === label,
    );
}

// Expo keeps the previous screen mounted but hides it, dropping keyboard focus.
// Remember the launching control, excluding controls inside transient dialogs.
export function useReturnFocus(wideLayout = false) {
  const last = useRef<Target | null>(null);
  useFocusEffect(
    useCallback(() => {
      const doc = webDocument;
      if (!doc) return;
      const remember = () => {
        const target = doc.activeElement;
        if (target && target !== doc.body && !target.closest('[role="dialog"]'))
          last.current = target;
      };
      const forgetBlurredTab = () => {
        const tab = last.current;
        if (!tab?.getAttribute("data-purpose")) return;
        // Removal also fires focusout. After the commit, only an intentionally
        // blurred tab is still connected and should lose its return target.
        queueMicrotask(() => {
          if (
            tab.isConnected &&
            last.current === tab &&
            doc.activeElement !== tab
          )
            last.current = null;
        });
      };
      doc.addEventListener("focusout", forgetBlurredTab);
      doc.addEventListener("focusin", remember);
      const frame = requestAnimationFrame(() => {
        const target = last.current;
        if (doc.activeElement !== doc.body || !target) return;
        (target.isConnected ? target : counterpart(doc, target))?.focus();
      });
      return () => {
        cancelAnimationFrame(frame);
        doc.removeEventListener("focusin", remember);
        doc.removeEventListener("focusout", forgetBlurredTab);
      };
    }, [wideLayout]),
  );
}
