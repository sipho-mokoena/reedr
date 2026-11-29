/**
 * The content script: extracts the selection or readable page when asked, highlights the sentence being
 * spoken, follows clicks on sentences, and hosts the in-page UI (inside a Shadow DOM so the page's CSS
 * cannot touch it and ours cannot touch the page).
 */
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import css from "@/styles.css?inline";
import type { Session } from "@/background/controller";
import type { ContentMessage, Envelope } from "@/lib/messages";
import { prepareShadowCss } from "@/lib/shadow-css";
import { readsTab } from "@/lib/view-model";
import { ContentApp } from "./content-app";
import { extract } from "./extract";
import { ReadingView, browserDeps } from "./reading-view";

let tabId: number | null = null;
let view: ReadingView | null = null;
let reading = false;

function mountUi(id: number): HTMLElement {
  const host = document.createElement("div");
  host.id = "reedr-root";
  host.className = "dark";
  host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  const prepared = prepareShadowCss(css, chrome.runtime.getURL("/"));
  style.textContent = prepared.shadow;
  // Shadow roots ignore @font-face: the fonts are declared on the page (they only add a family name).
  const fonts = document.createElement("style");
  fonts.id = "reedr-fonts";
  fonts.textContent = prepared.fonts;
  document.head.append(fonts);
  const mount = document.createElement("div");
  mount.style.pointerEvents = "none";
  mount.className = "reedr-mount dark";
  // Only the widgets themselves take pointer events.
  const pointer = document.createElement("style");
  // pointer-events is inherited, so utilities such as pointer-events-none still work below this.
  pointer.textContent = ".reedr-mount > * {pointer-events:auto;}";
  shadow.append(style, pointer, mount);
  document.documentElement.append(host);
  createRoot(mount).render(createElement(ContentApp, { tabId: id, host }));
  return host;
}

/** The spoken sentence's highlight on the page, in the theme's colour (read from the shadow host). */
function injectHighlightStyle(host: HTMLElement): void {
  const colour =
    getComputedStyle(host).getPropertyValue("--highlight").trim() || "rgb(16 185 129 / 30%)";
  const style = document.createElement("style");
  style.id = "reedr-highlight-style";
  style.textContent = `::highlight(reedr-current){background-color:${colour};color:inherit;}`;
  document.head.append(style);
}

function onMessage(
  message: Envelope,
  _sender: chrome.runtime.MessageSender,
  respond: (response: unknown) => void,
): boolean | undefined {
  if (message.target !== "content") return;
  const content: ContentMessage = message.message;
  switch (content.type) {
    case "extract": {
      const result = extract(document, content.mode);
      view?.clear();
      view = result ? new ReadingView(result.map, browserDeps(window)) : null;
      respond({
        extracted: result
          ? { kind: result.kind, text: result.map.text, blocks: result.map.blocks }
          : null,
      });
      return;
    }
    case "highlight":
      view?.highlight(content.source);
      return;
    case "clearHighlight":
      view?.clear();
      return;
    case "notice":
      return; // shown by the floating player from the stored session
  }
}

/** Plain text under a click that is not a link, a control or an editable area. */
function clickedSentence(event: MouseEvent): number | null {
  if (!view || !reading || event.button !== 0 || event.defaultPrevented) return null;
  const target = event.target as Element | null;
  if (
    !target ||
    target.closest("a,button,input,select,textarea,video,audio,[contenteditable=true],#reedr-root")
  )
    return null;
  if (!window.getSelection()?.isCollapsed) return null; // the user is selecting, not jumping
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const caret = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
  if (caret) return view.sentenceAt(caret.offsetNode, caret.offset);
  const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
  return range ? view.sentenceAt(range.startContainer, range.startOffset) : null;
}

async function start(): Promise<void> {
  const reply = (await chrome.runtime
    .sendMessage({ target: "background", query: { type: "tab" } } satisfies Envelope)
    .catch(() => null)) as { tabId?: number } | null;
  if (reply?.tabId === undefined) return;
  tabId = reply.tabId;
  injectHighlightStyle(mountUi(tabId));
  chrome.runtime.onMessage.addListener(onMessage);

  // A reading that belongs to this tab but not to this document: the tab has navigated (or reloaded) while
  // reading. Its sentences can no longer be highlighted here, so stop it instead of reading on blind.
  const stored = (await chrome.storage.session.get("session")).session as Session | undefined;
  if (stored && readsTab(stored, tabId))
    void chrome.runtime.sendMessage({
      target: "background",
      action: { type: "stop" },
    } satisfies Envelope);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "session" || !changes.session) return;
    const session = changes.session.newValue as Session | undefined;
    reading =
      session?.tabId === tabId &&
      session.player.phase !== "idle" &&
      session.player.phase !== "error";
    if (!reading) {
      view?.clear();
    }
  });

  document.addEventListener("click", (event) => {
    const source = clickedSentence(event);
    if (source !== null)
      void chrome.runtime.sendMessage({
        target: "background",
        action: { type: "jumpSource", source },
      } satisfies Envelope);
  });
  // The user scrolling by hand: wheel, touch, or a key that scrolls. Auto-scroll then waits a few seconds.
  const scrolled = () => view?.userScrolled();
  window.addEventListener("wheel", scrolled, { passive: true });
  window.addEventListener("touchmove", scrolled, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key))
      scrolled();
  });
}

void start();
