import type { ContentMessage, Envelope, Extracted, OffscreenCommand } from "../lib/messages.ts";
import { loadSettings } from "../lib/settings.ts";
import { emptySession, type Platform, type Session } from "./controller.ts";

const SESSION_KEY = "session";
const OFFSCREEN_URL = "src/offscreen/index.html";

/** The real Chrome APIs behind the controller's Platform interface. */
export const chromePlatform: Platform = {
  async loadSession(): Promise<Session> {
    const stored = await chrome.storage.session.get(SESSION_KEY);
    return (stored[SESSION_KEY] as Session | undefined) ?? emptySession();
  },
  async saveSession(session) {
    await chrome.storage.session.set({ [SESSION_KEY]: session });
  },
  loadSettings,
  async extract(tabId, mode) {
    try {
      const reply = (await chrome.tabs.sendMessage(tabId, {
        target: "content",
        message: { type: "extract", mode },
      } satisfies Envelope)) as { extracted: Extracted | null } | undefined;
      return reply?.extracted ?? null;
    } catch {
      return null; // no content script in that tab (a chrome:// page, or not loaded yet)
    }
  },
  async hasOffscreen() {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    return contexts.length > 0;
  },
  async ensureOffscreen() {
    if (await this.hasOffscreen()) return "existing";
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "Play synthesised speech while the user reads along.",
    });
    return "created";
  },
  async closeOffscreen() {
    await chrome.offscreen.closeDocument().catch(() => undefined);
  },
  async toOffscreen(command: OffscreenCommand) {
    await chrome.runtime
      .sendMessage({ target: "offscreen", command } satisfies Envelope)
      .catch(() => undefined);
  },
  async toTab(tabId: number, message: ContentMessage) {
    await chrome.tabs
      .sendMessage(tabId, { target: "content", message } satisfies Envelope)
      .catch(() => undefined);
  },
};
