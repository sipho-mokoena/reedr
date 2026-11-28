import { useCallback, useEffect, useState } from "react";
import type { Session } from "@/background/controller";
import type { UiAction } from "@/lib/messages";
import { fetchServerInfo, type ServerInfoResult } from "@/lib/server-info";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "@/lib/settings";

/** The service worker's persisted session, kept live while the popup is open. */
export function useSession(): Session | null {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    void chrome.storage.session
      .get("session")
      .then((stored) => setSession((stored.session as Session | undefined) ?? null));
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && changes.session)
        setSession((changes.session.newValue as Session | undefined) ?? null);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);
  return session;
}

/** Settings from chrome.storage.local, with a setter that saves. */
export function useSettings(): [Settings, (next: Settings) => Promise<void>, boolean] {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
  }, []);
  const update = useCallback(async (next: Settings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);
  return [settings, update, loaded];
}

/** What the server offers (voices, devices, AI cleanup), fetched with a short-lived connection. */
export function useServerInfo(
  url: string,
  token: string,
  enabled: boolean,
): ServerInfoResult | null {
  const [result, setResult] = useState<ServerInfoResult | null>(null);
  useEffect(() => {
    if (!enabled || !token) return;
    let cancelled = false;
    void fetchServerInfo(url, token).then((r) => {
      if (!cancelled) setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [url, token, enabled]);
  return result;
}

export const sendAction = (action: UiAction): Promise<unknown> =>
  chrome.runtime.sendMessage({ target: "background", action });
