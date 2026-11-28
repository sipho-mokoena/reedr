import type { Envelope } from "../lib/messages.ts";
import { Controller, type Session } from "./controller.ts";
import { chromePlatform } from "./platform.ts";

const controller = new Controller(chromePlatform);
const MENU_ID = "reedr-read";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU_ID, title: "Read aloud", contexts: ["selection", "page"] });
});

/** Read what is in a tab: its selection, else the page. Falls back to the menu's own selection text if the tab has no content script. */
async function readTab(tabId: number | undefined, fallbackText?: string): Promise<void> {
  if (tabId === undefined) return;
  await controller.action({ type: "readTab", tabId, mode: "auto" });
  const stored = await chrome.storage.session.get("session");
  const idle = ((stored.session as Session | undefined)?.player.phase ?? "idle") === "idle";
  if (idle && fallbackText?.trim())
    await controller.action({ type: "read", text: fallbackText, tabId });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) void readTab(tab?.id, info.selectionText);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  const stored = await chrome.storage.session.get("session");
  const phase = (stored.session as Session | undefined)?.player.phase ?? "idle";
  if (command === "stop") return controller.action({ type: "stop" });
  if (command === "toggle-playback") {
    if (phase === "playing" || phase === "buffering") return controller.action({ type: "pause" });
    if (phase === "paused") return controller.action({ type: "resume" });
  }
  const active = tab?.id ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  return readTab(active);
});

// Content scripts read the player's state from session storage to draw the floating player.
void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

chrome.runtime.onMessage.addListener((message: Envelope, sender, sendResponse) => {
  if (message.target !== "background") return;
  if ("query" in message) {
    sendResponse({ tabId: sender.tab?.id });
    return;
  }
  if ("report" in message) void controller.report(message.report);
  else void controller.action(message.action).then(() => sendResponse({ ok: true }));
  return "action" in message; // keep the channel open for the async response
});
