import type { Envelope } from "../lib/messages.ts";
import { Controller, type Session } from "./controller.ts";
import { chromePlatform } from "./platform.ts";

const controller = new Controller(chromePlatform);
const MENU_ID = "reedr-read";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU_ID, title: "Read aloud", contexts: ["selection", "page"] });
});

/** The text the user has selected in a tab (needs the activeTab grant a click or shortcut gives). */
async function selectionOf(tabId: number): Promise<string> {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => window.getSelection()?.toString() ?? "",
    });
    return (result?.result as string | undefined) ?? "";
  } catch {
    return "";
  }
}

async function readSelection(tabId: number | undefined, fallback?: string): Promise<void> {
  const text = fallback?.trim() ? fallback : tabId !== undefined ? await selectionOf(tabId) : "";
  await controller.action({ type: "read", text, tabId: tabId ?? null });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) void readSelection(tab?.id, info.selectionText);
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
  return readSelection(active);
});

chrome.runtime.onMessage.addListener((message: Envelope, _sender, sendResponse) => {
  if (message.target !== "background") return;
  if ("report" in message) void controller.report(message.report);
  else void controller.action(message.action).then(() => sendResponse({ ok: true }));
  return "action" in message; // keep the channel open for the async response
});
