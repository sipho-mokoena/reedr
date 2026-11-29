import { useEffect, useRef, useState } from "react";
import { ReadingDock, type DockSheetKind } from "@/components/dock/reading-dock";
import { SELECTION_WIDGET_SIZE, SelectionWidget } from "@/components/selection/selection-widget";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { SpeedPanel } from "@/components/speed/speed-panel";
import { ToastPill } from "@/components/toast/toast-pill";
import { VoiceGrid } from "@/components/voices/voice-grid";
import { startsCollapsed } from "@/lib/dock";
import { deviceFor, rememberDevice, type Settings } from "@/lib/settings";
import { toastFor } from "@/lib/toast";
import { sendAction, useSession, useSettings } from "@/lib/use-extension";
import { describePlayer, readsTab, type PlayerView } from "@/lib/view-model";
import { isEditable } from "./selection";
import { widgetPosition } from "./widget-position";

const WIDGET = { width: SELECTION_WIDGET_SIZE, height: SELECTION_WIDGET_SIZE };
const MIN_SELECTED_CHARS = 3;
/** Room kept free on the right for the dock while reading. */
const DOCK_RESERVE = 84;
/** How long a notice stays up; errors stay until dismissed. */
const NOTICE_MS = 5000;

/** Where the listen button should sit for the current selection, or null when there is none worth reading. */
function useSelectionPosition(
  host: HTMLElement,
  reserveRight: number,
): [{ x: number; y: number } | null, () => void] {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  /** The selection whose button was pressed: no button for it again until the selection changes. */
  const pressed = useRef<string | null>(null);
  useEffect(() => {
    let dragging = false;
    const update = () => {
      const selection = window.getSelection();
      if (
        dragging ||
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        selection.toString().trim().length < MIN_SELECTED_CHARS ||
        host.contains(selection.anchorNode) ||
        isEditable(selection.anchorNode) ||
        isEditable(document.activeElement) ||
        selectionKey(selection) === pressed.current
      ) {
        setPosition(null);
        return;
      }
      const rects = selection.getRangeAt(0).getClientRects();
      const last = rects[rects.length - 1];
      if (!last) return setPosition(null);
      setPosition(
        widgetPosition(
          last,
          { width: window.innerWidth, height: window.innerHeight },
          WIDGET,
          reserveRight,
        ),
      );
    };
    // Presses on our own UI are not a new selection: hiding the button then would swallow its own click.
    const own = (event: Event) => event.composedPath().includes(host);
    const down = (event: MouseEvent) => {
      if (own(event)) return;
      dragging = true;
      setPosition(null);
    };
    const up = (event: MouseEvent) => {
      if (own(event)) return;
      dragging = false;
      setTimeout(update, 0); // after the browser has settled the selection
    };
    update();
    document.addEventListener("mousedown", down, true);
    document.addEventListener("mouseup", up, true);
    document.addEventListener("keyup", update, true);
    document.addEventListener("selectionchange", update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("mouseup", up, true);
      document.removeEventListener("keyup", update, true);
      document.removeEventListener("selectionchange", update);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [host, reserveRight]);
  // Once pressed, the button goes away until the selection changes.
  const hide = () => {
    const selection = window.getSelection();
    pressed.current = selection ? selectionKey(selection) : null;
    setPosition(null);
  };
  return [position, hide];
}

const selectionKey = (s: Selection): string => `${s.anchorOffset}:${s.focusOffset}:${s.toString()}`;

/** The notice to show beside the dock: notices fade after a few seconds, errors stay until dismissed. */
function useToast(view: PlayerView): [PlayerView["notice"], () => void] {
  const notice = view.notice;
  const key = notice ? `${notice.level}:${notice.message}` : null;
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => {
    if (!key || notice?.level === "error") return;
    const timer = setTimeout(() => setHidden(key), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [key, notice?.level]);
  return [key && key !== hidden ? notice : null, () => setHidden(key)];
}

/** The UI reedr puts on a page: the listen button next to a selection, and the dock while reading. */
export function ContentApp({ tabId, host }: { tabId: number; host: HTMLElement }) {
  const session = useSession();
  const [settings, update] = useSettings();
  const view = describePlayer(session);
  const reading = readsTab(session, tabId);
  const [position, hideWidget] = useSelectionPosition(host, reading ? DOCK_RESERVE : 0);
  const [sheet, setSheet] = useState<DockSheetKind | null>(null);
  const [collapsed, setCollapsed] = useState(() => startsCollapsed(window.innerHeight));
  const [notice, dismiss] = useToast(view);
  const server = session?.server;
  const [short, setShort] = useState(() => startsCollapsed(window.innerHeight));
  useEffect(() => {
    if (!reading) setSheet(null);
  }, [reading]);
  // A window that becomes too short for the whole dock folds it to its play button.
  useEffect(() => {
    const resize = () => {
      const now = startsCollapsed(window.innerHeight);
      setShort(now);
      if (now) setCollapsed(true);
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  /** Save a setting that changes the audio, then carry on from the current sentence with it. */
  const change = async (next: Settings) => {
    await update(next);
    await sendAction({ type: "settingsChanged" });
  };

  return (
    <div>
      {settings.showSelectionWidget && position && (
        <SelectionWidget
          x={position.x}
          y={position.y}
          onListen={() => {
            hideWidget();
            void sendAction({ type: "readTab", tabId, mode: "selection" });
          }}
        />
      )}
      {reading && (
        <ReadingDock
          view={view}
          speed={settings.speed}
          voice={settings.voice}
          collapsed={collapsed}
          onCollapsedChange={setCollapsed}
          scrolls={short}
          sheet={sheet}
          onSheetChange={setSheet}
          toast={
            notice && (
              <ToastPill
                toast={toastFor(notice)}
                onDismiss={notice.level === "error" ? dismiss : undefined}
              />
            )
          }
          sheets={{
            speed: (
              <SpeedPanel
                value={settings.speed}
                wordsLeft={view.wordsLeft}
                onChange={(speed) => {
                  void update({ ...settings, speed });
                  void sendAction({ type: "setSpeed", rate: speed });
                }}
              />
            ),
            voice: (
              <VoiceGrid
                value={settings.voice}
                voices={server?.voices ?? []}
                onChange={(voice) => void change({ ...settings, voice })}
                className="w-72"
              />
            ),
            settings: (
              <SettingsPanel
                device={deviceFor(settings, settings.serverUrl)}
                devices={server?.devices ?? ["cpu"]}
                exact={server?.exact}
                aiCleanup={settings.aiCleanup}
                aiAvailable={server?.llm ?? false}
                onDevice={(device) =>
                  void change(rememberDevice(settings, settings.serverUrl, device))
                }
                onAiCleanup={(aiCleanup) => void change({ ...settings, aiCleanup })}
                selectionButton={{
                  on: settings.showSelectionWidget,
                  onChange: (showSelectionWidget) =>
                    void update({ ...settings, showSelectionWidget }),
                }}
              />
            ),
          }}
          onPause={() => void sendAction({ type: "pause" })}
          onResume={() => void sendAction({ type: "resume" })}
          onRetry={() => void sendAction({ type: "readTab", tabId, mode: "auto" })}
          onPrev={() => void sendAction({ type: "prev" })}
          onNext={() => void sendAction({ type: "next" })}
          onStop={() => void sendAction({ type: "stop" })}
        />
      )}
    </div>
  );
}
