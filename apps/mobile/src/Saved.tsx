import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  Text,
  View,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import {
  SavedFailure,
  savedRequest,
  type SavedSession,
  type SavedPage,
  type Change,
} from "./data/saved";
import { useLocale } from "./locale";
import { HomeIcon, surface } from "./components/home/HomeControls";
import { Button } from "./ui";

type Status =
  | "guest"
  | "restricted"
  | "loading"
  | "ready"
  | "failed"
  | "expired";
type Feedback = "changed" | "gone" | "uncertain";
type State = {
  status: Status;
  page?: SavedPage;
  busy?: string;
  feedback?: Feedback | undefined;
};
type Saved = State & {
  deny: (code: number) => void;
  refresh: () => void;
  more: () => void;
  toggle: (id: string, saved: boolean) => void;
  session?: SavedSession | undefined;
};
const Context = createContext<Saved | null>(null);
export const useSaved = () => useContext(Context)!;

export function SavedProvider({
  session,
  children,
}: {
  session?: SavedSession | undefined;
  children: ReactNode;
}) {
  return (
    <Binding
      key={session ? "bound-" + session.generation : "guest"}
      session={session}
    >
      {children}
    </Binding>
  );
}

function Binding({
  session,
  children,
}: {
  session?: SavedSession | undefined;
  children: ReactNode;
}) {
  const [state, set] = useState<State>({
    status: session ? "loading" : "guest",
  });
  const active = useRef<AbortController | null>(null);
  const suspended = useRef(false);
  const deny = useCallback((code: number) => {
    const task = active.current;
    active.current = null;
    task?.abort();
    set({ status: code === 403 ? "restricted" : "expired" });
  }, []);
  const run = useCallback(
    async (write?: Change, previous?: SavedPage) => {
      if (!session || active.current || suspended.current) return;
      const task = new AbortController();
      active.current = task;
      const timer = setTimeout(() => task.abort(), 15000);
      const current = () => active.current === task;
      set((old) =>
        write || previous
          ? {
              ...old,
              busy: write?.command.listing_id ?? "more",
              feedback: undefined,
            }
          : { status: "loading" },
      );
      let feedback: Feedback | undefined;
      try {
        if (write) {
          try {
            await savedRequest(session, task.signal, { write });
          } catch (e) {
            const code = e instanceof SavedFailure ? e.status : 0;
            if (code === 401 || code === 403 || !current()) throw e;
            feedback =
              code === 409 ? "changed" : code === 404 ? "gone" : "uncertain";
          }
        }
        if (!current()) return;
        let page = await savedRequest(session, task.signal, {
          cursor: previous?.next_cursor ?? undefined,
        });
        if (!page) throw new SavedFailure(502);
        if (previous) {
          if (previous.version !== page.version) {
            feedback = "changed";
            page = await savedRequest(session, task.signal);
            if (!page) throw new SavedFailure(502);
          } else {
            if (page.items.some((i) => i.listing_id <= previous.next_cursor!))
              throw new SavedFailure(502);
            page = { ...page, items: [...previous.items, ...page.items] };
          }
        }
        if (task.signal.aborted) throw new SavedFailure(0);
        if (current()) set({ status: "ready", page, feedback });
      } catch (e) {
        const code = e instanceof SavedFailure ? e.status : 0;
        if (current())
          set({
            status:
              code === 401 ? "expired" : code === 403 ? "restricted" : "failed",
            feedback: write ? "uncertain" : undefined,
          });
      } finally {
        clearTimeout(timer);
        if (current()) active.current = null;
      }
    },
    [session],
  );
  useEffect(() => {
    if (!session) return;
    function clear() {
      const task = active.current;
      active.current = null;
      task?.abort();
    }
    function expire() {
      clear();
      set({ status: "expired" });
    }
    if (session.revoked.aborted || session.expiresAt <= Date.now()) {
      expire();
      return;
    }
    const timer = setTimeout(expire, session.expiresAt - Date.now());
    session.revoked.addEventListener("abort", expire);
    const sub = AppState.addEventListener("change", (next) => {
      suspended.current = next !== "active";
      if (suspended.current) {
        clear();
        set({ status: "loading" });
      } else void run();
    });
    void run();
    return () => {
      clearTimeout(timer);
      clear();
      sub.remove();
      session.revoked.removeEventListener("abort", expire);
    };
  }, [run, session]);
  const toggle = (id: string, saved: boolean) => {
    if (
      !session ||
      !state.page ||
      state.busy ||
      active.current ||
      session.revoked.aborted
    )
      return;
    void run({
      key: session.uuid(),
      command: {
        listing_id: id,
        saved: !saved,
        expected_version: state.page.version,
      },
    });
  };
  return (
    <Context.Provider
      value={{
        ...state,
        deny,
        session,
        refresh: () => void run(),
        more: () => void run(undefined, state.page),
        toggle,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function SavedNotice() {
  const { status, feedback, refresh } = useSaved();
  const { t } = useLocale();
  if (status === "loading")
    return <ActivityIndicator accessibilityLabel={t("checkingSaved")} />;
  if (status !== "failed" && !feedback) return null;
  return (
    <View style={{ gap: 8, paddingHorizontal: 16 }}>
      <Text accessibilityRole="alert">{t(feedback ?? "savedError")}</Text>
      <Button variant="secondary" label={t("retry")} onPress={refresh} />
    </View>
  );
}

export function Heart({
  id,
  title,
  overlay = false,
}: {
  id: string;
  title: string;
  overlay?: boolean;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { deny, session, status, page, toggle, busy, refresh } = useSaved();
  const found = page?.items.some((i) => i.listing_id === id);
  const lookup = !!page?.next_cursor && !found;
  const [extra, setExtra] = useState<{
    page: SavedPage;
    id: string;
    value: boolean | null;
  }>();
  useEffect(() => {
    if (!lookup || !session || !page) {
      setExtra(undefined);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let live = true;
    void savedRequest(session, controller.signal, { listing: id })
      .then((result) => {
        if (live)
          setExtra({
            page,
            id,
            value:
              result?.version === page.version ? !!result.items.length : null,
          });
      })
      .catch((e: unknown) => {
        if (!live) return;
        if (
          e instanceof SavedFailure &&
          (e.status === 401 || e.status === 403)
        ) {
          deny(e.status);
          return;
        }
        setExtra({ page, id, value: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [session, page, id, lookup, deny]);
  const selected = lookup
    ? extra && extra.page === page && extra.id === id
      ? extra.value
      : undefined
    : found;
  const gate =
    status === "guest" || status === "restricted" || status === "expired";
  const retry = status === "failed" || selected === null;
  const pending = !gate && !retry && selected === undefined;
  const label = gate
    ? "manage"
    : retry
      ? "retry"
      : pending
        ? "checkingSaved"
        : selected
          ? "removeSaved"
          : "saveListing";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label) + " · " + title}
      {...(typeof selected === "boolean" && {"aria-pressed": selected})}
      accessibilityState={{
        selected: selected ?? undefined,
        busy: pending || busy === id,
        disabled: !!busy || pending,
      }}
      disabled={!!busy || pending}
      onPress={() =>
        gate
          ? router.push({
              pathname: "/member",
              params: { section: "saved", listing: id },
            })
          : retry
            ? refresh()
            : toggle(id, !!selected)
      }
      style={[styles.heart, overlay && styles.overlay]}
    >
      {pending || busy === id ? (
        <ActivityIndicator />
      ) : retry ? (
        <Text style={{ fontSize: 20 }}>↻</Text>
      ) : (
        <HomeIcon name="saved" size={21} filled={!!selected} />
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  heart: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: surface.divider,
    boxShadow: "0 1px 4px rgba(0,0,0,0.12)",
  },
  overlay: { position: "absolute", right: 5, top: 5 },
});
