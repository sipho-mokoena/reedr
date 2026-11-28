import type { DeviceChoice } from "@reedr/core";

export interface Settings {
  /** Normalised WebSocket URL of the server, e.g. `ws://127.0.0.1:18026/ws`. Empty until configured. */
  serverUrl: string;
  token: string;
  voice: string;
  /** Playback speed, 0.75–3. */
  speed: number;
  /** "Clean up text with AI": off by default. */
  aiCleanup: boolean;
  /** Show the small "Listen" button next to selected text on pages. */
  showSelectionWidget: boolean;
  /** The device choice is remembered per server URL. */
  deviceByServer: Record<string, DeviceChoice>;
}

export const DEFAULT_SETTINGS: Settings = {
  serverUrl: "ws://127.0.0.1:18026/ws",
  token: "",
  voice: "Diana",
  speed: 1,
  aiCleanup: false,
  showSelectionWidget: true,
  deviceByServer: {},
};

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/;

/** Turns what a person types ("localhost:18026", "https://box.ts.net") into the WebSocket URL, or null. */
export function normalizeServerUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const scheme = text.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  let secure: boolean;
  let rest: string;
  if (scheme) {
    const name = (scheme[1] as string).toLowerCase();
    if (name !== "ws" && name !== "wss" && name !== "http" && name !== "https") return null;
    secure = name === "wss" || name === "https";
    rest = text.slice(scheme[0].length);
  } else {
    rest = text;
    secure = !LOOPBACK.test(text.split("/")[0] as string);
  }
  const [host, ...path] = rest.split("/");
  if (!host) return null;
  const pathname = path.join("/").replace(/\/+$/, "");
  return `${secure ? "wss" : "ws"}://${host}/${pathname || "ws"}`;
}

export function deviceFor(settings: Settings, serverUrl: string): DeviceChoice {
  return settings.deviceByServer[serverUrl] ?? "auto";
}

export function rememberDevice(
  settings: Settings,
  serverUrl: string,
  device: DeviceChoice,
): Settings {
  return { ...settings, deviceByServer: { ...settings.deviceByServer, [serverUrl]: device } };
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(stored.settings as Partial<Settings> | undefined) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}
